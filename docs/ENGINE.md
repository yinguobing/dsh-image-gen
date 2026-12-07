# 引擎侧：部署 sd-server

插件本身不生成图像。它是 [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp)
的 `sd-server` 的前端：采样、VAE、视觉编码、显存调度全在引擎里。这份文档只讲怎么把引擎跑起来。

## 一、环境

CUDA 13.1 + gcc 15。Ubuntu 26.04 的 multiverse 源里就有：

```bash
sudo apt install cuda-toolkit-13-1 cmake patchelf
```

**注意**：`nvidia-smi` 里那行 "CUDA Version: 13.0" 是**驱动支持的上限**，不代表装了 toolkit。
`nvcc --version` 才是真的。系统里只有 CUDA 12.6 时会和 gcc 15 硬冲突（12.6 只支持到 gcc 13）。

## 二、编译

```bash
git clone --recursive https://github.com/leejet/stable-diffusion.cpp
cd stable-diffusion.cpp
cmake -B build -DSD_CUDA=ON -DCMAKE_BUILD_TYPE=Release
cmake --build build -j8
# 产物 build/bin/sd-server，约 142 MB
```

装到系统位置（可选）：

```bash
sudo mkdir -p /opt/qwen-image
sudo cp build/bin/sd-server /opt/qwen-image/
sudo patchelf --remove-rpath /opt/qwen-image/sd-server
```

## 三、权重

三个文件，int8 量化版（约 16 GB）：

| 用途 | 文件 |
|---|---|
| 扩散模型 | `qwen_image_2.1_turbo_int8_convrot.safetensors` |
| VAE | `qwen_image_2.1_vae_bf16.safetensors` |
| 文本/视觉编码器 | `qwen3vl_8b_int8_convrot.safetensors` |

## 四、视觉塔：只在要编辑参考图时处理

ComfyUI 发布的权重把视觉塔和语言模型**打包在同一个文件**里，张量名是 `model.visual.*`；
而 sd.cpp 的 `--llm_vision` 找的是 `text_encoders.llm.visual.*`。直接喂同一个文件会报：

```
Conditioner model tensor 'text_encoders.llm.visual.blocks.0.attn.k_proj.weight' not in model metadata
model metadata validation failed
```

只做文生图时这些张量被静默跳过（日志里 `loading 650/1004 tensors` 就是它们），所以这个坑
在加上编辑功能之前不会暴露。用插件仓库里的脚本拆一次：

```bash
python3 tools/extract-vision.py qwen3vl_8b_int8_convrot.safetensors
# 351 个视觉张量 → qwen3vl_8b_vision_bf16.safetensors (1.10 GB)
```

## 五、显存：必须给预算

24.5 GB 的卡上，桌面占约 1 GB，权重 15.9 GB（6.9 扩散 + 8.3 编码器 + 0.6 VAE），
采样峰值 16.7 GB 还能挤——**VAE 解码再要几个 G 就爆**。而 ggml 在分配失败时**直接 abort**：

```
[E] ggml: CUDA error: out of memory
[E] ggml:   current device: 0, in function alloc at ggml-cuda.cu:667
```

后果是服务进程自杀、留下十几 GB 的 core dump，端口仍然监听但对请求完全无响应。
所以启动参数里必须有：

```
--max-vram cuda0=20
```

给托管权重和缓冲设总预算，超限时运行时降级搬运而不是硬分配。实测**速度不变**：
1024² 采样 11.2 s / 8 步、VAE 解码 1.9 s；2048² 出图 46.2 s。

## 六、启动

```bash
sd-server \
  --diffusion-model qwen_image_2.1_turbo_int8_convrot.safetensors \
  --vae            qwen_image_2.1_vae_bf16.safetensors \
  --llm            qwen3vl_8b_int8_convrot.safetensors \
  --llm_vision     qwen3vl_8b_vision_bf16.safetensors \
  --max-vram       cuda0=20 \
  --listen-ip 127.0.0.1 --listen-port 8899
```

看到 `listening on: http://127.0.0.1:8899` 就好了。插件会通过
`GET /sdcpp/v1/capabilities` 判断它是否就绪，所以自己起和插件起都可以。

## 七、排查

引擎的 stderr 是唯一的现场，出问题先看它。插件默认写到
`<outputDir>/sd-server.log`。

| 现象 | 原因 |
|---|---|
| 面板一直转圈没有任何报错 | 早期版本的插件对挂死的进程没有超时；升级插件 |
| `CUDA error: out of memory` | 缺 `--max-vram` |
| `not in model metadata` | 缺 `--llm_vision`，或视觉塔没重命名 |
| `listening` 之后立刻退出 | 端口被占；`pkill -x sd-server` 后再试 |

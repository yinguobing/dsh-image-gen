# 提示词改写

这两个文件是 Qwen 官方的图像提示词改写提示词，原样摘录自
[QwenLM/Qwen-Image](https://github.com/QwenLM/Qwen-Image) 的
`src/examples/tools/prompt_utils_2512.py`（Apache-2.0）。

官方用 `qwen-plus` 调它，本文件只是存档——插件不会自动调用。用法：

```python
prompt = f'{SYSTEM_PROMPT}\n\n用户输入：{original_prompt}\n改写输出：'
# 发给任意聊天模型
```

注意那个文件里的 `magic_prompt = "超清，4K，电影级构图"` 是**定义了但没用到**的遗留变量，
照着复现时不要追加。

中文提示词按语言自动切换（`get_caption_language`，出现 CJK 字符就走中文版）。

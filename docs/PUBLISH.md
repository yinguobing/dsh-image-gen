# 发版手册

对外发布这个插件的完整流程。**这是操作手册，不是设计文档**：照着做，别凭记忆。

前提事实（都核对过，不用再猜）：

- 包名 `@yinguobing/dsh-image-gen` 在 npm 上可用（2026-12-08 查为 404）
- `publishConfig.access = public` 已写进 `package.json`——scoped 包不加会被当私有包拒发
- `engines.dsh = ">=0.2.2-0 <1.0.0"`：DSH 在跑 pnpm 之前就按它判断兼容性，不满足直接拒绝安装
- 已发布的版本**不能改**。修 bug 就发下一个版本号，别 unpublish、别覆盖

## 1. 发版前三件事

```bash
npm test                      # 纯函数 + 契约检查，12 条
npm pack --dry-run            # 看最终 tarball 里到底有什么
```

`npm pack --dry-run` 必须能看到这些（少一个装上就是坏的）：

```
index.js  lib/pure.js  client.js  cordis.patch.yml
locale/en.json  locale/zh.json  icon.svg
docs/DETAIL.md  docs/ENGINE.md  两张截图
prompts/  tools/extract-vision.py
```

`lib/` 曾经不在 `files` 里，那一版发出去会启动即崩。**加任何新模块都要回来看这行。**

再看一眼用户装完第一分钟会发生什么：

- `cordis.patch.yml` 里**不该有真实路径**，只有 `id`/`name`。陌生人装完没配 `serverBin`，
  面板上的服务戳会如实说「未配置 serverBin」，而不是吃一个 spawn 失败
- `~/.config/dsh-image-gen.json` 是你自己的机器配置，**不随包发布**

## 2. 改版本号

```bash
# 补丁级修复
npm version patch --no-git-tag-version
# 新功能 / 行为变化
npm version minor --no-git-tag-version
```

`--no-git-tag-version`：tag 要打在**发布之后**的同一个提交上，别让 npm 提前替你打。

顺手同步两处版本相关文本：

- `README.md` 的安装命令（`@yinguobing/dsh-image-gen@<新版本>`）
- 插件索引里的 `versions[]`（见第 6 节）

## 3. 发布

```bash
npm login                     # 第一次；之后用 token 也行
npm publish --dry-run         # 按最终 tarball 再校验一遍 files/exports
npm publish                   # publishConfig 里有 access，不用加 --access public
```

发布后立刻验：

```bash
npm view @yinguobing/dsh-image-gen version dist.tarball
npm view @yinguobing/dsh-image-gen engines dsh.bundle
```

## 4. 打 tag

```bash
git add -A && git commit -m "release v0.1.1"
git tag v0.1.1
git push && git push --tags
```

tag 必须指向**和 npm 上那份内容一致**的提交。git 安装、插件索引的 commit 钉都是按这个走的。

## 5. 真正装一遍（唯一算数的验证）

别用自己的工作 profile 试——它会把这包换成 registry 版本，`link:` 没了，
`patchReload: live` 也就断了。

```bash
dsh --profile pubtest --from-default-profile web    # 拿 web 模板铺一个干净 profile
dsh plugin --profile pubtest add @yinguobing/dsh-image-gen@0.1.1
dsh --profile pubtest                                # 起来后在 插件 页打开它
```

四件事都要眼见为实：

1. 插件卡片上有**标题、描述、图标**（来自 `locale/*.json` + `exports`）
2. 详情页能打开（`meta.detail` → `docs/DETAIL.md`）
3. 右侧栏出现「图像生成」，台口、图库、`@` 补全都能用
4. `image_generate` 能被 agent 调起来

前三条只有**真的装过**才验得出来：`link:` 直接读仓库文件，`files` 过滤和 metadata 解析都是 registry 安装才走的路。

验完删掉临时 profile（`~/.dsh/profiles/pubtest`）。

## 6. 被「发现」页收录（可选）

DSH 没有第三方中央商店：「官方目录」随 DSH 一起发，第三方没有提交入口。陌生人找到你只有一条路——**插件索引**：一个 JSON 放静态主机，用户开「实验性 → 自定义插件索引」，在「发现」页加这个 URL。

把下面这份存成 `site/index.json`，配 `site/icons/` 一起推到 GitHub Pages：

```json
{
  "format": 1,
  "title": { "en": "yinguobing's DSH plugins", "zh": "yinguobing 的 DSH 插件" },
  "description": {
    "en": "Local-first plugins for DeepSeek Harness.",
    "zh": "给 DeepSeek Harness 的本地优先插件。"
  },
  "plugins": [
    {
      "name": "@yinguobing/dsh-image-gen",
      "title": { "en": "Image workbench", "zh": "图像生成" },
      "description": {
        "en": "Local Qwen-Image 2.1 workbench: humans and agents share one parameter draft and one gallery.",
        "zh": "本地 Qwen-Image 2.1 工作台：人和 agent 共用一份草稿和一个图库。"
      },
      "icon": "icons/dsh-image-gen.svg",
      "author": "yinguobing",
      "homepage": "https://github.com/yinguobing/dsh-image-gen#readme",
      "repository": { "url": "https://github.com/yinguobing/dsh-image-gen" },
      "metadata": { "keywords": ["image", "qwen-image", "local", "stable-diffusion"] },
      "versions": [
        {
          "version": "0.1.1",
          "publishTimestamp": 1796726400,
          "source": { "type": "npm" },
          "engines": { "dsh": ">=0.2.2-0 <1.0.0" }
        }
      ]
    }
  ]
}
```

规则（一条不合规则整个索引被拒，并报违规值的 JSON 路径）：

- `format` 必须是 `1`
- `LocalizedText` 对象**必须含 `en`**
- `versions` 至少一条；`version` 是精确 SemVer，`publishTimestamp` 是 Unix 秒
- `source`：npm 是 `{ "type": "npm" }`（可带 `registry`）；git 是
  `{ "type": "git", "url": <https>, "commit": <40 位 SHA> }`（子目录加 `path`）
- `engines.dsh` 应与包里的**一字不差**——安装时会再查一遍
- 索引以 2xx 返回、不走重定向；图标可以内联 `data:` URL（≤32 KiB）或相对路径

新版本发布后，在 `versions` 数组里**追一条**、把 `publishTimestamp` 填成 npm 上的发布时间，别替换旧的——旧版本列表是用户回退的退路。

## 7. 发错了怎么办

| 情况 | 做法 |
|---|---|
| 功能有 bug | 发下一个 patch 版本，README 里写清楚 |
| 忘了带文件 | 同上。**不要** `npm unpublish` 后重发同一版本 |
| 装完把用户 DSH 弄崩了 | `npm deprecate @yinguobing/dsh-image-gen@0.1.1 "说明"`，再发修复版 |
| 紧急（安全/数据） | 才考虑 `npm unpublish`；索引里把那条版本删掉，让「发现」页回退到上一个版本 |

`npm deprecate` 是唯一温和的「撤回」：已装的人看到警告，索引里的兼容性检查也照常工作。

## 8. DSH 升级时

`engines.dsh` 是你的守门人。DSH 换了 minor 版本、插件还没验过时，**不要**顺手放宽上限——
先在新版本上跑一遍第 5 节的四件事，再改范围、发新版本。插件用到的宿主/客户端契约
（`ctx.connection.fetch.register`、`ctx.tools.register`、`ctx.slots.register`、
`ctx.sidebarRightTabs.register`、`sessionController.prompt`）任何一处改名，
老版本在用户机器上就是白屏。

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

`--no-git-tag-version`：tag 由我们自己打，别让 npm 提前替你打。

顺手同步两处版本相关文本：

- `README.md` 的安装命令（`@yinguobing/dsh-image-gen@<新版本>`）
- 插件索引里的 `versions[]`（见第 6 节）

## 3. 发布：走 GitHub Actions（OIDC），不发本地包

发布由 [`.github/workflows/publish.yml`](../.github/workflows/publish.yml) 完成：
推送一个 `v*` tag，或手动 **Run workflow**。它跑 `npm test`、跳过已发布的版本、然后 `npm publish`。

**一次性配置**（在 npmjs.com 上做，不在仓库里）：这个包的
**Settings → Trusted publishing → GitHub Actions**，填三项：

| 字段 | 值 |
|---|---|
| Organization or user | `yinguobing` |
| Repository | `dsh-image-gen` |
| Workflow filename | `publish.yml` |

三项必须和 workflow 里的实际值一字不差（文件名含 `.yml`）。如果 workflow 用了 GitHub
environment，也要在 npm 这边填同一个名字。

**为什么不用本地 `npm publish`**：npm 正在关掉「绕过 2FA 的发布 token」。本地发布会撞
`403 ... requires 2FA or granular access token with bypass 2fa`，用 OIDC 就没这回事——
换来的是绑定单次工作流运行的短期凭证，而且 npm 会自动生成 **provenance**（来源证明）。

硬性要求（写在 workflow 里了）：npm CLI ≥ 11.5.1、Node ≥ 22.14、GitHub 托管 runner、
`permissions: id-token: write`。**不要**设置 `NODE_AUTH_TOKEN`：一旦有 token，
npm 会优先用 token 而不是 OIDC，provenance 也就没了。

### 偶发情况：Temporary Holding Version

新账号第一次发包，npm 的反滥用系统可能把你的版本挂起：

> This version is a temporary placeholder for this package. An operational version
> to replace this has been submitted for review and is awaiting a staged release.

含义：包名已经归你（`npm access get status` 会回 `public`），真版本在审核队列里排队，
期间它不可被 install 读到（`npm view` 会 404），重发同一个版本号会 409。

处理：

- **等**。通常几分钟到几小时，最长一两个工作日
- **不要**反复 `npm publish`（每次都加深可疑信号），**不要**为绕过它改包名或换账号
- 查状态用 `npm access get status @yinguobing/dsh-image-gen` / `npm access list packages @yinguobing`
- 超过 24 小时没动静，给 `support@npmjs.com` 附包名和那句 Holding Version 的截图
- 实在等不了：把版本号改到下一个（`0.1.1`），重新 tag、重跑 workflow。占位版本会留在那个旧号上，不影响新号

### 本地发布（应急，仅当 Actions 不可用时）

```bash
npm login --auth-type=legacy     # 或配 granular token（要勾 Bypass 2FA）
npm publish --otp=<6位验证码>    # 没有 2FA 的账号可省
```

## 4. 打 tag（发布动作本身）

```bash
git add -A && git commit -m "release v0.1.1"
git tag v0.1.1
git push && git push --tags
```

tag 一推，workflow 就跑。它必须指向**和 npm 上那份内容一致**的提交：git 安装和插件索引的
commit 钉都是按这个走的。发布完核对 workflow 的日志末尾有 `+ @yinguobing/dsh-image-gen@x.y.z`。

## 5. 真正装一遍（唯一算数的验证）

别用自己的工作 profile 试——它会把这包换成 registry 版本，`link:` 没了，
`patchReload: live` 也就断了。

**顺序很重要**：`--from-default-profile` 会用模板**覆盖**整个 profile，所以先铺 profile、
再装包。

```bash
dsh --profile pubtest --from-default-profile web   # 铺一个干净 profile（这一条会启动它，起来后 Ctrl-C）
dsh plugin --profile pubtest add @yinguobing/dsh-image-gen@0.1.0
```

`dsh plugin add` 除了装依赖，**还会把这个 bundle 选进** profile 的
`dsh.profile.bundles`，不用手改 `package.json`。

不开浏览器也能先验一层——组合出来的配置里必须有这一行：

```bash
dsh --profile pubtest --dump-config | tail -3
# # == @yinguobing/dsh-image-gen
# - id: image-gen
#   name: '@yinguobing/dsh-image-gen'
```

退出码 0、没有 warning，就说明包能被解析、patch 能被应用。再 `dsh --profile pubtest`
起来看界面。四件事都要眼见为实：

1. 插件卡片上有**标题、描述、图标**（来自 `locale/*.json` + `exports`）
2. 详情页能打开（`meta.detail` → `docs/DETAIL.md`）
3. 右侧栏出现「图像生成」，台口、图库、`@` 补全都能用
4. `image_generate` 能被 agent 调起来

前三条只有**真的装过**才验得出来：`link:` 直接读仓库文件，`files` 过滤和 metadata 解析
都是 registry 安装才走的路。

> **踩过一次的坑**：pnpm 有 `minimumReleaseAge`（新发布版本冷却期）。刚发完立刻装，
> pnpm 可能拒绝这个版本；`dsh plugin add` 会自动把它写进 `minimumReleaseAgeExclude`
> 放行。看到 `Added 1 entry to minimumReleaseAgeExclude` 是正常的，不是错误。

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

# ikaleio-homepage

Ikaleio 的个人主页：React Router 7（SSR）+ Tailwind CSS v4 + framer-motion，部署在 Vercel。视觉效果基于 [chatcn Pro](https://chatcn.dev/pro) 的 effect 引擎。

## 开发

```bash
bun install
GITHUB_TOKEN=$(gh auth token) bun run dev   # http://localhost:3000
bun run typecheck
bun run build                               # 产出 .vercel/output（Vercel Build Output API）
```

## chatcn Pro 组件

`app/components/ui/chatcn/`、`app/lib/chatcn-*`、`app/hooks/use-chatcn-*` 是 shadcn CLI 从 `@chatcn-pro` registry 拉下来的源码，已提交进仓库，构建时不需要 token。

重新拉取或新增组件时需要 license token（`CHATCN_PRO_TOKEN`，registry 配置在 `components.json`）：

```bash
CHATCN_PRO_TOKEN=... bunx --bun shadcn@latest add @chatcn-pro/<name>
```

CLI 会改写 `app/app.css` 里的 `--chatcn-*` 主题变量；站点的配色（藏青 / 米白 / 紫粉）是在这些变量上直接改的值，重新拉取后要检查一遍。

## 首屏插画

`app/components/dither-scene.tsx` 把插画实时画成两层抖动：背景粗格 1-bit，人物细格彩色。窗外的光、头发、飘带、耳朵和呆毛会动，耳朵和呆毛还会回应鼠标和手指。快慢和幅度都是各文件开头的常量。

换插画：

1. 替换 `public/images/hero-wide.webp`，手机上用的是 `hero-tall.webp`。
2. 生成人物蒙版。别的模型会漏掉飘带：

   ```bash
   uvx --with onnxruntime --from "rembg[cli]" rembg i -m birefnet-general -om in.png mask.png
   ```

3. 把 `scripts/hero-layers.py` 里的多边形改成新图的坐标，拆出会动的部分（手机图用 `tall`）：

   ```bash
   uv run scripts/hero-layers.py wide mask.png
   ```

4. 更新 `hero-section.tsx` 的 `PLATES`，图片地址的 `?v=` 加一，再对着页面调裁切和文字宽度。
5. 重新生成分享封面。

## Dubias

指纹图和背景数字都来自 Dubias 参考库的真实数据。各模型写每个数的次数每小时从 lm.ikale.io 的 `bank_index.json` 取一次，取不到就用 `app/lib/dubias-fingerprints.json`。

新增模型时改这个 JSON：`counts` 从 `bank_index.json` 里抄，`reply` 从 Dubias 仓库的 `data/unified_reference.jsonl` 里挑一条完整回答，不超过 312 个数，否则换模型前写不完。

## 分享封面

`public/images/cover.png` 由首屏插画离线抖动而成，点更粗，缩小后仍看得清。换图后把 `app/routes/_index.tsx` 里的 `?v=` 加一，免得聊天软件继续用旧图。页面特意不写 `description`，否则链接卡片会把它显示出来。

## 项目列表

「更多项目」区自动展示 GitHub 主页上**置顶（pinned）**的仓库，最多 6 个，其中 Dubias 不重复展示。想换展示内容，去 GitHub 主页调整置顶即可，不用改代码。

数据通过 GitHub GraphQL API 获取，服务端需要环境变量 `GITHUB_TOKEN`：

- 在 GitHub 创建一个 classic token，不勾选任何 scope，过期时间选 No expiration；
- 在 Vercel 项目 Settings → Environment Variables 中添加 `GITHUB_TOKEN`。

结果在每个服务端实例内缓存 1 小时。请求失败时沿用上一次的结果；从未成功过（例如未配置 token）时，「更多项目」区和 Dubias 的星数会隐藏，页面其他部分不受影响。

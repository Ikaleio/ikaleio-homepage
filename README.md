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

CLI 会改写 `app/app.css` 里的 `--chatcn-*` 主题变量；站点的配色（炭灰 / 米白 / 朱红）是在这些变量上直接改的值，重新拉取后要检查一遍。

## 首屏插画

`app/components/dither-scene.tsx` 用 chatcn 的 WebGL effect 引擎把插画画成两层抖动：

- 背景层：粗格 1-bit，持续有雾和光束起伏；
- 人物层：细格，入场按 1-bit → 4 阶灰 → 低饱和彩色显影后静止。

人物层靠一张灰度蒙版区分（白色为人物）。宽屏用 `public/images/hero-wide.webp`，窄屏用 `hero-tall.webp`，各自配 `*-mask.webp`。换图时用 BiRefNet 重新生成蒙版（其他模型会漏掉发带这类细长配饰）：

```bash
uvx --with onnxruntime --from "rembg[cli]" rembg i -m birefnet-general -om in.png mask.png
cwebp -q 90 -resize 1000 0 mask.png -o public/images/hero-wide-mask.webp
```

## 项目列表

「项目」区自动展示 GitHub 主页上**置顶（pinned）**的仓库，最多 6 个。想换展示内容，去 GitHub 主页调整置顶即可，不用改代码。

数据通过 GitHub GraphQL API 获取，服务端需要环境变量 `GITHUB_TOKEN`：

- 在 GitHub 创建一个 classic token，不勾选任何 scope，过期时间选 No expiration；
- 在 Vercel 项目 Settings → Environment Variables 中添加 `GITHUB_TOKEN`。

未配置 token 或请求失败时，「项目」区会隐藏，页面其他部分不受影响。结果在每个服务端实例内缓存 1 小时。

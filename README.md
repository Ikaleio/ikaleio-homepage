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

`app/components/dither-scene.tsx` 用 chatcn 的 WebGL effect 引擎把插画画成两层抖动：

- 背景层：粗格 1-bit，抖动的网格固定不动。车厢静止，窗外的明暗铺在一整块平面上，按车厢的透视向消失点退去，所以离地平线越近越慢（快慢改 `TRAIN_SPEED`）；
- 人物层：细格，入场按 1-bit → 4 阶灰 → 低饱和彩色显影后静止。

插画铺满首屏，朝文字的一侧散成纯色底：横屏文字在左，竖屏文字在下（`clear` 属性）。换图后要对着新图重调 `CROP_RIGHT`、`CENTER` 和 `cropTop`，以及 `hero-section.tsx` 里名字和简介的宽度公式，它们按人物的耳朵和手肘位置算出。

两层靠一张蒙版区分：红色通道是人物，绿色通道是窗玻璃。手机用 `public/images/hero-tall.webp`，其他屏幕用 `hero-wide.webp`，各自配 `*-mask.webp`。换图时用 BiRefNet 重新生成人物蒙版（其他模型会漏掉发带这类细长配饰）：

```bash
uvx --with onnxruntime --from "rembg[cli]" rembg i -m birefnet-general -om in.png mask.png
```

再沿窗玻璃的边缘描出多边形（插画像素坐标），把两者合成一张。下面是横图现在的坐标：

```bash
uv run --with pillow python - <<'EOF'
from PIL import Image, ImageDraw
panes = [
    [(0, 0), (1012, 0), (1012, 942), (869, 966), (0, 1114)],
    [(1734, 424), (1800, 460), (1800, 690), (1734, 690)],
    [(1869, 500), (1908, 522), (1908, 690), (1869, 690)],
]
figure = Image.open("mask.png").convert("L")
window = Image.new("L", figure.size)
for pane in panes:
    ImageDraw.Draw(window).polygon(pane, fill=255)
mask = Image.merge("RGB", (figure, window, Image.new("L", figure.size)))
mask.thumbnail((1000, 1000))
mask.save("public/images/hero-wide-mask.webp", lossless=True)
EOF
```

`hero-section.tsx` 的 `PLATES` 记录每张图的消失点，也要跟着新图改，并把插画和蒙版地址的 `?v=` 加一。

## Dubias

Dubias 单独占一屏，文案在 `app/lib/i18n.ts`，星数从 GitHub 获取。

指纹图（`app/components/dither-fingerprint.tsx`）用的是 Dubias 参考库里的真实数据：1 到 355 顺时针绕一圈，模型越常写某个数，纹路就在那个方向鼓得越高。换模型时，指针从 1 扫到 355，扫过的地方换成新模型的纹路。每枚指纹按自己最强的偏好放大，倍数看图下的数字。

背景里的数字（`app/components/number-field.tsx`）照抄当前模型在参考库里的一条真实回答，顺序不变，强调色标出的是它最爱写的数。带 `data-quiet` 的元素周围不写数字。

各模型写每个数的次数由服务端从 lm.ikale.io 公开的 `bank_index.json` 获取，每小时最多一次。`app/lib/dubias-fingerprints.json` 决定展示哪些模型和顺序，同时是取不到数据时的备份；新增模型时，`counts` 从 `bank_index.json` 里抄，`reply` 从 Dubias 仓库的 `data/unified_reference.jsonl` 里挑一条完整回答，控制在 312 个数以内，否则换模型前写不完。

## 分享封面

`public/images/cover.png` 是链接卡片的封面，由首屏插画和蒙版离线抖动而成，点比首屏粗，缩小后仍看得清；名字用 Geist Serif Square，左侧的点抽稀给它让位。换插画时要重新生成，并把 `app/routes/_index.tsx` 里图片地址的 `?v=` 加一，免得聊天软件继续用旧图。页面特意不写 `description`，否则链接卡片会把它显示出来。

## 项目列表

「更多项目」区自动展示 GitHub 主页上**置顶（pinned）**的仓库，最多 6 个，其中 Dubias 不重复展示。想换展示内容，去 GitHub 主页调整置顶即可，不用改代码。

数据通过 GitHub GraphQL API 获取，服务端需要环境变量 `GITHUB_TOKEN`：

- 在 GitHub 创建一个 classic token，不勾选任何 scope，过期时间选 No expiration；
- 在 Vercel 项目 Settings → Environment Variables 中添加 `GITHUB_TOKEN`。

结果在每个服务端实例内缓存 1 小时。请求失败时沿用上一次的结果；从未成功过（例如未配置 token）时，「更多项目」区和 Dubias 的星数会隐藏，页面其他部分不受影响。

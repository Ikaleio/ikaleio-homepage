import * as React from "react"
import { useReveal } from "~/hooks/use-chatcn-pro-reveal"
import { useEffectColors } from "~/hooks/use-chatcn-pro-theme-color"
import { bayerMatrix, blitPixelated, readLuminance } from "~/lib/chatcn-pro-dither"
import {
  cellPixels,
  coverLod,
  createEffect,
  type EffectHandle,
  type EffectRenderer,
  type EffectRGBA,
  GLSL,
  imageAspect,
} from "~/lib/chatcn-pro-effects"
import {
  drawCover,
  easeOut,
  type RevealBaseProps,
  RevealFrame,
  revealLayerClass,
  stageAt,
  toneOrder,
} from "~/lib/chatcn-pro-reveal"

/* -------------------------------------------------------------------------------------------------
 * Timeline
 * -----------------------------------------------------------------------------------------------*/

/**
 * Four stages: a 1 bit threshold sweep out of the paper, then 4 and 8 tones, then full tone
 * resolving into the color photo. The tone steps are held, not blended, so each reads as a step.
 */
const STAGES = [0.32, 0.14, 0.14, 0.4] as const
const LEVELS = [2, 4, 8, 256] as const

function frameAt(t: number, paperIsLight: boolean) {
  const { index, local } = stageAt(t, STAGES)
  const levels = LEVELS[index] ?? 256
  // Sweep: start at paper (every cell on the paper side of the threshold), end at the true tone.
  const bias = index === 0 ? (paperIsLight ? 1 : -1) * (1 - easeOut(local)) : 0
  const color = index === 3 ? easeOut(local) : 0
  return { levels, bias, color }
}

/* -------------------------------------------------------------------------------------------------
 * Shader
 * -----------------------------------------------------------------------------------------------*/

const FRAGMENT = `${GLSL.luminance}${GLSL.bayer}${GLSL.cover}
uniform sampler2D u_image;
uniform vec4 u_light;
uniform vec4 u_dark;
uniform float u_cell;
uniform float u_levels;
uniform float u_bias;
uniform float u_color;
uniform float u_contrast;
uniform float u_boxAspect;
uniform float u_imageAspect;
uniform float u_lod;
void main() {
  vec2 cell = floor(chatcnPx() / u_cell);
  vec2 center = (cell + 0.5) * u_cell / u_resolution;
  vec2 uv = chatcnCover(center, u_boxAspect, u_imageAspect);
  float l = chatcnTone(chatcnLuma(textureLod(u_image, uv, u_lod).rgb), u_contrast, 0.0);
  float steps = max(1.0, u_levels - 1.0);
  float q = clamp(floor(l * steps + chatcnBayer(cell, 8) + u_bias) / steps, 0.0, 1.0);
  vec4 mono = mix(u_dark, u_light, q);
  vec3 photo = texture(u_image, chatcnCover(v_uv, u_boxAspect, u_imageAspect)).rgb;
  out_color = vec4(mix(mono.rgb, photo, u_color), mix(mono.a, 1.0, u_color));
}`

/** Canvas 2D version of the shader for browsers without WebGL2. */
function fallback(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  o: {
    cell: number
    levels: number
    bias: number
    color: number
    contrast: number
    light: EffectRGBA
    dark: EffectRGBA
  },
) {
  const { width: W, height: H } = ctx.canvas
  const cw = Math.ceil(W / o.cell)
  const ch = Math.ceil(H / o.cell)
  const lum = readLuminance(image, cw, ch, { contrast: o.contrast })
  const matrix = bayerMatrix(8)
  const out = new ImageData(cw, ch)
  const steps = Math.max(1, o.levels - 1)
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = y * cw + x
      const th = matrix[(y & 7) * 8 + (x & 7)] ?? 0.5
      const q = Math.min(1, Math.max(0, Math.floor((lum[i] ?? 0) * steps + th + o.bias) / steps))
      for (let c = 0; c < 4; c++) {
        const d = o.dark[c] ?? 0
        out.data[i * 4 + c] = Math.round((d + ((o.light[c] ?? 0) - d) * q) * 255)
      }
    }
  }
  blitPixelated(ctx, out, o.cell)
  if (o.color > 0) {
    ctx.globalAlpha = o.color
    drawCover(ctx, image, 0, 0, W, H)
    ctx.globalAlpha = 1
  }
}

/* -------------------------------------------------------------------------------------------------
 * DitherReveal
 * -----------------------------------------------------------------------------------------------*/

interface DitherRevealProps extends RevealBaseProps {
  /** CSS px per dither cell, snapped to whole device pixels. Default 2. */
  pixelSize?: number
  /** Marks in the mono stages. Default `var(--chatcn-fg)`. */
  ink?: string
  /** Default 1.1. */
  contrast?: number
  /** Most backing pixels. Default 1.5 MP; lower it for many small tiles. */
  maxPixels?: number
  /** Force a render path. Default `auto` (WebGL2, then canvas 2D). */
  renderer?: EffectRenderer
}

/**
 * The signature chatcn generation reveal: the image arrives through an ordered dither, first as
 * a 1 bit threshold sweep out of the paper, then in 4 and 8 tones, then full tone resolving into
 * the color photo. Driven by real `progress` or by `revealed` on a timer.
 */
function DitherReveal({
  src,
  alt,
  progress,
  revealed,
  duration = 1800,
  onRevealed,
  onStatusChange,
  aspectRatio,
  width,
  height,
  ink,
  paper,
  pixelSize = 2,
  contrast = 1.1,
  maxPixels = 1_500_000,
  renderer = "auto",
  ...props
}: DitherRevealProps) {
  const reveal = useReveal({
    src,
    progress,
    revealed,
    duration,
    still: 0.3,
    onRevealed,
    onStatusChange,
    aspectRatio,
    width,
    height,
  })
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const colors = useEffectColors({ ink, paper }, reveal.rootRef)
  const { paperIsLight, light, dark } = toneOrder(colors.ink, colors.paper)
  const [drawn, setDrawn] = React.useState(false)
  const handleRef = React.useRef<EffectHandle | null>(null)
  const latest = React.useRef({ light, dark })
  latest.current = { light, dark }

  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const handle = createEffect(canvas, {
      fragment: FRAGMENT,
      maxPixels,
      renderer,
      fallback: ({ ctx, uniforms, textures }) => {
        const img = textures.get("u_image")
        if (!(img instanceof HTMLImageElement)) return
        fallback(ctx, img, {
          cell: Number(uniforms.u_cell),
          levels: Number(uniforms.u_levels),
          bias: Number(uniforms.u_bias),
          color: Number(uniforms.u_color),
          contrast: Number(uniforms.u_contrast),
          ...latest.current,
        })
      },
    })
    handleRef.current = handle
    return () => {
      handle.dispose()
      handleRef.current = null
    }
  }, [maxPixels, renderer])

  const { image, size, t, active, done } = reveal
  React.useEffect(() => {
    const handle = handleRef.current
    if (!handle || !image || !size.width || !size.height || colors.version === 0) return
    if (done || (!active && drawn)) return
    handle.resize(size.width, size.height)
    const { width: bw, height: bh, dpr } = handle.size
    const cell = cellPixels(pixelSize, dpr)
    const f = frameAt(t, paperIsLight)
    handle.setTexture("u_image", image)
    handle.setUniforms({
      u_light: light,
      u_dark: dark,
      u_cell: cell,
      u_levels: colors.contrastMore ? 2 : f.levels,
      u_bias: f.bias,
      u_color: f.color,
      u_contrast: contrast,
      u_boxAspect: bw / bh,
      u_imageAspect: imageAspect(image),
      u_lod: coverLod(image.naturalWidth, image.naturalHeight, bw, bh, cell),
    })
    handle.render()
    if (!drawn) setDrawn(true)
  }, [
    image,
    size.width,
    size.height,
    t,
    active,
    done,
    drawn,
    colors.version,
    colors.contrastMore,
    light,
    dark,
    paperIsLight,
    pixelSize,
    contrast,
  ])

  const [prevSrc, setPrevSrc] = React.useState(src)
  if (prevSrc !== src) {
    setPrevSrc(src)
    setDrawn(false)
  }

  return (
    <RevealFrame
      slot="dither-reveal"
      state={reveal}
      src={src}
      alt={alt}
      width={width}
      height={height}
      paper={paper}
      {...props}
    >
      <canvas
        ref={canvasRef}
        aria-hidden
        data-slot="dither-reveal-canvas"
        className={revealLayerClass(reveal, drawn)}
      />
    </RevealFrame>
  )
}

export type { DitherRevealProps }
export { DitherReveal }

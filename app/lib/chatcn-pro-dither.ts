import type { EffectDataTexture, EffectRGBA } from "~/lib/chatcn-pro-effects"

/* -------------------------------------------------------------------------------------------------
 * Algorithms
 * -----------------------------------------------------------------------------------------------*/

export type OrderedDither = "bayer-2" | "bayer-4" | "bayer-8" | "blue-noise"
export type DiffusionKernel = "floyd-steinberg" | "atkinson" | "sierra-lite"
export type DitherAlgorithm = OrderedDither | DiffusionKernel

export const DITHER_ALGORITHMS: readonly DitherAlgorithm[] = [
  "bayer-2",
  "bayer-4",
  "bayer-8",
  "blue-noise",
  "floyd-steinberg",
  "atkinson",
  "sierra-lite",
]

/** True for the ordered methods a shader can run per pixel. */
export function isOrderedDither(algorithm: DitherAlgorithm): algorithm is OrderedDither {
  return (
    algorithm === "bayer-2" ||
    algorithm === "bayer-4" ||
    algorithm === "bayer-8" ||
    algorithm === "blue-noise"
  )
}

/** Matrix side for a Bayer method (2, 4 or 8), 0 for blue noise. */
export function bayerSize(algorithm: OrderedDither) {
  return algorithm === "bayer-2" ? 2 : algorithm === "bayer-4" ? 4 : algorithm === "bayer-8" ? 8 : 0
}

/* -------------------------------------------------------------------------------------------------
 * Bayer
 * -----------------------------------------------------------------------------------------------*/

const bayerCache = new Map<number, Float32Array>()

/**
 * Thresholds in (0, 1) for an n x n Bayer matrix, row major. Same values as `GLSL.bayer`, so the
 * canvas fallback and the shader agree pixel for pixel.
 */
export function bayerMatrix(n: 2 | 4 | 8): Float32Array {
  const cached = bayerCache.get(n)
  if (cached) return cached
  const bits = n === 2 ? 1 : n === 4 ? 2 : 3
  const out = new Float32Array(n * n)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let v = 0
      for (let k = 0; k < bits; k++) {
        const xb = (x >> k) & 1
        const yb = (y >> k) & 1
        v |= (((xb ^ yb) << 1) | yb) << (2 * (bits - 1 - k))
      }
      out[y * n + x] = (v + 0.5) / (n * n)
    }
  }
  bayerCache.set(n, out)
  return out
}

/* -------------------------------------------------------------------------------------------------
 * Blue noise (void and cluster, deterministic)
 * -----------------------------------------------------------------------------------------------*/

const BLUE_NOISE_SIZE = 64
let blueNoise: Uint8Array | undefined
let blueNoiseTex: EffectDataTexture | undefined

/** Small seeded PRNG (mulberry32), so the tile is the same on every machine. */
function prng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * Generates a size x size blue noise rank map with Ulichney's void and cluster method on a
 * torus (so it tiles seamlessly). Returns one byte per pixel, 0 to 255, evenly distributed.
 */
function generateBlueNoise(size: number, seed = 1993): Uint8Array {
  const n = size * size
  const sigma = 1.5
  const radius = 6
  const span = radius * 2 + 1
  const kernel = new Float32Array(span * span)
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      kernel[(dy + radius) * span + dx + radius] = Math.exp(
        -(dx * dx + dy * dy) / (2 * sigma * sigma),
      )
    }
  }
  const energy = new Float32Array(n)
  const bits = new Uint8Array(n)
  const splat = (i: number, sign: number) => {
    const x0 = i % size
    const y0 = (i / size) | 0
    for (let dy = -radius; dy <= radius; dy++) {
      const row = ((y0 + dy + size) % size) * size
      const krow = (dy + radius) * span + radius
      for (let dx = -radius; dx <= radius; dx++) {
        const at = row + ((x0 + dx + size) % size)
        energy[at] = (energy[at] ?? 0) + sign * (kernel[krow + dx] ?? 0)
      }
    }
  }
  const tightest = (value: number) => {
    let best = -1
    let score = -Infinity
    for (let i = 0; i < n; i++) {
      if (bits[i] === value && (energy[i] ?? 0) > score) {
        score = energy[i] ?? 0
        best = i
      }
    }
    return best
  }
  const voidest = () => {
    let best = -1
    let score = Infinity
    for (let i = 0; i < n; i++) {
      if (bits[i] === 0 && (energy[i] ?? 0) < score) {
        score = energy[i] ?? 0
        best = i
      }
    }
    return best
  }

  // Initial pattern: 10% random points, relaxed until the tightest cluster is the largest void.
  const random = prng(seed)
  const initial = Math.floor(n * 0.1)
  for (let placed = 0; placed < initial; ) {
    const i = Math.floor(random() * n)
    if (bits[i]) continue
    bits[i] = 1
    splat(i, 1)
    placed++
  }
  for (let guard = 0; guard < n; guard++) {
    const cluster = tightest(1)
    bits[cluster] = 0
    splat(cluster, -1)
    const hole = voidest()
    if (hole === cluster) {
      bits[cluster] = 1
      splat(cluster, 1)
      break
    }
    bits[hole] = 1
    splat(hole, 1)
  }

  const rank = new Uint32Array(n)
  const start = bits.slice()
  const startEnergy = energy.slice()
  // Phase 1: rank the initial points by removing the tightest cluster each time.
  for (let r = initial - 1; r >= 0; r--) {
    const cluster = tightest(1)
    bits[cluster] = 0
    splat(cluster, -1)
    rank[cluster] = r
  }
  // Phase 2 and 3: from the initial pattern, fill the largest void each time.
  bits.set(start)
  energy.set(startEnergy)
  for (let r = initial; r < n; r++) {
    const hole = voidest()
    bits[hole] = 1
    splat(hole, 1)
    rank[hole] = r
  }
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) out[i] = Math.floor(((rank[i] ?? 0) * 256) / n)
  return out
}

/** The 64 x 64 blue noise tile, one byte per pixel (0 to 255). Generated once per page. */
export function blueNoiseTile(): Uint8Array {
  if (!blueNoise) blueNoise = generateBlueNoise(BLUE_NOISE_SIZE)
  return blueNoise
}

/**
 * The blue noise tile as an effect texture. Always the same object, so the shared WebGL context
 * uploads it once for every effect. Bind with `{ wrap: "repeat", filter: "nearest" }`.
 */
export function blueNoiseTexture(): EffectDataTexture {
  if (!blueNoiseTex) {
    blueNoiseTex = {
      data: blueNoiseTile(),
      width: BLUE_NOISE_SIZE,
      height: BLUE_NOISE_SIZE,
      format: "r8",
    }
  }
  return blueNoiseTex
}

/** Threshold in (0, 1) at a pixel, matching `GLSL.blueNoise`. */
export function blueNoiseAt(x: number, y: number) {
  const tile = blueNoiseTile()
  const s = BLUE_NOISE_SIZE
  const i = (((y % s) + s) % s) * s + (((x % s) + s) % s)
  return ((tile[i] ?? 0) + 0.5) / 256
}

/* -------------------------------------------------------------------------------------------------
 * Luminance
 * -----------------------------------------------------------------------------------------------*/

export interface ReadLuminanceOptions {
  /** Crop like `object-fit`. Default `cover`. */
  fit?: "cover" | "contain" | "fill"
  /** 1 leaves it, above 1 adds punch. Default 1. */
  contrast?: number
  /** Added after contrast, -1 to 1. Default 0. */
  brightness?: number
}

let sampler: CanvasRenderingContext2D | null | undefined

function samplerCtx(width: number, height: number) {
  if (sampler === undefined) {
    const canvas = document.createElement("canvas")
    sampler = canvas.getContext("2d", { willReadFrequently: true })
  }
  if (!sampler) return null
  if (sampler.canvas.width !== width) sampler.canvas.width = width
  if (sampler.canvas.height !== height) sampler.canvas.height = height
  return sampler
}

/** Source rectangle that crops `sw x sh` to the aspect of `dw x dh` (object-fit: cover). */
export function coverRect(sw: number, sh: number, dw: number, dh: number) {
  const scale = Math.max(dw / sw, dh / sh)
  const w = dw / scale
  const h = dh / scale
  return { x: (sw - w) / 2, y: (sh - h) / 2, w, h }
}

/**
 * Samples an image (or canvas or video) at `width x height` and returns Rec. 709 luminance per
 * pixel, 0 dark to 1 light, after contrast and brightness. Throws a SecurityError for a
 * cross-origin image without CORS; `loadEffectImage` checks that up front.
 */
export function readLuminance(
  source: CanvasImageSource,
  width: number,
  height: number,
  { fit = "cover", contrast = 1, brightness = 0 }: ReadLuminanceOptions = {},
): Float32Array {
  const ctx = samplerCtx(width, height)
  const out = new Float32Array(width * height)
  if (!ctx) return out
  const sw =
    (source as HTMLImageElement).naturalWidth || (source as HTMLCanvasElement).width || width
  const sh =
    (source as HTMLImageElement).naturalHeight || (source as HTMLCanvasElement).height || height
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"
  ctx.fillStyle = "#fff"
  ctx.fillRect(0, 0, width, height)
  if (fit === "cover") {
    const r = coverRect(sw, sh, width, height)
    ctx.drawImage(source, r.x, r.y, r.w, r.h, 0, 0, width, height)
  } else if (fit === "contain") {
    const scale = Math.min(width / sw, height / sh)
    const w = sw * scale
    const h = sh * scale
    ctx.drawImage(source, (width - w) / 2, (height - h) / 2, w, h)
  } else {
    ctx.drawImage(source, 0, 0, width, height)
  }
  const data = ctx.getImageData(0, 0, width, height).data
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const l =
      (0.2126 * (data[p] ?? 0) + 0.7152 * (data[p + 1] ?? 0) + 0.0722 * (data[p + 2] ?? 0)) / 255
    out[i] = Math.min(1, Math.max(0, (l - 0.5) * contrast + 0.5 + brightness))
  }
  return out
}

/* -------------------------------------------------------------------------------------------------
 * Ordered dither on the CPU (canvas fallback)
 * -----------------------------------------------------------------------------------------------*/

/**
 * Ordered dither of a luminance buffer. Returns 1 where the pixel is light, 0 where it is dark.
 * `bias` shifts the threshold: positive gives more light pixels.
 */
export function ditherOrdered(
  lum: Float32Array,
  width: number,
  height: number,
  algorithm: OrderedDither,
  {
    bias = 0,
    originX = 0,
    originY = 0,
  }: { bias?: number; originX?: number; originY?: number } = {},
): Uint8Array {
  const out = new Uint8Array(width * height)
  const n = bayerSize(algorithm)
  const matrix = n ? bayerMatrix(n as 2 | 4 | 8) : null
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const t = matrix
        ? (matrix[((y + originY) & (n - 1)) * n + ((x + originX) & (n - 1))] ?? 0.5)
        : blueNoiseAt(x + originX, y + originY)
      out[i] = (lum[i] ?? 0) + bias > t ? 1 : 0
    }
  }
  return out
}

/* -------------------------------------------------------------------------------------------------
 * Error diffusion (worker with main thread fallback)
 * -----------------------------------------------------------------------------------------------*/

/**
 * The diffusion loop. Self-contained on purpose (no outer references, no inner functions): its
 * source is copied into the worker with `toString()`. Kernel 0 Floyd-Steinberg, 1 Atkinson,
 * 2 Sierra Lite. Returns 1 for light pixels, 0 for dark.
 */
function chatcnDiffuse(
  lum: Float32Array,
  width: number,
  height: number,
  kernel: number,
  threshold: number,
  serpentine: boolean,
): Uint8Array {
  const buf = new Float32Array(lum)
  const out = new Uint8Array(width * height)
  let dx: number[]
  let dy: number[]
  let wt: number[]
  if (kernel === 1) {
    dx = [1, 2, -1, 0, 1, 0]
    dy = [0, 0, 1, 1, 1, 2]
    wt = [0.125, 0.125, 0.125, 0.125, 0.125, 0.125]
  } else if (kernel === 2) {
    dx = [1, -1, 0]
    dy = [0, 1, 1]
    wt = [0.5, 0.25, 0.25]
  } else {
    dx = [1, -1, 0, 1]
    dy = [0, 1, 1, 1]
    wt = [0.4375, 0.1875, 0.3125, 0.0625]
  }
  const taps = dx.length
  for (let y = 0; y < height; y++) {
    const reverse = serpentine && (y & 1) === 1
    for (let i = 0; i < width; i++) {
      const x = reverse ? width - 1 - i : i
      const idx = y * width + x
      const old = buf[idx] as number
      const lit = old >= threshold ? 1 : 0
      out[idx] = lit
      const err = old - lit
      for (let k = 0; k < taps; k++) {
        const nx = x + (reverse ? -(dx[k] as number) : (dx[k] as number))
        const ny = y + (dy[k] as number)
        if (nx >= 0 && nx < width && ny < height) {
          buf[ny * width + nx] = (buf[ny * width + nx] as number) + err * (wt[k] as number)
        }
      }
    }
  }
  return out
}

const KERNELS: Record<DiffusionKernel, number> = {
  "floyd-steinberg": 0,
  atkinson: 1,
  "sierra-lite": 2,
}

let worker: Worker | null | undefined
let nextId = 1
const jobs = new Map<
  number,
  { resolve: (bits: Uint8Array) => void; reject: (error: unknown) => void }
>()

function getWorker(): Worker | null {
  if (worker !== undefined) return worker
  try {
    // `__name` guards against bundlers that wrap functions with a keep-names helper.
    const source = `var __name = function (f) { return f };
var diffuse = ${chatcnDiffuse.toString()};
self.onmessage = function (e) {
  var d = e.data;
  try {
    var out = diffuse(d.lum, d.width, d.height, d.kernel, d.threshold, d.serpentine);
    self.postMessage({ id: d.id, out: out }, [out.buffer]);
  } catch (err) {
    self.postMessage({ id: d.id, error: String(err) });
  }
};`
    const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }))
    const w = new Worker(url)
    URL.revokeObjectURL(url)
    w.onmessage = (event: MessageEvent<{ id: number; out?: Uint8Array; error?: string }>) => {
      const job = jobs.get(event.data.id)
      if (!job) return
      jobs.delete(event.data.id)
      if (event.data.out) job.resolve(event.data.out)
      else job.reject(new Error(event.data.error ?? "Dither worker failed"))
    }
    w.onerror = () => {
      // A blocked or broken worker: finish pending jobs on the main thread from now on.
      worker = null
      w.terminate()
      for (const [id, job] of jobs) {
        jobs.delete(id)
        job.reject(new Error("worker unavailable"))
      }
    }
    worker = w
  } catch {
    worker = null
  }
  return worker
}

export interface DitherDiffuseOptions {
  kernel?: DiffusionKernel
  /** Threshold, 0 to 1. Default 0.5. */
  threshold?: number
  /** Alternate row direction, which breaks up worm artifacts. Default true. */
  serpentine?: boolean
  /** Reuse a result for the same key (for example `${src}:${w}x${h}:${kernel}:${contrast}`). */
  cacheKey?: string
}

const diffuseCache = new Map<string, Promise<Uint8Array>>()
const DIFFUSE_CACHE_LIMIT = 48

/**
 * Error diffusion dither. Runs in a worker when it can (the input is copied, never detached)
 * and on the main thread otherwise. Resolves to 1 for light pixels and 0 for dark.
 */
export function ditherDiffuse(
  lum: Float32Array,
  width: number,
  height: number,
  {
    kernel = "floyd-steinberg",
    threshold = 0.5,
    serpentine = true,
    cacheKey,
  }: DitherDiffuseOptions = {},
): Promise<Uint8Array> {
  if (cacheKey) {
    const hit = diffuseCache.get(cacheKey)
    if (hit) return hit
  }
  const k = KERNELS[kernel]
  const local = () => chatcnDiffuse(lum, width, height, k, threshold, serpentine)
  const w = typeof Worker === "undefined" || typeof Blob === "undefined" ? null : getWorker()
  const promise = w
    ? new Promise<Uint8Array>((resolve, reject) => {
        const id = nextId++
        jobs.set(id, { resolve, reject })
        const copy = new Float32Array(lum)
        w.postMessage({ id, lum: copy, width, height, kernel: k, threshold, serpentine }, [
          copy.buffer,
        ])
      }).catch(() => local())
    : Promise.resolve().then(local)
  if (cacheKey) {
    diffuseCache.set(cacheKey, promise)
    if (diffuseCache.size > DIFFUSE_CACHE_LIMIT) {
      const oldest = diffuseCache.keys().next().value
      if (oldest !== undefined) diffuseCache.delete(oldest)
    }
  }
  return promise
}

/** Runs error diffusion synchronously on the current thread. Prefer `ditherDiffuse`. */
export function ditherDiffuseSync(
  lum: Float32Array,
  width: number,
  height: number,
  { kernel = "floyd-steinberg", threshold = 0.5, serpentine = true }: DitherDiffuseOptions = {},
) {
  return chatcnDiffuse(lum, width, height, KERNELS[kernel], threshold, serpentine)
}

/* -------------------------------------------------------------------------------------------------
 * Painting
 * -----------------------------------------------------------------------------------------------*/

/** Writes a 1 bit buffer into ImageData: 1 becomes `light`, 0 becomes `dark`. */
export function paintBits(
  bits: Uint8Array,
  width: number,
  height: number,
  light: EffectRGBA,
  dark: EffectRGBA,
): ImageData {
  const image = new ImageData(width, height)
  const data = image.data
  const L = light.map((v) => Math.round(v * 255))
  const D = dark.map((v) => Math.round(v * 255))
  for (let i = 0, p = 0; i < bits.length; i++, p += 4) {
    const c = bits[i] ? L : D
    data[p] = c[0] ?? 0
    data[p + 1] = c[1] ?? 0
    data[p + 2] = c[2] ?? 0
    data[p + 3] = c[3] ?? 255
  }
  return image
}

/**
 * Draws a small ImageData up to a canvas at a whole-number scale with smoothing off, so every
 * dither cell is exactly `scale` backing pixels wide.
 */
export function blitPixelated(
  ctx: CanvasRenderingContext2D,
  image: ImageData,
  scale: number,
  scratch?: HTMLCanvasElement,
) {
  const tmp = scratch ?? document.createElement("canvas")
  tmp.width = image.width
  tmp.height = image.height
  tmp.getContext("2d")?.putImageData(image, 0, 0)
  ctx.imageSmoothingEnabled = false
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height)
  ctx.drawImage(tmp, 0, 0, image.width * scale, image.height * scale)
}

/* -------------------------------------------------------------------------------------------------
 * Glyph atlas (ASCII)
 * -----------------------------------------------------------------------------------------------*/

/** Printable ASCII from space to tilde. */
export const ASCII_PRINTABLE = Array.from({ length: 95 }, (_, i) =>
  String.fromCharCode(32 + i),
).join("")

/** A classic luminance ramp, light to dense. */
export const ASCII_RAMP = " .:-=+*#%@"

export interface GlyphAtlasOptions {
  /** Characters to rasterize. Default printable ASCII. */
  chars?: string
  /** CSS font family. Pass `getComputedStyle(el).fontFamily` of a `font-mono` element. */
  fontFamily?: string
  /** CSS px. Default 12. */
  fontSize?: number
  /** Cell height as a multiple of the font size. Default 1.2. */
  lineHeight?: number
  weight?: 400 | 500 | 600
  /** Backing px per CSS px. Default the device ratio, capped at 2. */
  dpr?: number
}

export interface GlyphAtlas {
  chars: string[]
  /** White glyphs on transparent, `columns` per row, each `cellWidth x cellHeight` backing px. */
  canvas: HTMLCanvasElement
  columns: number
  cellWidth: number
  cellHeight: number
  /** CSS px per cell. */
  cssCellWidth: number
  cssCellHeight: number
  dpr: number
  font: string
  /** Ink coverage per glyph, normalized so the densest glyph is 1. */
  coverage: Float32Array
  /** Six region coverages per glyph (2 across, 3 down), normalized to the densest region. */
  shape: Float32Array
}

const atlasCache = new Map<string, GlyphAtlas>()

/** Builds (or returns the cached) glyph atlas. Make sure the font has loaded first. */
export function buildGlyphAtlas({
  chars = ASCII_PRINTABLE,
  fontFamily = "ui-monospace, monospace",
  fontSize = 12,
  lineHeight = 1.2,
  weight = 400,
  dpr = Math.min(2, typeof window === "undefined" ? 1 : window.devicePixelRatio || 1),
}: GlyphAtlasOptions = {}): GlyphAtlas {
  const font = `${weight} ${fontSize * dpr}px ${fontFamily}`
  const key = `${font}|${lineHeight}|${chars}`
  const cached = atlasCache.get(key)
  if (cached) return cached
  const list = Array.from(chars)
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d", { willReadFrequently: true })
  if (!ctx) throw new Error("Canvas 2D is not available")
  ctx.font = font
  const cellWidth = Math.max(1, Math.ceil(ctx.measureText("M").width))
  const cellHeight = Math.max(1, Math.ceil(fontSize * lineHeight * dpr))
  const columns = 16
  canvas.width = cellWidth * columns
  canvas.height = cellHeight * Math.ceil(list.length / columns)
  ctx.font = font
  ctx.fillStyle = "#fff"
  ctx.textBaseline = "middle"
  ctx.textAlign = "center"
  list.forEach((ch, i) => {
    const x = (i % columns) * cellWidth
    const y = Math.floor(i / columns) * cellHeight
    ctx.fillText(ch, x + cellWidth / 2, y + cellHeight / 2)
  })
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const coverage = new Float32Array(list.length)
  const shape = new Float32Array(list.length * 6)
  for (let g = 0; g < list.length; g++) {
    const ox = (g % columns) * cellWidth
    const oy = Math.floor(g / columns) * cellHeight
    let total = 0
    const regions = [0, 0, 0, 0, 0, 0]
    for (let y = 0; y < cellHeight; y++) {
      const ry = Math.min(2, Math.floor((y / cellHeight) * 3))
      for (let x = 0; x < cellWidth; x++) {
        const a = (pixels[((oy + y) * canvas.width + ox + x) * 4 + 3] ?? 0) / 255
        total += a
        const rx = x < cellWidth / 2 ? 0 : 1
        const r = ry * 2 + rx
        regions[r] = (regions[r] ?? 0) + a
      }
    }
    coverage[g] = total / (cellWidth * cellHeight)
    const regionArea = (cellWidth * cellHeight) / 6
    for (let r = 0; r < 6; r++) shape[g * 6 + r] = (regions[r] ?? 0) / regionArea
  }
  let maxCoverage = 0
  for (const c of coverage) maxCoverage = Math.max(maxCoverage, c)
  let maxRegion = 0
  for (const s of shape) maxRegion = Math.max(maxRegion, s)
  for (let i = 0; i < coverage.length; i++) coverage[i] = (coverage[i] ?? 0) / (maxCoverage || 1)
  for (let i = 0; i < shape.length; i++) shape[i] = (shape[i] ?? 0) / (maxRegion || 1)
  const atlas: GlyphAtlas = {
    chars: list,
    canvas,
    columns,
    cellWidth,
    cellHeight,
    cssCellWidth: cellWidth / dpr,
    cssCellHeight: cellHeight / dpr,
    dpr,
    font,
    coverage,
    shape,
  }
  atlasCache.set(key, atlas)
  return atlas
}

/** Waits for the font, then builds the atlas. Safe to call from many components at once. */
export async function loadGlyphAtlas(options: GlyphAtlasOptions = {}): Promise<GlyphAtlas> {
  const { fontFamily = "ui-monospace, monospace", fontSize = 12, weight = 400 } = options
  if (typeof document !== "undefined" && document.fonts?.load) {
    try {
      await document.fonts.load(`${weight} ${fontSize}px ${fontFamily}`, "@M")
    } catch {
      // Draw with whatever font is available.
    }
  }
  return buildGlyphAtlas(options)
}

export interface AsciiCellsOptions {
  /** `luminance` picks by overall density, `shape` also matches where the ink sits. */
  mode?: "luminance" | "shape"
  /** Treat light pixels as ink (for light glyphs on a dark ground). Default false. */
  invert?: boolean
  /** Restrict the luminance mode to these characters, light to dense. Default `ASCII_RAMP`. */
  ramp?: string
  /** Sharpens edges in shape mode by pushing region contrast. Default 1.6. */
  edge?: number
}

/**
 * Picks a glyph per cell. `lum` is a luminance buffer at `lumWidth x lumHeight`, ideally exactly
 * `cols * 2` by `rows * 3` (six samples per cell). Returns the chosen characters, row by row,
 * with a newline after each row.
 */
export function asciiCells(
  lum: Float32Array,
  lumWidth: number,
  lumHeight: number,
  cols: number,
  rows: number,
  atlas: GlyphAtlas,
  { mode = "luminance", invert = false, ramp = ASCII_RAMP, edge = 1.6 }: AsciiCellsOptions = {},
): string {
  const sample = (x: number, y: number) => {
    const sx = Math.min(lumWidth - 1, Math.floor((x / (cols * 2)) * lumWidth))
    const sy = Math.min(lumHeight - 1, Math.floor((y / (rows * 3)) * lumHeight))
    const l = lum[sy * lumWidth + sx] ?? 1
    // A gentle curve keeps mid tones in the middle of the glyph range instead of walls of @.
    return (invert ? l : 1 - l) ** 1.5
  }
  const lines: string[] = []
  const rampChars = Array.from(ramp)
  const lookup = new Map<number, string>()
  const v = [0, 0, 0, 0, 0, 0]
  for (let row = 0; row < rows; row++) {
    let line = ""
    for (let col = 0; col < cols; col++) {
      let sum = 0
      for (let r = 0; r < 6; r++) {
        const d = sample(col * 2 + (r % 2), row * 3 + Math.floor(r / 2))
        v[r] = d
        sum += d
      }
      if (mode === "luminance") {
        const density = sum / 6
        line +=
          rampChars[Math.min(rampChars.length - 1, Math.round(density * (rampChars.length - 1)))]
        continue
      }
      // Shape mode: exaggerate the differences between regions, then find the nearest glyph.
      let max = 0
      for (const d of v) max = Math.max(max, d)
      let key = 0
      for (let r = 0; r < 6; r++) {
        const n = max > 0 ? ((v[r] ?? 0) / max) ** edge * max : 0
        v[r] = n
        key = key * 8 + Math.min(7, Math.floor(n * 8))
      }
      let ch = lookup.get(key)
      if (ch === undefined) {
        let best = 0
        let bestDist = Infinity
        for (let g = 0; g < atlas.chars.length; g++) {
          let dist = 0
          for (let r = 0; r < 6; r++) {
            const diff = (atlas.shape[g * 6 + r] ?? 0) - (v[r] ?? 0)
            dist += diff * diff
          }
          if (dist < bestDist) {
            bestDist = dist
            best = g
          }
        }
        ch = atlas.chars[best] ?? " "
        lookup.set(key, ch)
      }
      line += ch
    }
    lines.push(line)
  }
  return lines.join("\n")
}

export type EffectRGBA = readonly [number, number, number, number]

export type UniformValue =
  | number
  | boolean
  | readonly [number, number]
  | readonly [number, number, number]
  | readonly [number, number, number, number]

export type UniformBag = Record<string, UniformValue>

/** Raw pixel data for a texture, for example the blue noise tile. */
export interface EffectDataTexture {
  data: Uint8Array
  width: number
  height: number
  /** `r8` (one channel, read `.r`) or `rgba8`. Default `r8`. */
  format?: "r8" | "rgba8"
}

export type EffectTextureSource =
  | HTMLImageElement
  | HTMLCanvasElement
  | ImageBitmap
  | OffscreenCanvas
  | HTMLVideoElement
  | EffectDataTexture

export interface EffectTextureOptions {
  /** `repeat` tiles (noise), `clamp` stops at the edge (images). Default `clamp`. */
  wrap?: "clamp" | "repeat"
  /** `nearest` keeps texels crisp (noise, pixel art), `linear` smooths (photos). Default `linear`. */
  filter?: "nearest" | "linear"
  /** Re-upload on every render, for video or a canvas you draw into. */
  dynamic?: boolean
  /**
   * Build mipmaps so `textureLod` can average many texels into one dither cell or halftone dot.
   * Default on for linear, static images; off for data and dynamic textures.
   */
  mipmap?: boolean
}

export interface EffectFrame {
  ctx: CanvasRenderingContext2D
  /** Backing store size in px. */
  width: number
  height: number
  dpr: number
  time: number
  uniforms: Readonly<UniformBag>
  textures: ReadonlyMap<string, EffectTextureSource>
}

export type EffectRenderer = "auto" | "webgl" | "2d"

export interface CreateEffectOptions {
  /** Fragment shader body. See the contract at the top of this file. */
  fragment: string
  /** Canvas 2D version of the same picture, used when WebGL2 is missing, failed or lost. */
  fallback?: (frame: EffectFrame) => void
  /** Most backing store pixels for this canvas. Default 1.5 MP; tiles should pass far less. */
  maxPixels?: number
  /** Highest pixel ratio used. Default 2. */
  maxDpr?: number
  /** Force a path. `auto` (default) prefers WebGL2. */
  renderer?: EffectRenderer
}

export interface EffectHandle {
  /** `webgl` or `2d` once resized; `none` when neither path can draw. */
  readonly mode: "webgl" | "2d" | "none"
  /** Backing store size and the pixel ratio actually used. */
  readonly size: { width: number; height: number; dpr: number }
  /** Sizes the backing store for a CSS box. Returns true when the size changed. */
  resize(cssWidth: number, cssHeight: number): boolean
  setUniforms(values: UniformBag): void
  setTexture(name: string, source: EffectTextureSource | null, options?: EffectTextureOptions): void
  /** Draws one frame. `time` in seconds feeds `u_time`. */
  render(time?: number): void
  /** Called after the shared context comes back from a loss; re-render there. */
  onRestore(callback: () => void): () => void
  dispose(): void
}

/* -------------------------------------------------------------------------------------------------
 * GLSL snippets
 * -----------------------------------------------------------------------------------------------*/

/**
 * Shared GLSL. Each is a self-contained string to prepend to a fragment. The ordered dither
 * matrices match `bayerMatrix()` in `@/lib/chatcn-pro-dither` cell for cell.
 */
export const GLSL = {
  /** `chatcnLuma(rgb)` Rec. 709 luminance of sRGB values; `chatcnTone(l, contrast, brightness)`. */
  luminance: /* glsl */ `
float chatcnLuma(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float chatcnTone(float l, float contrast, float brightness) {
  return clamp((l - 0.5) * contrast + 0.5 + brightness, 0.0, 1.0);
}
`,
  /** `chatcnBayer(px, n)` threshold in (0, 1) for an n x n ordered matrix, n = 2, 4 or 8. */
  bayer: /* glsl */ `
float chatcnBayer(vec2 px, int n) {
  ivec2 p = ivec2(floor(px)) & (n - 1);
  int bits = n == 2 ? 1 : (n == 4 ? 2 : 3);
  int v = 0;
  for (int k = 0; k < 3; k++) {
    if (k >= bits) break;
    int xb = (p.x >> k) & 1;
    int yb = (p.y >> k) & 1;
    v |= (((xb ^ yb) << 1) | yb) << (2 * (bits - 1 - k));
  }
  return (float(v) + 0.5) / float(n * n);
}
`,
  /** `chatcnBlueNoise(px)` threshold from the 64 x 64 tile bound as `u_blueNoise`. */
  blueNoise: /* glsl */ `
uniform sampler2D u_blueNoise;
float chatcnBlueNoise(vec2 px) {
  ivec2 size = textureSize(u_blueNoise, 0);
  ivec2 p = ivec2(mod(floor(px), vec2(size)));
  return (texelFetch(u_blueNoise, p, 0).r * 255.0 + 0.5) / 256.0;
}
`,
  /**
   * Halftone helpers. `chatcnHalftoneCell(px, cell, angle)` returns the cell center in px (where
   * to sample the image) in `.xy` and the offset from it in cell units in `.zw`.
   * `chatcnHalftoneDot(offset, tone, shape, aa)` returns ink coverage 0 to 1: tone 0 is paper,
   * 1 is solid ink; shape 0 round, 1 square, 2 line; `aa` is the antialias half width in cell
   * units, about `0.75 / cellPx` (fwidth jumps at cell edges, so pass it analytically).
   */
  halftone: /* glsl */ `
vec4 chatcnHalftoneCell(vec2 px, float cell, float angle) {
  float s = sin(angle);
  float c = cos(angle);
  mat2 rot = mat2(c, -s, s, c);
  vec2 q = rot * px / cell;
  vec2 id = floor(q) + 0.5;
  vec2 center = transpose(rot) * (id * cell);
  return vec4(center, q - id);
}
float chatcnHalftoneDot(vec2 offset, float tone, int shape, float aa) {
  float t = clamp(tone, 0.0, 1.0);
  if (t < 0.004) return 0.0;
  if (t > 0.996) return 1.0;
  // Squares and lines only close up at full tone; a little push lets shadows print solid.
  if (shape != 0) t = min(1.0, t * 1.06);
  if (shape == 2) {
    float half_w = 0.5 * t;
    return 1.0 - smoothstep(half_w - aa, half_w + aa, abs(offset.y));
  }
  if (shape == 1) {
    float half_s = 0.5 * sqrt(t);
    float d = max(abs(offset.x), abs(offset.y));
    return 1.0 - smoothstep(half_s - aa, half_s + aa, d);
  }
  // Round: the classic cosine spot function. Dots at light tones, a checkerboard at half,
  // paper dots at dark tones, and continuous across cell edges, so fwidth antialiases cleanly.
  float f = 0.5 * (cos(6.2831853 * offset.x) + cos(6.2831853 * offset.y));
  // Odd polynomial fit of the spot function's area curve, so ink coverage equals tone.
  float u = t - 0.5;
  float u2 = u * u;
  float tc = 0.5 + u * (0.50610 + u2 * (4.30702 + u2 * (-17.07103 + u2 * 31.55910)));
  // A small margin closes the corners just before full tone, so no specks outline solid areas.
  float c = 1.03 - 2.06 * tc;
  float w = max(fwidth(f) * 0.75, 1e-4);
  return smoothstep(c - w, c + w, f);
}
`,
  /** `chatcnHash(p)` cheap stable hash to 0..1. */
  hash: /* glsl */ `
float chatcnHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
`,
  /**
   * `chatcnSimplex(v)` 3D simplex noise in about -1 to 1.
   * After Ashima Arts and Stefan Gustavson, webgl-noise (MIT license).
   */
  simplex: /* glsl */ `
vec4 chatcnPermute(vec4 x) { return mod(((x * 34.0) + 10.0) * x, 289.0); }
vec4 chatcnTaylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
float chatcnSimplex(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
  vec3 i = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);
  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);
  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;
  i = mod(i, 289.0);
  vec4 p = chatcnPermute(chatcnPermute(chatcnPermute(
    i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;
  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);
  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);
  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);
  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));
  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);
  vec4 norm = chatcnTaylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
  vec4 m = max(0.5 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 105.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`,
  /** `chatcnCover(uv, boxAspect, imageAspect)` maps box UVs to image UVs like object-fit: cover. */
  cover: /* glsl */ `
vec2 chatcnCover(vec2 uv, float boxAspect, float imageAspect) {
  vec2 scale = boxAspect > imageAspect
    ? vec2(1.0, imageAspect / boxAspect)
    : vec2(boxAspect / imageAspect, 1.0);
  return (uv - 0.5) * scale + 0.5;
}
`,
} as const

/* -------------------------------------------------------------------------------------------------
 * Sizing: pixel cap and DPR snapping
 * -----------------------------------------------------------------------------------------------*/

export interface BackingSize {
  width: number
  height: number
  /** Backing px per CSS px. */
  dpr: number
}

/**
 * Backing store size for a CSS box. Uses the device pixel ratio up to `maxDpr`, then, when the
 * area passes `maxPixels`, divides the device ratio by the smallest whole number that fits. A
 * whole-number upscale keeps `image-rendering: pixelated` output even: every backing pixel
 * covers the same number of screen pixels, so dither cells never come out uneven.
 */
export function fitBackingStore(
  cssWidth: number,
  cssHeight: number,
  { maxPixels = 1_500_000, maxDpr = 2 }: { maxPixels?: number; maxDpr?: number } = {},
): BackingSize {
  const device = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1
  const base = Math.min(device, maxDpr)
  const area = Math.max(1, cssWidth * cssHeight)
  let dpr = base
  if (area * base * base > maxPixels) {
    const fit = Math.sqrt(maxPixels / area)
    dpr = device / Math.ceil(device / fit)
  }
  return {
    width: Math.max(1, Math.round(cssWidth * dpr)),
    height: Math.max(1, Math.round(cssHeight * dpr)),
    dpr,
  }
}

/**
 * Mip level for sampling an image mapped like `object-fit: cover` into a `boxWidth x boxHeight`
 * backing store, when one sample stands for a `cell` px block. Feed it to `textureLod` so a
 * large photo averages into each cell instead of aliasing.
 */
export function coverLod(
  imageWidth: number,
  imageHeight: number,
  boxWidth: number,
  boxHeight: number,
  cell = 1,
) {
  if (!imageWidth || !imageHeight || !boxWidth || !boxHeight) return 0
  const scale = Math.max(boxWidth / imageWidth, boxHeight / imageHeight)
  return Math.max(0, Math.log2(cell / scale))
}

/** Whole backing pixels per dither cell for a cell size in CSS px. Never below 1. */
export function cellPixels(pixelSize: number, dpr: number) {
  return Math.max(1, Math.round(pixelSize * dpr))
}

/* -------------------------------------------------------------------------------------------------
 * The shared WebGL2 context
 * -----------------------------------------------------------------------------------------------*/

const VERTEX = `#version 300 es
const vec2 verts[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 v_uv;
void main() {
  vec2 p = verts[gl_VertexID];
  v_uv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  gl_Position = vec4(p, 0.0, 1.0);
}`

const PRELUDE = `#version 300 es
precision highp float;
precision highp int;
in vec2 v_uv;
out vec4 out_color;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_dpr;
vec2 chatcnPx() { return vec2(gl_FragCoord.x, u_resolution.y - gl_FragCoord.y); }
`

/** Largest side of the shared canvas. Effects are capped well under it. */
const MAX_SIDE = 4096

/** Shader logs in development only. Bundlers replace `process.env.NODE_ENV` statically. */
const DEV = typeof process !== "undefined" && process.env?.NODE_ENV !== "production"

interface Program {
  program: WebGLProgram
  uniforms: Map<string, WebGLUniformLocation | null>
}

interface Runtime {
  gl: WebGL2RenderingContext
  canvas: HTMLCanvasElement
  vao: WebGLVertexArrayObject
  programs: Map<string, Program | null>
  textures: WeakMap<object, WebGLTexture>
  lost: boolean
  restore: Set<() => void>
}

let runtime: Runtime | null | undefined
let contextsCreated = 0
let forced: EffectRenderer = "auto"
const stats = { handles: 0, frames: 0, lastFrameMs: 0, totalMs: 0 }

/**
 * Forces every new effect onto one path. `2d` is handy for tests and for low-power modes;
 * `auto` restores the default. Existing handles keep their path until they resize.
 */
export function configureEffects({ renderer }: { renderer: EffectRenderer }) {
  forced = renderer
}

/** True when WebGL2 is available in this browser. Creates the shared context on first call. */
export function isWebGL2Supported() {
  return getRuntime() !== null
}

function getRuntime(): Runtime | null {
  if (runtime !== undefined) return runtime
  if (typeof document === "undefined") return null
  try {
    const canvas = document.createElement("canvas")
    canvas.width = 256
    canvas.height = 256
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    })
    if (!gl) {
      runtime = null
      return null
    }
    contextsCreated += 1
    const vao = gl.createVertexArray()
    if (!vao) {
      runtime = null
      return null
    }
    const rt: Runtime = {
      gl,
      canvas,
      vao,
      programs: new Map(),
      textures: new WeakMap(),
      lost: false,
      restore: new Set(),
    }
    canvas.addEventListener("webglcontextlost", (event) => {
      event.preventDefault()
      rt.lost = true
    })
    canvas.addEventListener("webglcontextrestored", () => {
      rt.lost = false
      rt.programs.clear()
      rt.textures = new WeakMap()
      const fresh = gl.createVertexArray()
      if (fresh) rt.vao = fresh
      for (const callback of rt.restore) callback()
    })
    runtime = rt
    return rt
  } catch {
    runtime = null
    return null
  }
}

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    if (DEV) {
      console.error(`chatcn effects: shader failed to compile\n${gl.getShaderInfoLog(shader)}`)
    }
    gl.deleteShader(shader)
    return null
  }
  return shader
}

function getProgram(rt: Runtime, fragment: string): Program | null {
  const cached = rt.programs.get(fragment)
  if (cached !== undefined) return cached
  const { gl } = rt
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX)
  const fs = compile(gl, gl.FRAGMENT_SHADER, PRELUDE + fragment)
  let result: Program | null = null
  if (vs && fs) {
    const program = gl.createProgram()
    if (program) {
      gl.attachShader(program, vs)
      gl.attachShader(program, fs)
      gl.linkProgram(program)
      if (gl.getProgramParameter(program, gl.LINK_STATUS)) {
        result = { program, uniforms: new Map() }
      } else if (DEV) {
        console.error(`chatcn effects: program failed to link\n${gl.getProgramInfoLog(program)}`)
      }
    }
  }
  if (vs) gl.deleteShader(vs)
  if (fs) gl.deleteShader(fs)
  rt.programs.set(fragment, result)
  return result
}

function location(rt: Runtime, program: Program, name: string) {
  if (!program.uniforms.has(name)) {
    program.uniforms.set(name, rt.gl.getUniformLocation(program.program, name))
  }
  return program.uniforms.get(name) ?? null
}

function isData(source: EffectTextureSource): source is EffectDataTexture {
  return "data" in source && source.data instanceof Uint8Array
}

function upload(
  rt: Runtime,
  source: EffectTextureSource,
  options: EffectTextureOptions,
  force: boolean,
): WebGLTexture | null {
  const { gl } = rt
  const key = isData(source) ? source.data : source
  let texture = rt.textures.get(key)
  const fresh = !texture
  if (!texture) {
    texture = gl.createTexture() ?? undefined
    if (!texture) return null
    rt.textures.set(key, texture)
  }
  gl.bindTexture(gl.TEXTURE_2D, texture)
  if (fresh || force) {
    const wrap = options.wrap === "repeat" ? gl.REPEAT : gl.CLAMP_TO_EDGE
    const filter = options.filter === "nearest" ? gl.NEAREST : gl.LINEAR
    const mipmap = options.mipmap ?? (!isData(source) && filter === gl.LINEAR && !options.dynamic)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap)
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      mipmap ? gl.LINEAR_MIPMAP_LINEAR : filter,
    )
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
    if (isData(source)) {
      const r8 = (source.format ?? "r8") === "r8"
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        r8 ? gl.R8 : gl.RGBA8,
        source.width,
        source.height,
        0,
        r8 ? gl.RED : gl.RGBA,
        gl.UNSIGNED_BYTE,
        source.data,
      )
    } else {
      // Throws a SecurityError for a cross-origin image without CORS. The caller handles it.
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource)
    }
    if (mipmap) gl.generateMipmap(gl.TEXTURE_2D)
  }
  return texture
}

/* -------------------------------------------------------------------------------------------------
 * createEffect
 * -----------------------------------------------------------------------------------------------*/

interface TextureEntry {
  source: EffectTextureSource
  options: EffectTextureOptions
  uploaded: boolean
}

/**
 * Mounts an effect on a canvas. The canvas gets a 2D context; the picture is drawn by the shared
 * WebGL2 context (or by `fallback`) and copied in. Call `resize` before the first `render`.
 */
export function createEffect(
  target: HTMLCanvasElement,
  options: CreateEffectOptions,
): EffectHandle {
  const { fragment, fallback, maxPixels = 1_500_000, maxDpr = 2 } = options
  const uniforms: UniformBag = {}
  const textures = new Map<string, TextureEntry>()
  const restoreCallbacks = new Set<() => void>()
  let size: BackingSize = { width: 0, height: 0, dpr: 1 }
  let mode: EffectHandle["mode"] = "none"
  let ctx: CanvasRenderingContext2D | null = null
  let disposed = false
  stats.handles += 1

  const pick = (): EffectHandle["mode"] => {
    const wanted = forced !== "auto" ? forced : (options.renderer ?? "auto")
    if (wanted !== "2d") {
      const rt = getRuntime()
      if (rt && !rt.lost && getProgram(rt, fragment)) return "webgl"
    }
    return fallback ? "2d" : "none"
  }

  const onRestore = () => {
    for (const entry of textures.values()) entry.uploaded = false
    for (const callback of restoreCallbacks) callback()
  }
  getRuntime()?.restore.add(onRestore)

  const draw2d = (time: number) => {
    if (!ctx || !fallback) return
    ctx.save()
    ctx.clearRect(0, 0, size.width, size.height)
    const sources = new Map<string, EffectTextureSource>()
    for (const [name, entry] of textures) sources.set(name, entry.source)
    fallback({
      ctx,
      width: size.width,
      height: size.height,
      dpr: size.dpr,
      time,
      uniforms,
      textures: sources,
    })
    ctx.restore()
  }

  const drawGl = (time: number) => {
    const rt = getRuntime()
    if (!rt || rt.lost || !ctx) return false
    const program = getProgram(rt, fragment)
    if (!program) return false
    const { gl, canvas } = rt
    const { width, height } = size
    if (canvas.width < width || canvas.height < height) {
      canvas.width = Math.min(MAX_SIDE, Math.max(canvas.width, width))
      canvas.height = Math.min(MAX_SIDE, Math.max(canvas.height, height))
    }
    gl.viewport(0, 0, width, height)
    gl.disable(gl.BLEND)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    gl.useProgram(program.program)
    gl.bindVertexArray(rt.vao)
    gl.uniform2f(location(rt, program, "u_resolution"), width, height)
    gl.uniform1f(location(rt, program, "u_time"), time)
    gl.uniform1f(location(rt, program, "u_dpr"), size.dpr)
    for (const [name, value] of Object.entries(uniforms)) {
      const loc = location(rt, program, name)
      if (!loc) continue
      if (typeof value === "number") gl.uniform1f(loc, value)
      else if (typeof value === "boolean") gl.uniform1f(loc, value ? 1 : 0)
      else if (value.length === 2) gl.uniform2f(loc, value[0], value[1])
      else if (value.length === 3) gl.uniform3f(loc, value[0], value[1], value[2])
      else gl.uniform4f(loc, value[0], value[1], value[2], value[3])
    }
    let unit = 0
    for (const [name, entry] of textures) {
      gl.activeTexture(gl.TEXTURE0 + unit)
      const texture = upload(
        rt,
        entry.source,
        entry.options,
        !entry.uploaded || !!entry.options.dynamic,
      )
      entry.uploaded = true
      if (!texture) continue
      gl.uniform1i(location(rt, program, name), unit)
      unit += 1
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    ctx.clearRect(0, 0, width, height)
    // The viewport sits at the bottom left of the shared canvas; copy that corner.
    ctx.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height)
    return true
  }

  return {
    get mode() {
      return mode
    },
    get size() {
      return size
    },
    resize(cssWidth, cssHeight) {
      const next = fitBackingStore(cssWidth, cssHeight, { maxPixels, maxDpr })
      mode = pick()
      if (!ctx) ctx = target.getContext("2d")
      if (next.width === size.width && next.height === size.height && next.dpr === size.dpr) {
        return false
      }
      size = next
      target.width = next.width
      target.height = next.height
      return true
    },
    setUniforms(values) {
      Object.assign(uniforms, values)
    },
    setTexture(name, source, textureOptions = {}) {
      if (!source) {
        textures.delete(name)
        return
      }
      const current = textures.get(name)
      if (current && current.source === source && !textureOptions.dynamic) return
      textures.set(name, { source, options: textureOptions, uploaded: false })
    },
    render(time = 0) {
      if (disposed || size.width === 0) return
      const start = performance.now()
      // A tainted image throws a SecurityError from drawGl. The caller shows its error state.
      if (mode === "webgl") {
        if (!drawGl(time)) {
          mode = fallback ? "2d" : "none"
          draw2d(time)
        }
      } else if (mode === "2d") {
        draw2d(time)
      }
      stats.frames += 1
      stats.lastFrameMs = performance.now() - start
      stats.totalMs += stats.lastFrameMs
    },
    onRestore(callback) {
      restoreCallbacks.add(callback)
      return () => restoreCallbacks.delete(callback)
    },
    dispose() {
      if (disposed) return
      disposed = true
      stats.handles -= 1
      getRuntime()?.restore.delete(onRestore)
      restoreCallbacks.clear()
      textures.clear()
    },
  }
}

/**
 * Numbers for the engine demo and for tests: WebGL contexts created (stays at 1), live effect
 * handles, frames drawn, the cost of the last one and of all of them in ms.
 */
export function getEffectStats() {
  return {
    contexts: contextsCreated,
    handles: stats.handles,
    frames: stats.frames,
    lastFrameMs: stats.lastFrameMs,
    totalMs: stats.totalMs,
  }
}

/* -------------------------------------------------------------------------------------------------
 * Frame clock: one requestAnimationFrame loop for every effect, each with its own fps cap
 * -----------------------------------------------------------------------------------------------*/

interface FrameSubscriber {
  callback: (timeMs: number) => void
  interval: number
  last: number
}

const subscribers = new Set<FrameSubscriber>()
let rafId = 0

function tick(now: number) {
  rafId = 0
  for (const sub of subscribers) {
    // Small slack so a 30 fps cap on a 60 Hz display lands on every second frame, not every third.
    if (now - sub.last >= sub.interval - 2) {
      sub.last = now
      sub.callback(now)
    }
  }
  if (subscribers.size > 0) rafId = requestAnimationFrame(tick)
}

/**
 * Calls `callback(timeMs)` at most `fps` times a second from a loop shared by every effect.
 * Returns the unsubscribe function. The loop stops by itself when nothing is subscribed.
 */
export function addFrameCallback(callback: (timeMs: number) => void, fps = 30) {
  const sub: FrameSubscriber = { callback, interval: 1000 / Math.max(1, fps), last: -Infinity }
  subscribers.add(sub)
  if (!rafId && typeof requestAnimationFrame !== "undefined") rafId = requestAnimationFrame(tick)
  return () => {
    subscribers.delete(sub)
    if (subscribers.size === 0 && rafId) {
      cancelAnimationFrame(rafId)
      rafId = 0
    }
  }
}

/* -------------------------------------------------------------------------------------------------
 * Visibility: one IntersectionObserver, page visibility and media queries
 * -----------------------------------------------------------------------------------------------*/

const visibilityCallbacks = new WeakMap<Element, Set<(visible: boolean) => void>>()
let intersection: IntersectionObserver | null = null

/**
 * Reports whether `element` is on screen (with a 100 px margin, so loops start just before they
 * scroll in). One observer serves every effect on the page. Returns the unsubscribe function.
 */
export function observeVisibility(element: Element, callback: (visible: boolean) => void) {
  if (typeof IntersectionObserver === "undefined") {
    callback(true)
    return () => {}
  }
  if (!intersection) {
    intersection = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const set = visibilityCallbacks.get(entry.target)
          if (set) for (const cb of set) cb(entry.isIntersecting)
        }
      },
      { rootMargin: "100px" },
    )
  }
  let set = visibilityCallbacks.get(element)
  if (!set) {
    set = new Set()
    visibilityCallbacks.set(element, set)
    intersection.observe(element)
  }
  set.add(callback)
  return () => {
    const current = visibilityCallbacks.get(element)
    if (!current) return
    current.delete(callback)
    if (current.size === 0) {
      visibilityCallbacks.delete(element)
      intersection?.unobserve(element)
    }
  }
}

/** True while the tab is visible. */
export function isPageVisible() {
  return typeof document === "undefined" || document.visibilityState !== "hidden"
}

/** Calls back on `visibilitychange`. Returns the unsubscribe function. */
export function onPageVisibility(callback: (visible: boolean) => void) {
  if (typeof document === "undefined") return () => {}
  const handler = () => callback(isPageVisible())
  document.addEventListener("visibilitychange", handler)
  return () => document.removeEventListener("visibilitychange", handler)
}

/** Current value of a media query; false on the server. */
export function matchesMedia(query: string) {
  return typeof window !== "undefined" && window.matchMedia?.(query).matches === true
}

/** Subscribes to a media query. Returns the unsubscribe function. */
export function subscribeMedia(query: string, callback: (matches: boolean) => void) {
  if (typeof window === "undefined" || !window.matchMedia) return () => {}
  const list = window.matchMedia(query)
  const handler = () => callback(list.matches)
  list.addEventListener("change", handler)
  return () => list.removeEventListener("change", handler)
}

export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)"
export const CONTRAST_MORE = "(prefers-contrast: more)"
export const FORCED_COLORS = "(forced-colors: active)"

/* -------------------------------------------------------------------------------------------------
 * Images
 * -----------------------------------------------------------------------------------------------*/

/** Why an image cannot feed an effect. `cors` means the host sends no CORS header. */
export class EffectImageError extends Error {
  readonly reason: "network" | "cors"
  constructor(reason: "network" | "cors", src: string) {
    super(
      reason === "cors"
        ? `The image at ${src} cannot be read by a canvas. Serve it with Access-Control-Allow-Origin, or from your own domain.`
        : `The image at ${src} did not load. Check the URL, then retry.`,
    )
    this.name = "EffectImageError"
    this.reason = reason
  }
}

const imageCache = new Map<string, Promise<HTMLImageElement>>()
const IMAGE_CACHE_LIMIT = 64

function readable(image: HTMLImageElement) {
  try {
    const probe = document.createElement("canvas")
    probe.width = 1
    probe.height = 1
    const ctx = probe.getContext("2d", { willReadFrequently: true })
    ctx?.drawImage(image, 0, 0, 1, 1)
    ctx?.getImageData(0, 0, 1, 1)
    return true
  } catch {
    return false
  }
}

/**
 * Loads and decodes an image with `crossOrigin="anonymous"`, checks that a canvas may read it,
 * and caches the promise by URL, so 40 tiles of one picture fetch and upload it once.
 * Rejects with `EffectImageError`.
 */
export function loadEffectImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src)
  if (cached) return cached
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image()
    image.crossOrigin = "anonymous"
    image.decoding = "async"
    image.onload = () => {
      image
        .decode()
        .catch(() => {})
        .then(() => {
          if (readable(image)) resolve(image)
          else reject(new EffectImageError("cors", src))
        })
    }
    image.onerror = () => reject(new EffectImageError("network", src))
    image.src = src
  })
  promise.catch(() => imageCache.delete(src))
  imageCache.set(src, promise)
  if (imageCache.size > IMAGE_CACHE_LIMIT) {
    const oldest = imageCache.keys().next().value
    if (oldest !== undefined) imageCache.delete(oldest)
  }
  return promise
}

/** Natural aspect ratio (width / height) of a loaded image, 1 when unknown. */
export function imageAspect(image: { naturalWidth?: number; naturalHeight?: number }) {
  const w = image.naturalWidth ?? 0
  const h = image.naturalHeight ?? 0
  return w > 0 && h > 0 ? w / h : 1
}

/** Packs an RGBA tuple for a canvas 2D fill without writing a color function by hand. */
export function rgbaToCss([r, g, b, a]: EffectRGBA) {
  const to = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255)
  // design-lint-ignore-next-line raw-color: converts a resolved theme token for canvas 2D
  return `rgb(${to(r)} ${to(g)} ${to(b)} / ${Math.min(1, Math.max(0, a)).toFixed(3)})`
}

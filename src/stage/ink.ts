import * as THREE from 'three'

/**
 * Draws the scene as ink outlines and flat washes.
 *
 * 1. Every solid writes its flat colour, its number and which way it faces.
 * 2. A plain white render gives light and shadow, which becomes three flat tones.
 * 3. Tolerance zones are drawn as a mask, hidden where a solid is in front.
 * 4. A last pass inks the places where the number or the facing changes, and mixes everything.
 */

export type Finish = 'solid' | 'cut' | 'soft'
const FINISH: Record<Finish, number> = { solid: 1, cut: 0.75, soft: 0.5 }

let count = 0
/** Neighbouring things need different numbers, or no line is drawn between them. 200 and up are for cut faces. */
export const nextNumber = () => (count = (count % 199) + 1)

export function wash(color: THREE.ColorRepresentation, options: { finish?: Finish; map?: THREE.Texture; number?: number } = {}): THREE.ShaderMaterial {
  const { finish = 'solid', map, number = nextNumber() } = options
  // Colours stay exactly as written, so no conversion happens on the way in or out.
  const rgb = new THREE.Color().setStyle(new THREE.Color(color).getStyle(), THREE.LinearSRGBColorSpace)
  return new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    defines: map ? { USE_PICTURE: '' } : {},
    uniforms: { color: { value: rgb }, info: { value: new THREE.Vector2(number / 255, FINISH[finish]) }, picture: { value: map ?? null }, place: { value: map ? map.matrix : new THREE.Matrix3() } },
    vertexShader: `
      out vec3 facing; out vec2 spot; uniform mat3 place;
      void main() { facing = normalMatrix * normal; spot = (place * vec3(uv, 1.0)).xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float; in vec3 facing; in vec2 spot;
      uniform vec3 color; uniform vec2 info; uniform sampler2D picture;
      layout(location = 0) out vec4 paint; layout(location = 1) out vec4 shape;
      void main() {
        vec3 n = normalize(facing); if (n.z < 0.0) n = -n;
        #ifdef USE_PICTURE
          paint = vec4(texture(picture, spot).rgb, 1.0);
        #else
          paint = vec4(color, 1.0);
        #endif
        shape = vec4(n.xy * 0.5 + 0.5, info);
      }`,
  })
}

/** Paper with ink on it in small dots, larger where it is darker. `print` says how dark each of them is. */
export function halftone(paper: THREE.ColorRepresentation, ink: THREE.ColorRepresentation): { material: THREE.ShaderMaterial; print: (page: { across: number; down: number; tones: Float32Array }) => void } {
  const flat = (color: THREE.ColorRepresentation) => new THREE.Color().setStyle(new THREE.Color(color).getStyle(), THREE.LinearSRGBColorSpace)
  const uniforms = { paper: { value: flat(paper) }, ink: { value: flat(ink) }, info: { value: new THREE.Vector2(nextNumber() / 255, FINISH.solid) }, tones: { value: null as THREE.DataTexture | null }, dots: { value: new THREE.Vector2(1, 1) } }
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    side: THREE.DoubleSide,
    uniforms,
    vertexShader: `
      out vec3 facing; out vec2 spot;
      void main() { facing = normalMatrix * normal; spot = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      precision highp float; in vec3 facing; in vec2 spot;
      uniform vec3 paper; uniform vec3 ink; uniform vec2 info; uniform vec2 dots; uniform sampler2D tones;
      layout(location = 0) out vec4 paint; layout(location = 1) out vec4 shape;
      void main() {
        vec3 n = normalize(facing); if (n.z < 0.0) n = -n;
        vec2 at = spot * dots;
        // Every second row is half a dot to the side.
        at.x += 0.5 * mod(floor(at.y), 2.0);
        vec2 cell = floor(at);
        float tone = texture(tones, vec2(clamp((cell.x + 0.25) / dots.x, 0.0, 0.9999), (cell.y + 0.5) / dots.y)).r;
        float edge = length(fract(at) - 0.5) - sqrt(tone / 3.1416);
        float soft = max(1e-4, length(fwidth(at)) * 0.6);
        paint = vec4(mix(ink, paper, tone < 0.004 ? 1.0 : smoothstep(-soft, soft, edge)), 1.0);
        shape = vec4(n.xy * 0.5 + 0.5, info);
      }`,
  })
  return {
    material,
    print({ across, down, tones }) {
      uniforms.tones.value?.dispose()
      const texture = new THREE.DataTexture(tones, across, down, THREE.RedFormat, THREE.FloatType)
      texture.needsUpdate = true
      uniforms.tones.value = texture
      uniforms.dots.value.set(across, down)
    },
  }
}

/** `line` inks the edges of a zone, so that its shape can be seen through its flat tint. */
export type Tint = 'zone' | 'line' | 'clash'

export class InkRenderer {
  private readonly gl: THREE.WebGLRenderer
  private readonly shapes: THREE.WebGLRenderTarget
  private readonly light: THREE.WebGLRenderTarget
  private readonly tints: THREE.WebGLRenderTarget
  private readonly white = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  private readonly page = new THREE.Scene()
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly mix: THREE.ShaderMaterial
  private readonly masks: Record<Tint, THREE.ShaderMaterial>
  readonly solids = new THREE.Scene()
  readonly zones = new THREE.Scene()
  private size = { width: 1, height: 1, ratio: 1 }

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.gl.outputColorSpace = THREE.LinearSRGBColorSpace
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = THREE.PCFShadowMap
    this.gl.shadowMap.autoUpdate = false
    const target = (options: THREE.RenderTargetOptions) =>
      new THREE.WebGLRenderTarget(1, 1, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, ...options })
    this.shapes = target({ count: 2, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) })
    this.light = target({ minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
    this.tints = target({ depthBuffer: false })

    const mask = (r: number, g: number, b = 0) => new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, side: THREE.DoubleSide, depthTest: false, depthWrite: false,
      uniforms: { depth: { value: this.shapes.depthTexture }, tint: { value: new THREE.Vector4(r, g, b, 1) } },
      vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp float; uniform highp sampler2D depth; uniform vec4 tint; out vec4 ink;
        void main() { if (gl_FragCoord.z > texelFetch(depth, ivec2(gl_FragCoord.xy), 0).r + 1e-5) discard; ink = tint; }`,
    })
    this.masks = { zone: mask(1, 0), line: mask(1, 0, 1), clash: mask(0, 1) }

    const [paint, shape] = this.shapes.textures
    this.mix = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      uniforms: {
        paint: { value: paint }, shape: { value: shape }, light: { value: this.light.texture }, tints: { value: this.tints.texture },
        px: { value: 1 }, size: { value: new THREE.Vector2(1, 1) }, lamp: { value: new THREE.Vector2(0.5, 0.5) },
      },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: MIX,
    })
    this.page.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mix))
  }

  /** The material for things in `zones`. */
  tint(kind: Tint): THREE.Material { return this.masks[kind] }

  /** `lamp` is where the light pools, as a fraction of the picture from the bottom left. */
  resize(width: number, height: number, ratio: number, lamp: [number, number]): void {
    this.size = { width, height, ratio }
    this.gl.setPixelRatio(ratio)
    this.gl.setSize(width, height, false)
    const [w, h] = [Math.max(1, Math.floor(width * ratio)), Math.max(1, Math.floor(height * ratio))]
    for (const t of [this.shapes, this.light, this.tints]) t.setSize(w, h)
    const { px, size, lamp: at } = this.mix.uniforms
    if (px) px.value = ratio
    if (size) (size.value as THREE.Vector2).set(w, h)
    if (at) (at.value as THREE.Vector2).set(...lamp)
  }

  render(camera: THREE.Camera): void {
    const { gl } = this
    gl.setClearColor(0x000000, 0)
    gl.setRenderTarget(this.shapes)
    gl.render(this.solids, camera)
    this.solids.overrideMaterial = this.white
    gl.shadowMap.needsUpdate = true
    gl.setRenderTarget(this.light)
    gl.render(this.solids, camera)
    this.solids.overrideMaterial = null
    gl.setRenderTarget(this.tints)
    gl.render(this.zones, camera)
    gl.setRenderTarget(null)
    gl.render(this.page, this.flat)
  }

  get ratio() { return this.size.ratio }
  get canvas(): HTMLCanvasElement { return this.gl.domElement }

  dispose(): void {
    for (const t of [this.shapes, this.light, this.tints]) t.dispose()
    this.gl.dispose()
    // Browsers keep only a few of these open, so one that has left the page is given back at once.
    const canvas = this.gl.domElement
    setTimeout(() => { if (!canvas.isConnected) this.gl.forceContextLoss() })
  }
}

const MIX = `
precision highp float;
uniform sampler2D paint, shape, light, tints;
uniform float px; uniform vec2 size, lamp;
out vec4 color;

const vec3 INK = vec3(43.0, 30.0, 22.0) / 255.0;
const vec3 BLUE = vec3(64.0, 104.0, 224.0) / 255.0, BLUE_LINE = vec3(24.0, 48.0, 140.0) / 255.0;
const vec3 RED = vec3(214.0, 60.0, 46.0) / 255.0, RED_LINE = vec3(150.0, 28.0, 20.0) / 255.0;

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
vec3 facing(vec4 s) { vec2 n = s.xy * 2.0 - 1.0; return vec3(n, sqrt(max(0.0, 1.0 - dot(n, n)))); }

void main() {
  vec2 css = gl_FragCoord.xy / px;
  // A slow wobble of about half a pixel keeps the lines from looking ruled.
  vec2 at = gl_FragCoord.xy + (vec2(noise(css / 34.0), noise(css / 34.0 + 91.0)) - 0.5) * 1.3 * px;
  vec2 uv = at / size;
  vec4 here = texture(shape, uv), tint = texture(tints, uv);

  // Most of the picture is nowhere near a line. Four neighbours just past the reach of a line are enough to tell.
  bool lines = false;
  for (int i = 0; i < 4; i++) {
    vec2 d = vec2(i < 2 ? float(i * 2 - 1) : 0.0, i < 2 ? 0.0 : float(i * 2 - 5)) * 1.65 * px / size;
    vec4 there = texture(shape, uv + d), t = texture(tints, uv + d);
    lines = lines || any(greaterThan(abs(here.rgb - there.rgb), vec3(0.02, 0.02, 0.002))) || abs(t.r - tint.r) + abs(t.g - tint.g) > 0.5;
  }

  float outline = 0.0, crease = 0.0, edge = 0.0;
  if (lines) for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988; vec2 d = vec2(cos(a), sin(a)) * px / size;
    vec4 there = texture(shape, uv + d * 1.15);
    bool soft = abs(here.a - 0.5) < 0.1 || abs(there.a - 0.5) < 0.1;
    if (abs(here.b - there.b) > 0.002) { if (!soft) outline += 1.0; }
    vec4 close = texture(shape, uv + d * 0.75);
    if (abs(here.b - close.b) < 0.002 && here.a > 0.6 && dot(facing(here), facing(close)) < 0.82) crease += 1.0;
    vec4 t = texture(tints, uv + d * 0.95);
    if (abs(t.r - tint.r) + abs(t.g - tint.g) > 0.5) edge += 1.0;
  }
  float ink = max(smoothstep(0.4, 4.2, outline), 0.9 * smoothstep(0.4, 4.2, crease));

  float lit = texture(light, uv).r;
  float tone = 0.7 + 0.16 * smoothstep(0.08, 0.14, lit) + 0.14 * smoothstep(0.5, 0.58, lit);
  float pool = 0.955 + 0.06 * noise(css / 70.0) + 0.02 * noise(css / 9.0);
  vec2 away = (uv - lamp) * vec2(1.5, 1.15);
  float dusk = 0.3 * smoothstep(0.25, 1.05, length(away)) - 0.05;

  vec3 c = texture(paint, uv).rgb;
  c *= pool * (1.0 - (1.0 - tone) * vec3(0.86, 1.0, 0.92)) * (1.0 - dusk * vec3(0.8, 1.0, 1.2));

  // A cut face is hatched. Its number sets the lean and spacing, so that touching parts look different.
  if (abs(here.a - 0.75) < 0.1) {
    float number = floor(here.b * 255.0 + 0.5);
    float lean = mod(number, 2.0) < 0.5 ? 1.0 : -1.0, gap = mod(number, 4.0) < 1.5 ? 11.0 : 7.0;
    float line = abs(fract((css.x + lean * css.y) / gap) - 0.5) * gap;
    c = mix(c, INK, 0.6 * (1.0 - smoothstep(0.7, 1.5, line)));
  }

  vec3 zone = tint.g > 0.5 ? RED : BLUE, line = tint.g > 0.5 ? RED_LINE : BLUE_LINE;
  float covered = max(tint.r, tint.g);
  c = mix(c, INK, ink);
  c = mix(c, zone, covered * mix(0.66, 0.45, ink));
  if (tint.b > 0.5) c = mix(c, BLUE_LINE, 0.85);
  if (edge > 0.0) {
    vec2 d = 1.2 * px / size; float red = tint.g;
    red = max(red, max(max(texture(tints, uv + vec2(d.x, 0)).g, texture(tints, uv - vec2(d.x, 0)).g), max(texture(tints, uv + vec2(0, d.y)).g, texture(tints, uv - vec2(0, d.y)).g)));
    c = mix(c, red > 0.5 ? RED_LINE : BLUE_LINE, smoothstep(0.4, 4.0, edge));
  }
  color = vec4(clamp(c, 0.0, 1.0), 1.0);
}`

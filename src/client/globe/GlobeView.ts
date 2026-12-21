// The living globe of Terra, and its flat atlas twin. Plain three.js: one sphere (or
// plane) with a custom shader that reads a region-id texture, so every region can be
// tinted, outlined and highlighted on the GPU without any region geometry.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { makeLocator, type GameMap } from '../../shared/mapgen.ts';
import type { Unit } from '../../shared/engine.ts';
import { latLonToVec, noisePerm } from '../../shared/rng.ts';
import { paintBase } from './paint.ts';
import { getTheme } from '../theme.ts';

export interface Arrow { kind: 'move' | 'support' | 'convoy' | 'hold'; from: number; to: number; via?: number; color: string; failed?: boolean; faint?: boolean }
export interface NationColor { id: number; color: string; name?: string; status?: string }

const baseCache = new Map<string, { rgba: Uint8Array; dist: Float32Array }>();
const PIXEL = 3; // screen pixels per rendered pixel in the pixel-art look
const S = 64; // state texture side: 4096 regions max

const vert = /* glsl */ `
  varying vec2 vUv; varying vec3 vNormalW; varying vec3 vPosW;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vPosW = wp.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }`;
// The fragment shader rebuilds the exact region under every pixel instead of trusting the
// 2048x1024 id raster: it warps the point with the same Perlin noise as shared/mapgen.ts and
// picks the nearest Voronoi seed among the raster's 3x3 neighbourhood. Borders become
// distance fields, so they stay crisp and one pixel wide at any zoom.
const frag = /* glsl */ `
  precision highp float; precision highp int;
  out highp vec4 fragColor;
  uniform sampler2D uId; uniform sampler2D uBase; uniform sampler2D uState; uniform sampler2D uHi; uniform sampler2D uInfo;
  uniform highp sampler2D uSeeds; uniform sampler2D uPerm; uniform sampler2D uDist;
  uniform vec2 uSize; uniform vec3 uSun; uniform float uFlat; uniform float uTime; uniform float uDetail; uniform float uAnyHi; uniform float uPixel;
  varying vec2 vUv; varying vec3 vNormalW; varying vec3 vPosW;

  const vec3 G[16] = vec3[16](vec3(1,1,0), vec3(-1,1,0), vec3(1,-1,0), vec3(-1,-1,0), vec3(1,0,1), vec3(-1,0,1), vec3(1,0,-1), vec3(-1,0,-1),
    vec3(0,1,1), vec3(0,-1,1), vec3(0,1,-1), vec3(0,-1,-1), vec3(1,1,0), vec3(0,-1,1), vec3(-1,1,0), vec3(0,-1,-1));
  int P(int t, int i) { return int(texelFetch(uPerm, ivec2(i, t), 0).r * 255.0 + 0.5); }
  float gr(int h, vec3 p) { return dot(G[h & 15], p); }
  float noise3(int t, vec3 p) {
    vec3 F = floor(p); vec3 f = p - F;
    ivec3 I = ivec3(F) & 255;
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    int A = P(t, I.x) + I.y, AA = P(t, A) + I.z, AB = P(t, A + 1) + I.z;
    int B = P(t, I.x + 1) + I.y, BA = P(t, B) + I.z, BB = P(t, B + 1) + I.z;
    return mix(
      mix(mix(gr(P(t, AA), f), gr(P(t, BA), f - vec3(1, 0, 0)), u.x), mix(gr(P(t, AB), f - vec3(0, 1, 0)), gr(P(t, BB), f - vec3(1, 1, 0)), u.x), u.y),
      mix(mix(gr(P(t, AA + 1), f - vec3(0, 0, 1)), gr(P(t, BA + 1), f - vec3(1, 0, 1)), u.x), mix(gr(P(t, AB + 1), f - vec3(0, 1, 1)), gr(P(t, BB + 1), f - vec3(1, 1, 1)), u.x), u.y),
      u.z);
  }
  vec3 warp(vec3 v) {
    const float W1 = 0.055, F1 = 3.2, W2 = 0.018, F2 = 11.0;
    vec3 w = v + vec3(
      W1 * noise3(0, v * F1) + W2 * noise3(0, v * F2 + vec3(7, 0, 0)),
      W1 * noise3(1, v * F1) + W2 * noise3(1, v * F2 + vec3(0, 7, 0)),
      W1 * noise3(2, v * F1) + W2 * noise3(2, v * F2 + vec3(0, 0, 7)));
    return normalize(w);
  }
  int rawId(ivec2 t) { vec4 c = texelFetch(uId, t, 0); return int(c.r * 255.0 + 0.5) + int(c.g * 255.0 + 0.5) * 256; }
  vec3 seedOf(int id) { return texelFetch(uSeeds, ivec2(id - (id / ${S}) * ${S}, id / ${S}), 0).xyz; }
  vec4 fetch(sampler2D t, int id) { return texelFetch(t, ivec2(id - (id / ${S}) * ${S}, id / ${S}), 0); }
  float kindOf(vec4 info) { return info.r < 0.1 ? 0.0 : info.r < 0.6 ? 1.0 : 2.0; } // sea, land, ice
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }

  // a border line: anti-aliased for the atlas look; in the pixel look the scene is drawn at
  // low resolution and every line is a hard edge w pixels from the border
  float edgeLine(float epx, float a, float b, float w) {
    return uPixel > 0.5 ? step(epx, w) : 1.0 - smoothstep(a, b, epx);
  }
  // 4x4 ordered dither, for banding gradients into a limited palette
  float bayer(vec2 f) {
    ivec2 q = ivec2(mod(f, 4.0));
    int i = q.x + q.y * 4;
    const float M[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
    return (M[i] + 0.5) / 16.0;
  }

  void main() {
    vec2 uv = vec2(vUv.x, 1.0 - vUv.y);
    float lat = (0.5 - uv.y) * 3.14159265, lon = uv.x * 6.2831853 - 3.14159265;
    vec3 v = vec3(cos(lat) * cos(lon), sin(lat), -cos(lat) * sin(lon));
    vec3 p = warp(v);
    ivec2 isz = ivec2(uSize);
    ivec2 tc = ivec2(floor(uv * uSize));
    // nearest and second-nearest seed among the neighbourhood's candidates
    int id = -1, id2 = -1; float d1 = 1e9, d2 = 1e9; vec3 s1 = vec3(0), s2 = vec3(0);
    for (int dy = -1; dy <= 1; dy++) for (int dx = -1; dx <= 1; dx++) {
      ivec2 t = ivec2((tc.x + dx + isz.x) % isz.x, clamp(tc.y + dy, 0, isz.y - 1));
      int c = rawId(t);
      if (c == id || c == id2) continue;
      vec3 s = seedOf(c); vec3 dd = p - s; float d = dot(dd, dd);
      if (d < d1) { id2 = id; d2 = d1; s2 = s1; id = c; d1 = d; s1 = s; }
      else if (d < d2) { id2 = c; d2 = d; s2 = s; }
    }
    // distance (in warped sphere units) to the bisector between the two regions
    float e = id2 < 0 ? 1.0 : (d2 - d1) / (2.0 * length(s1 - s2));
    // pixel size in the same units, from the (continuous) warped position: fwidth(e) itself
    // jumps where the candidate pair changes and would paint specks along texel edges
    float fw = max(max(length(dFdx(p)), length(dFdy(p))), 1e-7);

    vec4 st = fetch(uState, id), hi = fetch(uHi, id), info = fetch(uInfo, id);
    // state alpha: 0 unowned, ~0.78 the player's own nation, 1 any other nation
    float owned = step(0.1, st.a), mine = owned * step(st.a, 0.9);
    float k1 = kindOf(info);
    // base paint: mipmapped when zoomed out; when magnified, bilinear over texels of the
    // same kind only, so sea colour never bleeds over a coast (and vice versa)
    vec3 base;
    float texelsPerPx = max(fwidth(uv.x) * uSize.x, fwidth(uv.y) * uSize.y);
    if (texelsPerPx > 0.9) base = texture(uBase, uv).rgb;
    else {
      vec2 f = uv * uSize - 0.5; ivec2 i0 = ivec2(floor(f)); vec2 fr = fract(f);
      vec3 acc = vec3(0); float wsum = 0.0;
      for (int k = 0; k < 4; k++) {
        ivec2 o = ivec2(k & 1, k >> 1);
        ivec2 t = ivec2((i0.x + o.x + isz.x) % isz.x, clamp(i0.y + o.y, 0, isz.y - 1));
        float w = (o.x == 1 ? fr.x : 1.0 - fr.x) * (o.y == 1 ? fr.y : 1.0 - fr.y);
        w *= kindOf(fetch(uInfo, rawId(t))) == k1 ? 1.0 : 0.0005;
        acc += texelFetch(uBase, t, 0).rgb * w; wsum += w;
      }
      base = acc / wsum;
      // fine paper grain so close-ups never look smeared (the pixel look dithers instead)
      float g = vnoise(uv * uSize * 6.0) * 0.6 + vnoise(uv * uSize * 17.0) * 0.4;
      if (uPixel < 0.5) base *= 0.965 + 0.07 * g;
    }
    vec3 col = base;
    if (k1 == 0.0) {
      // shallow-water wash and contour lines echoing the coast, anti-aliased at any zoom
      float stretch = 1.0 / max(0.15, cos(lat));
      float dd = texture(uDist, uv).r / sqrt(stretch);
      float fd = max(fwidth(dd), 1e-4);
      if (uPixel > 0.5) {
        // shallows in two hard bands, then one-pixel contour lines when close enough to see them
        col = mix(col, vec3(0.73, 0.98, 0.92), dd < 2.3 ? 0.55 : dd < 4.6 ? 0.3 : 0.0);
        if (fd < 0.9) for (int k = 1; k < 3; k++) {
          float c = k == 1 ? 7.5 : 13.0;
          if (abs(dd - c) < 0.5 * fd + 0.05) col *= 0.84;
        }
      } else {
        col = mix(col, vec3(0.73, 0.98, 0.92), 0.52 * (1.0 - smoothstep(0.0, 4.6, dd)));
        for (int k = 0; k < 3; k++) {
          float c = k == 0 ? 3.2 : k == 1 ? 7.5 : 13.0;
          float a = 1.0 - smoothstep(0.42 - fd, 0.42 + fd, abs(dd - c));
          col *= 1.0 - 0.12 * a * clamp(0.9 / fd, 0.0, 1.0);
        }
      }
    }
    if (owned > 0.5) col = mix(col, col * st.rgb * 1.55, mine > 0.5 ? 0.72 : 0.58);

    // borders as anti-aliased lines of constant on-screen width
    float epx = e / fw; // distance to the border in screen pixels
    if (id2 >= 0) {
      vec4 info2 = fetch(uInfo, id2); vec4 st2 = fetch(uState, id2);
      float k2 = kindOf(info2);
      bool coast = (k1 == 0.0) != (k2 == 0.0);
      float owned2 = step(0.1, st2.a);
      bool anyOwned = owned > 0.5 || owned2 > 0.5;
      bool nationEdge = k1 > 0.5 && k2 > 0.5 && anyOwned && (owned != owned2 || distance(st.rgb, st2.rgb) > 0.01);
      // the player's own frontier (land or coast): a bold line in their colour with a light inner glow
      bool myEdge = mine > 0.5 && (owned2 < 0.5 || st2.a > 0.9 || k2 == 0.0);
      vec3 ink = vec3(0.13, 0.16, 0.2);
      if (myEdge) {
        float c = edgeLine(epx, 2.0, 3.0, 1.5);
        float glow = edgeLine(epx, 3.0, 9.0, 3.5) * (1.0 - c);
        float breathe = 0.55 + 0.25 * sin(uTime * 2.2);
        col = mix(col, vec3(1.0, 0.98, 0.9), breathe * glow);
        col = mix(col, st.rgb * 0.42, 0.95 * c);
      } else if (nationEdge) {
        vec3 nc = (owned > 0.5 ? st.rgb : st2.rgb) * 0.5;
        float c = edgeLine(epx, 1.1, 2.1, 1.0);
        col = mix(col, nc, 0.9 * c);
      } else if (coast) {
        float c = edgeLine(epx, 0.35, 1.25, 0.6);
        col = mix(col, ink, 0.7 * c);
      } else if (k1 > 0.5 && k2 > 0.5) {
        float c = edgeLine(epx, 0.0, 0.9, 0.5);
        col = mix(col, ink, (0.24 + 0.18 * uDetail) * c);
      } else if (k1 == 0.0 && k2 == 0.0) {
        float c = edgeLine(epx, 0.0, 0.9, 0.5);
        col = mix(col, vec3(0.2, 0.3, 0.38), (0.12 + 0.17 * uDetail) * c);
      }
    }
    // highlights: legal targets pulse, selection glows
    float pulse = 0.5 + 0.5 * sin(uTime * 4.0);
    if (uAnyHi > 0.5 && hi.r < 0.5 && hi.g < 0.5) col *= 0.8;
    if (hi.r > 0.5) col = mix(col, vec3(0.98, 0.84, 0.45), 0.3 + 0.18 * pulse);
    if (hi.g > 0.5) col = mix(col, vec3(1.0, 0.97, 0.88), 0.4);
    if (hi.b > 0.5) col = mix(col, vec3(1.0), 0.16);
    if (hi.a > 0.5 && hi.a < 0.9) col = mix(col, vec3(0.55, 0.18, 0.17), 0.35);
    // light: soft terminator, never fully dark
    if (uFlat < 0.5) {
      float d = dot(normalize(vNormalW), normalize(uSun));
      float l = smoothstep(-0.3, 0.45, d);
      float facing = max(dot(normalize(vNormalW), normalize(cameraPosition)), 0.0);
      float rim = pow(1.0 - facing, 3.0) * 0.66;
      float warm = smoothstep(0.2, 1.0, d);
      if (uPixel > 0.5) { float b = bayer(gl_FragCoord.xy); l = floor(l * 3.0 + b) / 3.0; rim = floor(rim * 4.0 + b) / 4.0; warm = step(b, warm); }
      col *= mix(0.74, 1.025, l);
      col = mix(col, vec3(0.58, 0.77, 1.0), rim);
      col += vec3(0.04, 0.03, 0.0) * warm;
    }
    // pixel look: a limited palette; gradients become flat bands
    if (uPixel > 0.5) col = floor(col * 16.0 + 0.5) / 16.0;
    fragColor = vec4(col, 1.0);
  }`;

const atmoVert = /* glsl */ `
  varying vec3 vN; varying vec3 vV;
  void main() { vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const atmoFrag = /* glsl */ `
  varying vec3 vN; varying vec3 vV; uniform vec3 uColor; uniform float uPixel;
  void main() { float f = pow(1.0 - abs(dot(vN, vV)), 3.0); if (uPixel > 0.5) { vec2 q = mod(floor(gl_FragCoord.xy), 2.0); f = floor(f * 4.0 + (q.x * 2.0 + q.y + 0.5) / 4.0) / 4.0; } gl_FragColor = vec4(uColor, f * 0.55); }`;

export class GlobeView {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  globe: THREE.Mesh;
  plane: THREE.Mesh;
  atmo: THREE.Mesh;
  unitGroup = new THREE.Group();
  arrowGroup = new THREE.Group();
  markerGroup = new THREE.Group();
  labels: HTMLCanvasElement;
  flat = false;
  W: number; H: number;
  private stateData = new Uint8Array(S * S * 4);
  private hiData = new Uint8Array(S * S * 4);
  private stateTex: THREE.DataTexture;
  private hiTex: THREE.DataTexture;
  private mat: THREE.ShaderMaterial;
  private raf = 0;
  private visible = true;
  private visibility = new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; });
  private motion = matchMedia('(prefers-reduced-motion: reduce)');
  setLabels(enabled: boolean) {
    this.showLabels = enabled;
    this.labelDirty = true;
  }
  private t0 = performance.now();
  private units: Unit[] = [];
  private colors = new Map<number, string>();
  private arrows: Arrow[] = [];
  private hover: number | null = null;
  private dragFrom: number | null = null;
  private downAt: { x: number; y: number } | null = null;
  private anim: { from: Map<Unit, THREE.Vector3>; t0: number; ms: number } | null = null;
  private fly: { from: THREE.Vector3; to: THREE.Vector3; t0: number } | null = null;
  private ro: ResizeObserver;
  private labelDirty = true;
  private lastCam = new THREE.Vector3();
  showLabels = true;
  /** pixel-art look: render at a fraction of the screen resolution and upscale with hard edges */
  pixel = getTheme() === 'pixel';
  setPixel(on: boolean) {
    if (on === this.pixel) return;
    this.pixel = on;
    this.mat.uniforms.uPixel.value = on ? 1 : 0;
    if (on) this.loadPixelFont();
    this.spriteCache.forEach((m) => { m.alphaTest = on ? 0.5 : 0; m.needsUpdate = true; });
    this.resize();
  }
  // Pixel look: the scene is drawn into a small target, then copied to the canvas so each of its
  // pixels covers exactly `pixelSize` device pixels. No smoothing, no uneven pixels.
  private loadPixelFont() {
    document.fonts?.load('700 9px Monocraft').then(() => document.fonts.load('400 9px Monocraft')).then(() => { this.labelDirty = true; }).catch(() => {});
  }
  private pixelTarget: THREE.WebGLRenderTarget | null = null;
  private pixelSize = PIXEL;
  private blitScene = new THREE.Scene();
  private blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private blitMat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uTex: { value: null }, uPx: { value: PIXEL } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `precision highp float; uniform sampler2D uTex; uniform float uPx; out highp vec4 fragColor;
      void main() { fragColor = texelFetch(uTex, ivec2(floor(gl_FragCoord.xy / uPx)), 0); }`,
    blending: THREE.NoBlending, depthTest: false, depthWrite: false,
  });
  private locate: (x: number, y: number, z: number) => number;

  onHover: (region: number | null, x: number, y: number) => void = () => {};
  onClick: (region: number, e: PointerEvent) => void = () => {};
  /** return true when a drag may start from this region */
  canDragFrom: (region: number) => boolean = () => false;
  onDrag: (from: number, to: number) => void = () => {};

  constructor(public el: HTMLElement, public map: GameMap, public raster: Uint16Array, W: number, H: number, opts: { interactive?: boolean; autoRotate?: boolean } = {}) {
    this.W = W; this.H = H;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    el.appendChild(this.renderer.domElement);
    this.renderer.domElement.className = 'globe-canvas';
    this.labels = document.createElement('canvas');
    this.labels.className = 'globe-labels';
    el.appendChild(this.labels);

    this.camera = new THREE.PerspectiveCamera(32, 1, 0.01, 100);
    this.camera.position.set(0, 1.0, 4.1);

    // textures
    const idData = new Uint8Array(W * H * 4);
    for (let i = 0; i < W * H; i++) { idData[i * 4] = raster[i] & 255; idData[i * 4 + 1] = raster[i] >> 8; idData[i * 4 + 3] = 255; }
    const idTex = new THREE.DataTexture(idData, W, H, THREE.RGBAFormat);
    idTex.magFilter = idTex.minFilter = THREE.NearestFilter; idTex.wrapS = THREE.RepeatWrapping; idTex.needsUpdate = true;
    let painted = baseCache.get(map.version);
    if (!painted) { painted = paintBase(map, raster, W, H); baseCache.set(map.version, painted); }
    const baseTex = new THREE.DataTexture(painted.rgba, W, H, THREE.RGBAFormat);
    // distance from land, in raster pixels, as a filterable half-float texture for smooth sea contours
    const half = new Uint16Array(W * H);
    for (let i = 0; i < W * H; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(painted.dist[i], 200));
    const distTex = new THREE.DataTexture(half, W, H, THREE.RedFormat, THREE.HalfFloatType);
    distTex.magFilter = distTex.minFilter = THREE.LinearFilter; distTex.wrapS = THREE.RepeatWrapping; distTex.needsUpdate = true;
    baseTex.magFilter = THREE.LinearFilter; baseTex.minFilter = THREE.LinearMipmapLinearFilter; baseTex.generateMipmaps = true;
    baseTex.wrapS = THREE.RepeatWrapping; baseTex.anisotropy = 8; baseTex.needsUpdate = true;
    const info = new Uint8Array(S * S * 4);
    map.regions.forEach((r, i) => { info[i * 4] = r.type === 'land' ? 128 : r.type === 'ice' ? 255 : 0; info[i * 4 + 1] = r.holding ? 255 : 0; });
    const mk = (d: Uint8Array) => { const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true; return t; };
    this.stateTex = mk(this.stateData); this.hiTex = mk(this.hiData);
    // Voronoi seeds and the warp-noise permutations, so the shader can rebuild exact borders
    const seedData = new Float32Array(S * S * 4);
    for (let i = 0; i < map.seeds.length / 3; i++) { seedData[i * 4] = map.seeds[i * 3]; seedData[i * 4 + 1] = map.seeds[i * 3 + 1]; seedData[i * 4 + 2] = map.seeds[i * 3 + 2]; }
    const seedTex = new THREE.DataTexture(seedData, S, S, THREE.RGBAFormat, THREE.FloatType);
    seedTex.magFilter = seedTex.minFilter = THREE.NearestFilter; seedTex.needsUpdate = true;
    const permData = new Uint8Array(512 * 3);
    [11, 12, 13].forEach((k, row) => permData.set(noisePerm(map.seed + k), row * 512));
    const permTex = new THREE.DataTexture(permData, 512, 3, THREE.RedFormat);
    permTex.magFilter = permTex.minFilter = THREE.NearestFilter; permTex.needsUpdate = true;
    this.locate = makeLocator(map.seeds, map.seed);
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: vert, fragmentShader: frag,
      uniforms: {
        uId: { value: idTex }, uBase: { value: baseTex }, uState: { value: this.stateTex }, uHi: { value: this.hiTex }, uInfo: { value: mk(info) },
        uSize: { value: new THREE.Vector2(W, H) }, uDist: { value: distTex }, uSeeds: { value: seedTex }, uPerm: { value: permTex }, uSun: { value: new THREE.Vector3(1, 0.3, 0.6) }, uFlat: { value: 0 }, uTime: { value: 0 },
        uDetail: { value: 1 }, uAnyHi: { value: 0 }, uPixel: { value: this.pixel ? 1 : 0 },
      },
    });
    this.globe = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96), this.mat);
    this.plane = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), this.mat);
    this.plane.visible = false;
    this.atmo = new THREE.Mesh(new THREE.SphereGeometry(1.06, 64, 32), new THREE.ShaderMaterial({
      vertexShader: atmoVert, fragmentShader: atmoFrag, uniforms: { uColor: { value: new THREE.Color('#a9c9e2') }, uPixel: this.mat.uniforms.uPixel },
      transparent: true, side: THREE.BackSide, depthWrite: false,
    }));
    this.scene.add(this.globe, this.plane, this.atmo, this.unitGroup, this.arrowGroup, this.markerGroup);
    this.scene.add(new THREE.AmbientLight('#fff4e0', 1.5));
    const sun = new THREE.DirectionalLight('#fff1d6', 1.6); sun.position.set(2, 3, 4); this.scene.add(sun);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.45;
    this.controls.maxDistance = 6;
    this.controls.rotateSpeed = 0.5;
    this.controls.autoRotate = !!opts.autoRotate;
    this.controls.autoRotateSpeed = 0.35;
    if (opts.interactive === false) { this.controls.enableZoom = false; }

    this.buildMarkers();
    this.bindPointer(opts.interactive !== false);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.visibility.observe(el);
    this.resize();
    if (this.pixel) this.loadPixelFont();
    this.loop();
  }

  // ---------- coordinates ----------
  pos(region: number, lift = 0): THREE.Vector3 {
    const r = this.map.regions[region];
    return this.posLL(r.lat, r.lon, lift);
  }
  posLL(lat: number, lon: number, lift = 0): THREE.Vector3 {
    if (this.flat) return new THREE.Vector3((lon / 180) * 2, (lat / 90) * 1, lift * 0.6);
    const v = latLonToVec(lat, lon);
    return new THREE.Vector3(v[0], v[1], v[2]).multiplyScalar(1 + lift);
  }
  normal(p: THREE.Vector3) { return this.flat ? new THREE.Vector3(0, 0, 1) : p.clone().normalize(); }
  screenOf(region: number): { x: number; y: number; visible: boolean } {
    const p = this.pos(region, 0.01);
    const n = this.normal(p);
    const camDir = this.camera.position.clone().sub(p).normalize();
    const visible = this.flat || n.dot(camDir) > 0.1;
    const s = p.clone().project(this.camera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: ((s.x + 1) / 2) * rect.width, y: ((1 - s.y) / 2) * rect.height, visible };
  }

  // ---------- world state ----------
  /** The player's own nation, drawn with a bold frontier, marked tokens and a name pill. */
  mine = -1;
  setMine(id: number) { this.mine = id; if (this.lastWorld) this.setWorld(...this.lastWorld); }
  private lastWorld: [number[], NationColor[], Unit[]] | null = null;
  private owner: number[] = [];
  private nations: NationColor[] = [];
  setWorld(owner: number[], nations: NationColor[], units: Unit[]) {
    this.lastWorld = [owner, nations, units];
    this.owner = owner; this.nations = nations; this._nationCentres = null; this.labelDirty = true;
    this.colors = new Map(nations.map((n) => [n.id, n.color]));
    this.stateData.fill(0);
    owner.forEach((o, i) => {
      if (o <= 0) return;
      const c = new THREE.Color(this.colors.get(o) || '#888888');
      this.stateData[i * 4] = c.r * 255; this.stateData[i * 4 + 1] = c.g * 255; this.stateData[i * 4 + 2] = c.b * 255; this.stateData[i * 4 + 3] = o === this.mine ? 200 : 255;
    });
    this.stateTex.needsUpdate = true;
    this.units = units;
    this.anim = null;
    this.buildUnits();
  }
  setHighlights(targets: number[], selected: number | null, danger: number[] = []) {
    this.hiData.fill(0);
    for (const t of targets) this.hiData[t * 4] = 255;
    for (const d of danger) this.hiData[d * 4 + 3] = 160;
    if (selected !== null) this.hiData[selected * 4 + 1] = 255;
    if (this.hover !== null) {
      const o = this.owner[this.hover];
      if (o > 0) this.owner.forEach((x, i) => { if (x === o) this.hiData[i * 4 + 2] = 255; });
      else this.hiData[this.hover * 4 + 2] = 255;
    }
    this.hiTex.needsUpdate = true;
    this.mat.uniforms.uAnyHi.value = targets.length ? 1 : 0;
    this.lastHi = { targets, selected, danger };
  }
  private lastHi = { targets: [] as number[], selected: null as number | null, danger: [] as number[] };
  setArrows(arrows: Arrow[]) { this.arrows = arrows; this.buildArrows(); }
  setFlat(flat: boolean) {
    if (flat === this.flat) return;
    this.flat = flat; this._nationCentres = null;
    this.globe.visible = this.atmo.visible = !flat;
    this.plane.visible = flat;
    this.mat.uniforms.uFlat.value = flat ? 1 : 0;
    this.controls.autoRotate = false;
    if (flat) {
      this.controls.enableRotate = false; this.controls.enablePan = true; this.controls.screenSpacePanning = true;
      this.controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      this.controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN };
      this.controls.minDistance = 0.4; this.controls.maxDistance = 6;
      this.controls.target.set(0, 0, 0); this.camera.position.set(0, 0, 3.4);
    } else {
      this.controls.enableRotate = true; this.controls.enablePan = false;
      this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
      this.controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
      this.controls.minDistance = 1.45; this.controls.maxDistance = 6;
      this.controls.target.set(0, 0, 0); this.camera.position.set(0, 0.9, 3.4);
    }
    this.controls.update();
    this.buildMarkers(); this.buildUnits(); this.buildArrows();
  }
  flyTo(region: number, dist?: number) {
    const r = this.map.regions[region];
    if (this.flat) {
      const p = this.posLL(r.lat, r.lon);
      const z = dist ?? Math.min(this.camera.position.z, 1.6);
      this.fly = { from: this.controls.target.clone(), to: p, t0: performance.now() };
      this.flyZ = z;
      return;
    }
    const d = dist ?? Math.min(this.camera.position.length(), 2.3);
    const to = this.posLL(r.lat, r.lon).normalize().multiplyScalar(d);
    this.fly = { from: this.camera.position.clone(), to, t0: performance.now() };
  }
  private flyZ = 1.6;
  setAutoRotate(v: boolean) { this.controls.autoRotate = v; }

  /** Animate units from `before` positions to the current set (replay). */
  animateFrom(before: Unit[], ms = 1600) {
    const from = new Map<Unit, THREE.Vector3>();
    const pool = before.slice();
    for (const u of this.units) {
      let i = pool.findIndex((b) => b.nation === u.nation && b.type === u.type && b.region === u.region);
      if (i < 0) i = pool.findIndex((b) => b.nation === u.nation && b.type === u.type && this.map.regions[b.region].adj.includes(u.region));
      if (i >= 0) { from.set(u, this.pos(pool[i].region, 0.004)); pool.splice(i, 1); }
    }
    this.anim = { from, t0: performance.now(), ms };
  }

  // ---------- meshes ----------
  private geo = {
    legion: (() => { const g = new THREE.CylinderGeometry(0.011, 0.013, 0.007, 20); g.translate(0, 0.0035, 0); return g; })(),
    legionTop: (() => { const g = new THREE.CylinderGeometry(0.005, 0.006, 0.008, 16); g.translate(0, 0.011, 0); return g; })(),
    hull: (() => { const s = new THREE.Shape(); s.moveTo(-0.016, 0); s.lineTo(0.016, 0); s.lineTo(0.011, -0.006); s.lineTo(-0.011, -0.006); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.008, bevelEnabled: false }); g.translate(0, 0.006, -0.004); return g; })(),
    sail: (() => { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(0.009, 0); s.lineTo(0, 0.016); s.closePath();
      const g = new THREE.ShapeGeometry(s); g.translate(-0.003, 0.007, 0); return g; })(),
    tower: (() => { const g = new THREE.CylinderGeometry(0.006, 0.008, 0.012, 6); g.translate(0, 0.006, 0); return g; })(),
    ring: new THREE.RingGeometry(0.0075, 0.0105, 24),
  };
  private mats = new Map<string, THREE.Material>();
  private matFor(color: string, kind: 'solid' | 'flat' = 'solid') {
    const k = color + kind;
    if (!this.mats.has(k)) this.mats.set(k, kind === 'solid' ? new THREE.MeshLambertMaterial({ color }) : new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.95 }));
    return this.mats.get(k)!;
  }
  private orient(obj: THREE.Object3D, p: THREE.Vector3) {
    obj.position.copy(p);
    const n = this.normal(p);
    obj.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
    if (this.flat) obj.rotateY(0);
  }
  private buildMarkers() {
    this.markerGroup.clear();
    for (const r of this.map.regions) {
      if (!r.holding) continue;
      const m = new THREE.Mesh(this.geo.ring, this.matFor('#16202b', 'flat'));
      const p = this.pos(r.id, 0.0015);
      m.position.copy(p);
      m.lookAt(p.clone().add(this.normal(p)));
      this.markerGroup.add(m);
    }
  }
  private spriteCache = new Map<string, THREE.SpriteMaterial>();
  private tokenMat(kind: 'legion' | 'fleet' | 'garrison', color: string, mine = false) {
    const k = kind + color + (mine ? '!' : '');
    const hit = this.spriteCache.get(k);
    if (hit) return hit;
    const c = document.createElement('canvas');
    c.width = c.height = 192;
    const x = c.getContext('2d')!;
    x.scale(2, 2);
    x.lineJoin = 'round'; x.lineCap = 'round';
    const ink = '#16202b', paper = '#ffffff';
    if (mine) {
      x.strokeStyle = '#c2933a'; x.lineWidth = 4;
      x.beginPath(); x.arc(48, 47, 44, 0, Math.PI * 2); x.stroke();
    }
    if (kind === 'legion') {
      x.beginPath();
      x.moveTo(48, 8); x.lineTo(78, 18); x.lineTo(78, 44); x.bezierCurveTo(78, 64, 64, 76, 48, 84); x.bezierCurveTo(32, 76, 18, 64, 18, 44); x.lineTo(18, 18); x.closePath();
      x.fillStyle = color; x.fill(); x.lineWidth = 5; x.strokeStyle = ink; x.stroke();
      x.strokeStyle = paper; x.lineWidth = 6;
      x.beginPath(); x.moveTo(48, 22); x.lineTo(48, 66); x.moveTo(32, 38); x.lineTo(64, 38); x.stroke();
    } else if (kind === 'fleet') {
      x.beginPath(); x.arc(48, 46, 34, 0, Math.PI * 2); x.fillStyle = color; x.fill(); x.lineWidth = 5; x.strokeStyle = ink; x.stroke();
      x.fillStyle = paper; x.strokeStyle = ink; x.lineWidth = 2.5;
      x.beginPath(); x.moveTo(26, 52); x.lineTo(70, 52); x.lineTo(62, 64); x.lineTo(34, 64); x.closePath(); x.fill(); x.stroke();
      x.beginPath(); x.moveTo(48, 50); x.lineTo(48, 22); x.lineTo(64, 46); x.closePath(); x.fill(); x.stroke();
      x.beginPath(); x.moveTo(45, 26); x.lineTo(32, 46); x.lineTo(45, 46); x.closePath(); x.fill(); x.stroke();
    } else {
      x.fillStyle = color; x.strokeStyle = ink; x.lineWidth = 4;
      x.beginPath(); x.moveTo(28, 82); x.lineTo(30, 30); x.lineTo(26, 30); x.lineTo(26, 16); x.lineTo(36, 16); x.lineTo(36, 22); x.lineTo(44, 22); x.lineTo(44, 16); x.lineTo(52, 16); x.lineTo(52, 22); x.lineTo(60, 22); x.lineTo(60, 16); x.lineTo(70, 16); x.lineTo(70, 30); x.lineTo(66, 30); x.lineTo(68, 82); x.closePath();
      x.fill(); x.stroke();
      x.fillStyle = ink; x.fillRect(43, 60, 10, 22);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 4;
    const m = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, alphaTest: this.pixel ? 0.5 : 0 });
    this.spriteCache.set(k, m);
    return m;
  }
  private buildUnits() {
    this.unitGroup.clear();
    for (const u of this.units) {
      const kind = u.nation === 0 ? 'garrison' : u.type;
      const col = u.nation === 0 ? '#c9ced3' : this.colors.get(u.nation) || '#777';
      const sp = new THREE.Sprite(this.tokenMat(kind, col, u.nation === this.mine && this.mine > 0));
      sp.center.set(0.5, 0.1);
      sp.userData.unit = u;
      sp.renderOrder = 2;
      sp.position.copy(this.pos(u.region, 0.002));
      this.unitGroup.add(sp);
    }
  }
  private buildArrows() {
    this.arrowGroup.clear();
    for (const a of this.arrows) {
      if (a.kind === 'hold') {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.02, 0.024, 32), this.matFor(a.color, 'flat'));
        const p = this.pos(a.from, 0.003); m.position.copy(p); m.lookAt(p.clone().add(this.normal(p)));
        this.arrowGroup.add(m);
        continue;
      }
      const start = a.kind === 'move' || a.kind === 'convoy' ? a.from : a.from;
      let endP: THREE.Vector3;
      if (a.kind === 'support' && a.via !== undefined && a.via !== a.to) {
        // support aims at the midpoint of the supported move
        endP = this.arcPoint(this.pos(a.via), this.pos(a.to), 0.5, 0.012);
      } else endP = this.pos(a.to, 0.004);
      const sP = this.pos(start, 0.004);
      if (this.flat && Math.abs(this.map.regions[start].lon - (a.via !== undefined ? this.map.regions[a.to].lon : this.map.regions[a.to].lon)) > 180) continue;
      const pts: THREE.Vector3[] = [];
      const N = 24;
      for (let i = 0; i <= N; i++) pts.push(this.arcPoint(sP, endP, i / N, a.kind === 'move' ? 0.025 : 0.018));
      const curve = new THREE.CatmullRomCurve3(pts);
      const radius = a.kind === 'move' ? 0.0028 : 0.0016;
      const col = a.failed ? '#7a2e2a' : a.color;
      const mat = this.matFor(col, 'flat') as THREE.MeshBasicMaterial;
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, radius, 6, false), mat);
      if (a.faint) { tube.material = mat.clone(); (tube.material as THREE.MeshBasicMaterial).opacity = 0.45; }
      this.arrowGroup.add(tube);
      if (a.kind === 'move' || a.kind === 'convoy') {
        const end = pts[pts.length - 1], prev = pts[pts.length - 3];
        const cone = new THREE.Mesh(new THREE.ConeGeometry(radius * 3.2, radius * 8, 12), mat);
        cone.position.copy(end);
        cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(prev).normalize());
        this.arrowGroup.add(cone);
      } else {
        const dot = new THREE.Mesh(new THREE.SphereGeometry(radius * 2.4, 10, 8), mat);
        dot.position.copy(pts[pts.length - 1]);
        this.arrowGroup.add(dot);
      }
    }
  }
  private arcPoint(a: THREE.Vector3, b: THREE.Vector3, t: number, h: number) {
    if (this.flat) {
      const p = a.clone().lerp(b, t);
      p.z += Math.sin(Math.PI * t) * h * 3;
      return p;
    }
    const p = a.clone().normalize().lerp(b.clone().normalize(), t).normalize();
    return p.multiplyScalar(1 + 0.004 + Math.sin(Math.PI * t) * h * Math.max(1, a.distanceTo(b) * 4));
  }

  // ---------- picking ----------
  private ray = new THREE.Raycaster();
  pick(clientX: number, clientY: number): number | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.ray.setFromCamera(v, this.camera);
    const hit = this.ray.intersectObject(this.flat ? this.plane : this.globe)[0];
    if (!hit || !hit.uv) return null;
    // same lookup as the shader, so the region under the cursor is the one drawn there
    const lat = (hit.uv.y - 0.5) * 180, lon = hit.uv.x * 360 - 180;
    const q = latLonToVec(lat, lon);
    const id = this.locate(q[0], q[1], q[2]);
    return this.map.regions[id]?.type === 'ice' ? null : id;
  }
  private bindPointer(interactive: boolean) {
    const c = this.renderer.domElement;
    if (!interactive) return;
    c.addEventListener('pointermove', (e) => {
      const r = this.pick(e.clientX, e.clientY);
      if (r !== this.hover) {
        this.hover = r;
        this.setHighlights(this.lastHi.targets, this.lastHi.selected, this.lastHi.danger);
      }
      const rect = c.getBoundingClientRect();
      this.onHover(r, e.clientX - rect.left, e.clientY - rect.top);
      c.style.cursor = this.dragFrom !== null ? 'grabbing' : r !== null && this.canDragFrom(r) ? 'grab' : r !== null ? 'pointer' : 'default';
    });
    c.addEventListener('pointerleave', () => { this.hover = null; this.onHover(null, 0, 0); });
    c.addEventListener('pointerdown', (e) => {
      this.downAt = { x: e.clientX, y: e.clientY };
      this.controls.autoRotate = false;
      const r = this.pick(e.clientX, e.clientY);
      if (r !== null && e.button === 0 && this.canDragFrom(r)) { this.dragFrom = r; this.controls.enabled = false; }
    });
    window.addEventListener('pointerup', (e) => {
      const from = this.dragFrom;
      this.dragFrom = null;
      this.controls.enabled = true;
      if (!this.downAt) return;
      const moved = Math.hypot(e.clientX - this.downAt.x, e.clientY - this.downAt.y);
      this.downAt = null;
      if (e.target !== c) return;
      const r = this.pick(e.clientX, e.clientY);
      if (from !== null && moved > 8 && r !== null && r !== from) { this.onDrag(from, r); return; }
      if (moved < 6 && r !== null) this.onClick(r, e);
    });
  }

  // ---------- frame ----------
  private resize() {
    const w = this.el.clientWidth, h = this.el.clientHeight;
    if (!w || !h) return;
    const ratio = Math.min(2, window.devicePixelRatio);
    this.renderer.setPixelRatio(ratio);
    this.labels.classList.toggle('pixel', this.pixel);
    this.renderer.setSize(w, h, false);
    if (this.pixel) {
      // one map pixel = PIXEL CSS pixels, rounded to whole device pixels
      this.pixelSize = Math.max(2, Math.round(PIXEL * ratio));
      const tw = Math.ceil(this.renderer.domElement.width / this.pixelSize), th = Math.ceil(this.renderer.domElement.height / this.pixelSize);
      if (!this.pixelTarget) {
        this.pixelTarget = new THREE.WebGLRenderTarget(tw, th, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: true });
        this.blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.blitMat));
      } else this.pixelTarget.setSize(tw, th);
      this.blitMat.uniforms.uTex.value = this.pixelTarget.texture;
      this.blitMat.uniforms.uPx.value = this.pixelSize;
    } else if (this.pixelTarget) { this.pixelTarget.dispose(); this.pixelTarget = null; }
    this.renderer.domElement.style.width = w + 'px';
    this.renderer.domElement.style.height = h + 'px';
    if (this.pixel) {
      // label pixels are whole device pixels too, about 1.5 CSS pixels each, so the 9-pixel
      // pixel font lands exactly on the grid
      const u = Math.max(1, Math.round(1.5 * ratio));
      this.labels.width = Math.ceil((w * ratio) / u); this.labels.height = Math.ceil((h * ratio) / u);
      this.labels.style.width = (this.labels.width * u) / ratio + 'px'; this.labels.style.height = (this.labels.height * u) / ratio + 'px';
    } else {
      this.labels.width = w * ratio; this.labels.height = h * ratio;
      this.labels.style.width = w + 'px'; this.labels.style.height = h + 'px';
    }
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.labelDirty = true;
  }
  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    if (!this.visible) return;
    const t = this.motion.matches ? 0 : (performance.now() - this.t0) / 1000;
    this.mat.uniforms.uTime.value = t;
    // slow sun drift for the day-night terminator
    const a = t * 0.02 + 0.8;
    this.mat.uniforms.uSun.value.set(Math.cos(a) * 1.2, 0.35, Math.sin(a) * 1.2);
    if (this.fly) {
      const k = this.motion.matches ? 1 : Math.min(1, (performance.now() - this.fly.t0) / 900);
      const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      if (this.flat) {
        const p = this.fly.from.clone().lerp(this.fly.to, e);
        this.controls.target.copy(p);
        this.camera.position.set(p.x, p.y, this.camera.position.z + (this.flyZ - this.camera.position.z) * e);
      } else {
        const len = this.fly.from.length() + (this.fly.to.length() - this.fly.from.length()) * e;
        this.camera.position.copy(this.fly.from.clone().normalize().lerp(this.fly.to.clone().normalize(), e).normalize().multiplyScalar(len));
      }
      if (k >= 1) this.fly = null;
    }
    if (this.anim) {
      const k = Math.min(1, (performance.now() - this.anim.t0) / this.anim.ms);
      const e = 1 - Math.pow(1 - k, 3);
      for (const g of this.unitGroup.children) {
        const u = g.userData.unit as Unit;
        const from = this.anim.from.get(u);
        const to = this.pos(u.region, 0.002);
        if (from) g.position.copy(this.arcPoint(from, to, e, from.distanceTo(to) > 0.001 ? 0.02 : 0));
        g.visible = k > 0.85 || !!from;
      }
      if (k >= 1) this.anim = null;
    }
    this.controls.update();
    const dist = this.flat ? this.camera.position.z : this.camera.position.length();
    this.mat.uniforms.uDetail.value = dist < 2.2 ? 1 : 0;
    // keep tokens readable at any zoom
    const s = this.flat ? Math.max(0.45, Math.min(1.3, dist / 2.2)) : Math.max(0.55, Math.min(1.2, (dist - 1) * 0.6));
    const tok = (this.flat ? 0.05 : 0.042) * s;
    this.unitGroup.children.forEach((c) => { const un = (c.userData.unit as Unit).nation; const k = un === 0 ? 0.72 : un === this.mine ? 1.12 : 1; c.scale.set(tok * k, tok * k, 1); });
    this.markerGroup.children.forEach((c) => c.scale.setScalar(s));
    this.controls.rotateSpeed = this.flat ? 0.5 : Math.max(0.08, Math.min(0.6, (dist - 1) * 0.35));
    if (this.pixel && this.pixelTarget) {
      this.renderer.setRenderTarget(this.pixelTarget);
      this.renderer.render(this.scene, this.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.blitScene, this.blitCam);
    } else this.renderer.render(this.scene, this.camera);
    if (!this.camera.position.equals(this.lastCam) || this.labelDirty) {
      this.lastCam.copy(this.camera.position);
      this.labelDirty = false;
      this.drawLabels(dist);
    }
  };
  private drawLabels(dist: number) {
    this.drawLabelText(dist);
    if (!this.pixel || !this.showLabels) return;
    // pixel look: no anti-aliased edges, every label pixel is either fully on or off
    const ctx = this.labels.getContext('2d', { willReadFrequently: true })!;
    const img = ctx.getImageData(0, 0, this.labels.width, this.labels.height);
    const d = img.data;
    for (let i = 3; i < d.length; i += 4) if (d[i]) d[i] = d[i] > 110 ? 255 : 0;
    ctx.putImageData(img, 0, 0);
  }
  private drawLabelText(dist: number) {
    const ctx = this.labels.getContext('2d', { willReadFrequently: true })!;
    const dpr = this.labels.width / Math.max(1, this.labels.clientWidth);
    ctx.resetTransform();
    ctx.clearRect(0, 0, this.labels.width, this.labels.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (!this.showLabels) return;
    const level = this.flat ? (dist > 2.6 ? 0 : dist > 1.3 ? 1 : 2) : dist > 2.9 ? 0 : dist > 1.9 ? 1 : 2;
    const boxes: number[][] = [];
    const fits = (x: number, y: number, w: number, h: number) => {
      for (const b of boxes) if (x < b[0] + b[2] && x + w > b[0] && y < b[1] + b[3] && y + h > b[1]) return false;
      boxes.push([x, y, w, h]); return true;
    };
    ctx.textAlign = 'center'; ctx.textBaseline = this.pixel ? 'alphabetic' : 'middle';
    const drop = this.pixel ? 4 / dpr : 0; // alphabetic baseline sits 4 label pixels below the centre
    ctx.lineJoin = 'round'; ctx.miterLimit = 2;
    // White halo under dark type keeps every name readable on land, sea and nation colours alike.
    const SANS = this.pixel ? 'Monocraft, monospace' : '"Manrope Variable", "Segoe UI", system-ui, sans-serif';
    // pixel font: one size, on the label grid (9 label pixels = 13.5 CSS pixels), at whole-pixel positions
    const px = (font: string) => (this.pixel ? font.replace(/\b\d+(\.\d+)?px/, `${9 / dpr}px`).replace(/^[0-9]+/, (wt) => (+wt >= 650 ? '700' : '400')) : font);
    const snap = (v: number) => (this.pixel ? Math.round(v * dpr) / dpr : v);
    ctx.lineJoin = this.pixel ? 'miter' : 'round';
    const SERIF = SANS;
    const draw = (text: string, x: number, y: number, font: string, color: string, spacing: number, halo = 'rgba(255,255,255,0.92)') => {
      ctx.font = px(font);
      (ctx as any).letterSpacing = this.pixel ? '0px' : spacing + 'px';
      x = snap(x); y = snap(y) + drop;
      const m = ctx.measureText(text);
      const w = m.width + 10, h = 16;
      if (!fits(x - w / 2, y - h / 2, w, h)) return;
      ctx.lineWidth = halo.startsWith('rgba(255') ? 3 : 2; ctx.strokeStyle = halo;
      ctx.strokeText(text, x, y);
      ctx.fillStyle = color; ctx.fillText(text, x, y);
    };
    // nation names over their lands; the player's own in a dark pill so it is found at a glance
    if (level < 2) {
      for (const [id, p, size] of this.nationCentres()) {
        const s = this.project(p);
        if (!s) continue;
        const nat = this.nations.find((n) => n.id === id);
        if (!nat?.name) continue;
        if (id === this.mine) {
          ctx.font = px(`700 13px ${SANS}`); (ctx as any).letterSpacing = this.pixel ? '0px' : '0.2px';
          s.x = snap(s.x); s.y = snap(s.y);
          const w = ctx.measureText(nat.name).width + 22, h = 24;
          if (!fits(s.x - w / 2, s.y - 30 - h / 2, w, h)) continue;
          s.y -= 30; // sit above the capital's token, not on it
          ctx.fillStyle = '#16202b'; ctx.beginPath(); (ctx as any).roundRect(s.x - w / 2, s.y - h / 2, w, h, this.pixel ? 0 : 12); ctx.fill();
          ctx.beginPath(); ctx.moveTo(s.x - 5, s.y + h / 2 - 0.5); ctx.lineTo(s.x + 5, s.y + h / 2 - 0.5); ctx.lineTo(s.x, s.y + h / 2 + 5); ctx.fill();
          ctx.fillStyle = nat.color; ctx.beginPath(); ctx.arc(s.x - w / 2 + 11, s.y, 4, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fff'; ctx.fillText(nat.name, snap(s.x + 5), this.pixel ? s.y + drop : s.y + 0.5);
        } else if (level === 1 || size >= 3) {
          draw(nat.name, s.x, s.y, `700 ${size >= 5 ? 13 : 12}px ${SANS}`, shade(nat.color, 0.55), 0.3);
        }
      }
    }
    // continent and ocean names at a distance
    if (level === 0) {
      for (const [name, p] of this.continentCentres()) {
        const s = this.project(p);
        if (s) draw(name, s.x, s.y, `800 12px ${SANS}`, '#16202b', 1.5);
      }
      return;
    }
    // holdings first so they win the collision test, then the rest
    const regions = this.map.regions
      .filter((r) => r.type !== 'ice' && (level === 2 || r.holding || (r.type === 'sea' && r.terrain === 'deep' && r.id % 11 === 0)))
      .sort((a, b) => Number(b.holding) - Number(a.holding));
    for (const r of regions) {
      const s = this.project(this.posLL(r.lat, r.lon, 0.003));
      if (!s) continue;
      if (r.type === 'land') draw(r.name, s.x, s.y + 15, `${r.holding ? 700 : 600} ${r.holding ? 12.5 : 11.5}px ${SANS}`, r.holding ? '#16202b' : '#2d3946', 0.2);
      else draw(r.name, s.x, s.y, `600 11px ${SERIF}`, 'rgba(240,246,250,0.9)', 0.3, 'rgba(28,56,80,0.3)');
    }
  }
  private project(p: THREE.Vector3): { x: number; y: number } | null {
    if (!this.flat) {
      const camDir = this.camera.position.clone().sub(p).normalize();
      if (p.clone().normalize().dot(camDir) < 0.25) return null;
    }
    const s = p.clone().project(this.camera);
    if (s.x < -1.05 || s.x > 1.05 || s.y < -1.05 || s.y > 1.05) return null;
    return { x: ((s.x + 1) / 2) * this.labels.clientWidth, y: ((1 - s.y) / 2) * this.labels.clientHeight };
  }
  private _nationCentres: [number, THREE.Vector3, number][] | null = null;
  private nationCentres() {
    if (this._nationCentres) return this._nationCentres;
    const acc = new Map<number, { v: THREE.Vector3; n: number }>();
    this.owner.forEach((o, i) => {
      const r = this.map.regions[i];
      if (o <= 0 || r.type !== 'land') return;
      const a = acc.get(o) ?? { v: new THREE.Vector3(), n: 0 };
      a.v.add(new THREE.Vector3(...latLonToVec(r.lat, r.lon))); a.n++; acc.set(o, a);
    });
    const list = [...acc.entries()].map(([id, a]) => {
      const v = a.v.normalize();
      const lat = (Math.asin(v.y) * 180) / Math.PI, lon = (Math.atan2(-v.z, v.x) * 180) / Math.PI;
      return [id, this.posLL(lat, lon, 0.01), a.n] as [number, THREE.Vector3, number];
    });
    // own nation first so it always wins the label collision test
    list.sort((a, b) => (b[0] === this.mine ? 1 : 0) - (a[0] === this.mine ? 1 : 0) || b[2] - a[2]);
    this._nationCentres = list;
    return list;
  }
  private _centres: [string, THREE.Vector3][] | null = null;
  private centresFlat = false;
  private continentCentres() {
    if (this._centres && this.centresFlat === this.flat) return this._centres;
    const acc = new Map<string, { v: THREE.Vector3; n: number; lat: number; lon: number }>();
    for (const r of this.map.regions) {
      if (r.type !== 'land' || r.continent === 'Outer Islands') continue;
      const v = new THREE.Vector3(...latLonToVec(r.lat, r.lon));
      const a = acc.get(r.continent) ?? { v: new THREE.Vector3(), n: 0, lat: 0, lon: 0 };
      a.v.add(v); a.n++; acc.set(r.continent, a);
    }
    this._centres = [...acc.entries()].map(([k, a]) => {
      const v = a.v.normalize();
      const lat = (Math.asin(v.y) * 180) / Math.PI, lon = (Math.atan2(-v.z, v.x) * 180) / Math.PI;
      return [k, this.posLL(lat, lon, 0.01)] as [string, THREE.Vector3];
    });
    this.centresFlat = this.flat;
    return this._centres;
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    this.visibility.disconnect();
    this.controls.dispose();
    this.renderer.dispose();
    this.el.innerHTML = '';
  }
}

/** Darken a hex colour toward ink so nation names stay readable on their own wash. */
function shade(hex: string, k: number) {
  const c = new THREE.Color(hex);
  return `rgb(${Math.round(c.r * 255 * k)},${Math.round(c.g * 255 * k)},${Math.round(c.b * 255 * k)})`;
}

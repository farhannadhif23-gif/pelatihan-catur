/** Self-hosted WebGL2 chess stage. Start with procedural pieces, then swap in the Blender geometry. */

import { landingCanvasDpr, landingLoopTailMs } from "./landing-perf";

export type FocusKey = "pra-pemula" | "basic" | "intermediate" | "portal";
export type LightingKey = "sunset" | "morning" | "night";

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface MaterialDef {
  color: [number, number, number];
  roughness: number;
  specStrength: number;
  rimStrength: number;
  emissive?: [number, number, number];
  alpha?: number;
}

interface MeshBuffers {
  vao: WebGLVertexArrayObject | null;
  posBuf: WebGLBuffer;
  normBuf: WebGLBuffer;
  idxBuf: WebGLBuffer;
  indexCount: number;
}

interface DrawPart {
  mesh: MeshBuffers;
  mat: MaterialDef;
  localOffset?: [number, number, number];
  localRotY?: number;
  localScale?: [number, number, number];
}

interface ScenePiece {
  name: string;
  parts: DrawPart[];
  pos: Vec3;
  home: Vec3;
  rotY: number;
  scale: number;
}

interface TacticalAnim {
  piece: ScenePiece;
  from: Vec3;
  to: Vec3;
  arc: number;
  start: number;
  duration: number;
}

/* --- Minimal Column-Major Mat4 & Vec3 Math --- */
type Mat4 = Float32Array;

function mat4Identity(): Mat4 {
  const m = new Float32Array(16);
  m[0] = 1;
  m[5] = 1;
  m[10] = 1;
  m[15] = 1;
  return m;
}

function mat4Multiply(a: Mat4, b: Mat4): Mat4 {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4];
    const b1 = b[c * 4 + 1];
    const b2 = b[c * 4 + 2];
    const b3 = b[c * 4 + 3];
    out[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function mat4Translate(x: number, y: number, z: number): Mat4 {
  const m = mat4Identity();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}

function mat4Scale(x: number, y: number, z: number): Mat4 {
  const m = mat4Identity();
  m[0] = x;
  m[5] = y;
  m[10] = z;
  return m;
}

function mat4RotateY(rad: number): Mat4 {
  const m = mat4Identity();
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}

function mat4Perspective(fovRad: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1.0 / Math.tan(fovRad / 2);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

function mat4LookAt(eye: Vec3, target: Vec3, up: Vec3): Mat4 {
  let zx = eye.x - target.x;
  let zy = eye.y - target.y;
  let zz = eye.z - target.z;
  const zLen = Math.hypot(zx, zy, zz) || 1;
  zx /= zLen;
  zy /= zLen;
  zz /= zLen;

  let xx = up.y * zz - up.z * zy;
  let xy = up.z * zx - up.x * zz;
  let xz = up.x * zy - up.y * zx;
  const xLen = Math.hypot(xx, xy, xz) || 1;
  xx /= xLen;
  xy /= xLen;
  xz /= xLen;

  const yx = zy * xz - zz * xy;
  const yy = zz * xx - zx * xz;
  const yz = zx * xy - zy * xx;

  const out = new Float32Array(16);
  out[0] = xx;
  out[1] = yx;
  out[2] = zx;
  out[3] = 0;
  out[4] = xy;
  out[5] = yy;
  out[6] = zy;
  out[7] = 0;
  out[8] = xz;
  out[9] = yz;
  out[10] = zz;
  out[11] = 0;
  out[12] = -(xx * eye.x + xy * eye.y + xz * eye.z);
  out[13] = -(yx * eye.x + yy * eye.y + yz * eye.z);
  out[14] = -(zx * eye.x + zy * eye.y + zz * eye.z);
  out[15] = 1;
  return out;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/* --- Procedural Geometry Builders --- */
interface RawGeometry {
  positions: Float32Array;
  normals: Float32Array;
  indices: Uint16Array;
}

function buildLatheGeometry(profile: [number, number][], segments: number): RawGeometry {
  const rings = profile.length;
  const cols = segments + 1;
  const positions = new Float32Array(rings * cols * 3);
  const normals = new Float32Array(rings * cols * 3);

  // Smooth profile 2D normals
  const pNorm: [number, number][] = [];
  for (let i = 0; i < rings; i++) {
    const prev = profile[Math.max(0, i - 1)];
    const next = profile[Math.min(rings - 1, i + 1)];
    const dr = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dr, dy) || 1;
    // Outward normal for bottom-to-top profile: (dy, -dr)
    pNorm.push([dy / len, -dr / len]);
  }

  let ptr = 0;
  for (let i = 0; i < rings; i++) {
    const [r, y] = profile[i];
    const [nr, ny] = pNorm[i];
    for (let j = 0; j <= segments; j++) {
      const phi = (j / segments) * Math.PI * 2;
      const c = Math.cos(phi);
      const s = Math.sin(phi);
      positions[ptr] = r * c;
      positions[ptr + 1] = y;
      positions[ptr + 2] = r * s;
      normals[ptr] = nr * c;
      normals[ptr + 1] = ny;
      normals[ptr + 2] = nr * s;
      ptr += 3;
    }
  }

  const indices: number[] = [];
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < segments; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  return { positions, normals, indices: new Uint16Array(indices) };
}

function buildSphereGeometry(radius: number, segW: number, segH: number, yOffset: number): RawGeometry {
  const profile: [number, number][] = [];
  for (let i = 0; i <= segH; i++) {
    const theta = (i / segH) * Math.PI - Math.PI / 2;
    const r = Math.max(0.0001, Math.cos(theta) * radius);
    const y = Math.sin(theta) * radius + yOffset;
    profile.push([r, y]);
  }
  return buildLatheGeometry(profile, segW);
}

function buildBoxGeometry(w: number, h: number, d: number): RawGeometry {
  const hw = w / 2;
  const hh = h / 2;
  const hd = d / 2;

  const faces: { n: [number, number, number]; v: [number, number, number][] }[] = [
    { n: [0, 0, 1], v: [[-hw, -hh, hd], [hw, -hh, hd], [hw, hh, hd], [-hw, hh, hd]] },
    { n: [0, 0, -1], v: [[hw, -hh, -hd], [-hw, -hh, -hd], [-hw, hh, -hd], [hw, hh, -hd]] },
    { n: [0, 1, 0], v: [[-hw, hh, hd], [hw, hh, hd], [hw, hh, -hd], [-hw, hh, -hd]] },
    { n: [0, -1, 0], v: [[-hw, -hh, -hd], [hw, -hh, -hd], [hw, -hh, hd], [-hw, -hh, hd]] },
    { n: [1, 0, 0], v: [[hw, -hh, hd], [hw, -hh, -hd], [hw, hh, -hd], [hw, hh, hd]] },
    { n: [-1, 0, 0], v: [[-hw, -hh, -hd], [-hw, -hh, hd], [-hw, hh, hd], [-hw, hh, -hd]] },
  ];

  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  faces.forEach((f, fi) => {
    const base = fi * 4;
    for (const v of f.v) {
      positions.push(v[0], v[1], v[2]);
      normals.push(f.n[0], f.n[1], f.n[2]);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

/**
 * Sculpted stylized Staunton Knight head & neck via smooth cross-section lofting.
 * Reads cleanly as an elegant chess horse from any camera angle!
 */
function buildKnightSculptGeometry(): RawGeometry {
  // Slices along vertical spine: [cx, cy, rx (front-back), rz (width), tiltRad]
  const slices: [number, number, number, number, number][] = [
    [0.0, 0.44, 0.24, 0.22, 0.0],
    [-0.03, 0.62, 0.23, 0.2, -0.08],
    [-0.08, 0.84, 0.22, 0.18, -0.16],
    [-0.1, 1.08, 0.23, 0.17, -0.14],
    [-0.04, 1.32, 0.26, 0.17, 0.08],
    [0.06, 1.5, 0.26, 0.15, 0.35],
    [0.18, 1.46, 0.22, 0.13, 0.72],
    [0.32, 1.3, 0.16, 0.11, 1.02],
    [0.43, 1.15, 0.11, 0.09, 1.12],
    [0.47, 1.07, 0.03, 0.03, 1.15],
  ];

  const radial = 18;
  const cols = radial + 1;
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i < slices.length; i++) {
    const [cx, cy, rx, rz, tilt] = slices[i];
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    for (let j = 0; j <= radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      // Slight dorsal mane ridge on the back (-x)
      const ridge = ca < -0.65 ? 1.18 : 1.0;
      const lx = ca * rx * ridge;
      const lz = sa * rz;
      const wx = cx + lx * ct;
      const wy = cy - lx * st;
      const wz = lz;
      positions.push(wx, wy, wz);

      // Approximate smooth outward normal
      const nx = ca * ct;
      const ny = -ca * st + (i === slices.length - 1 ? 0.2 : 0.12);
      const nz = sa;
      const nl = Math.hypot(nx, ny, nz) || 1;
      normals.push(nx / nl, ny / nl, nz / nl);
    }
  }

  for (let i = 0; i < slices.length - 1; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

function buildRingGeometry(rIn: number, rOut: number, segs: number): RawGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    positions.push(rIn * c, 0, rIn * s, rOut * c, 0, rOut * s);
    normals.push(0, 1, 0, 0, 1, 0);
  }

  for (let i = 0; i < segs; i++) {
    const base = i * 2;
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  }

  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    indices: new Uint16Array(indices),
  };
}

/* --- GLSL Studio Shaders --- */
const VERT_SRC = `#version 300 es
precision highp float;
in vec3 aPosition;
in vec3 aNormal;

uniform mat4 uProjView;
uniform mat4 uModel;

out vec3 vWorldPos;
out vec3 vWorldNormal;
out vec3 vLocalPos;

void main() {
  vec4 worldPos = uModel * vec4(aPosition, 1.0);
  vWorldPos = worldPos.xyz;
  vLocalPos = aPosition;
  vWorldNormal = normalize(mat3(uModel) * aNormal);
  gl_Position = uProjView * worldPos;
}
`;

const FRAG_SRC = `#version 300 es
precision highp float;

in vec3 vWorldPos;
in vec3 vWorldNormal;
in vec3 vLocalPos;

uniform vec3 uCameraPos;
uniform vec3 uBaseColor;
uniform vec3 uEmissive;
uniform float uRoughness;
uniform float uSpecStrength;
uniform float uRimStrength;
uniform float uAlpha;

uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uRimDir;
uniform vec3 uRimColor;
uniform vec3 uSkyColor;
uniform vec3 uGroundColor;
uniform float uExposure;

// Analytical soft board contact shadow emitters (up to 9 pieces)
uniform vec3 uShadowCenters[9];
uniform float uIsBoard;

out vec4 fragColor;

vec3 acesToneMap(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

void main() {
  vec3 N = normalize(vWorldNormal);
  vec3 V = normalize(uCameraPos - vWorldPos);
  vec3 L = normalize(uKeyDir);
  vec3 RDir = normalize(uRimDir);

  // Soft wrap diffuse for tactile satin wood/clay look
  float ndl = max(dot(N, L), 0.0);
  float wrapDiff = max((dot(N, L) + 0.22) / 1.22, 0.0);

  // Hemisphere studio ambient
  float hemiT = clamp(N.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 ambient = mix(uGroundColor, uSkyColor, hemiT) * 0.32;

  // Blinn-Phong clearcoat specular
  vec3 H = normalize(L + V);
  float shininess = mix(180.0, 34.0, uRoughness);
  float spec = pow(max(dot(N, H), 0.0), shininess) * uSpecStrength * (0.35 + 0.65 * ndl);

  // Warm Fresnel silhouette rim glow (key signature of reference video)
  float fresnel = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.1);
  float rimBack = max(dot(N, RDir) * 0.5 + 0.5, 0.0);
  vec3 rim = uRimColor * fresnel * rimBack * uRimStrength;

  // Analytical soft contact shadows on board tiles
  float shadowFactor = 1.0;
  if (uIsBoard > 0.5 && N.y > 0.7) {
    for (int i = 0; i < 9; i++) {
      vec3 sc = uShadowCenters[i];
      // Offset slightly away from key light for grounded directional cast shadow
      vec2 delta = (vWorldPos.xz - sc.xz) - vec2(0.07, -0.05);
      float dist = length(delta);
      float radius = sc.y;
      float occ = smoothstep(radius * 0.42, radius * 1.38, dist);
      shadowFactor *= mix(0.16, 1.0, occ);
      vec2 castOffset = delta - vec2(.33,-.27);
      float d = length(vec2(dot(castOffset,vec2(.7,.7)), dot(castOffset,vec2(.38,-.38))));
      shadowFactor *= mix(.46,1.,smoothstep(.05,radius*1.6,d));
    }
  }

  // Subtle vertical contact AO near base of pieces
  float baseAo = mix(0.76, 1.0, smoothstep(0.0, 0.28, vLocalPos.y));
  if (uIsBoard > 0.5) baseAo = 1.0;

  vec3 surface = uBaseColor;
  vec2 uv = vLocalPos.xz;
  if (uIsBoard > .5) {
    vec2 cell = floor(uv/.88);
    surface = mix(uBaseColor, vec3(.12,.043,.018), mod(cell.x+cell.y,2.));
    uv.y += cell.x * 3.;
    baseAo *= mix(.68,1.,smoothstep(0.,.16,3.52-max(abs(uv.x),abs(vLocalPos.z))));
  } else {
    uv = vec2(vLocalPos.y, vLocalPos.x + vLocalPos.z*.42);
  }
  float grain = uv.y * 95. + 2.7*sin(uv.x*3.7 + uv.y*7.) + sin(uv.x*6.2);
  float lines = sin(grain) + .48*sin(2.4*grain+uv.x) + .3*sin(5.*grain);
  surface *= 1. + lines * (uIsBoard > .5 ? .07 : .035);
  vec3 lit = (ambient + uKeyColor * wrapDiff * .86) * shadowFactor * surface * baseAo;
  // Broad softbox reflected in the lacquer along the turning.
  vec3 ref = reflect(-V,N);
  float box = smoothstep(.90,.99,dot(normalize(ref.xz),normalize(vec2(-.86,.51))));
  lit += uKeyColor * box * (1.-abs(ref.y)) * uSpecStrength * .26 * shadowFactor;
  lit += uKeyColor * spec * shadowFactor;
  lit += rim;
  lit += uEmissive;

  vec3 mapped = acesToneMap(lit * uExposure);
  vec3 gamma = pow(mapped, vec3(1.0 / 2.2));
  fragColor = vec4(gamma, uAlpha);
}
`;

const LIGHTING_PRESETS: Record<
  LightingKey,
  {
    keyColor: [number, number, number];
    rimColor: [number, number, number];
    skyColor: [number, number, number];
    groundColor: [number, number, number];
    exposure: number;
  }
> = {
  sunset: {
    keyColor: [1.35, 1.2, 1.04],
    rimColor: [1.3, 0.72, 0.56],
    skyColor: [1.05, 0.96, 0.89],
    groundColor: [0.58, 0.42, 0.35],
    exposure: 0.86,
  },
  morning: {
    keyColor: [1.42, 1.38, 1.28],
    rimColor: [1.28, 0.96, 0.76],
    skyColor: [1.14, 1.12, 1.08],
    groundColor: [0.74, 0.64, 0.57],
    exposure: 1.02,
  },
  night: {
    keyColor: [1.35, 0.98, 0.66],
    rimColor: [1.35, 0.48, 0.54],
    skyColor: [0.46, 0.34, 0.32],
    groundColor: [0.16, 0.1, 0.09],
    exposure: 0.76,
  },
};

export interface ChessStageController {
  setFocus: (key: FocusKey) => void;
  setLighting: (key: LightingKey) => void;
  spinBoard: () => void;
  setHighlightPulse: (active: boolean) => void;
  dispose: () => void;
}

export function mountChessStage3D(canvas: HTMLCanvasElement): ChessStageController | null {
  const gl = canvas.getContext("webgl2", {
    alpha: true,
    antialias: window.innerWidth >= 768,
    powerPreference: "default",
  });
  if (!gl) return null;

  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  let reducedMotion = motionQuery.matches;
  const isMobileViewport = () => window.innerWidth < 960;
  const segs = window.innerWidth < 768 ? 26 : 40;

  // Compile shader program
  const compile = (type: number, src: string) => {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      console.warn("SSCI WebGL", gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.warn("SSCI WebGL", gl.getProgramInfoLog(program));
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    gl.deleteProgram(program);
    return null;
  }
  gl.useProgram(program);

  const aPosition = gl.getAttribLocation(program, "aPosition");
  const aNormal = gl.getAttribLocation(program, "aNormal");

  const uProjView = gl.getUniformLocation(program, "uProjView");
  const uModel = gl.getUniformLocation(program, "uModel");
  const uCameraPos = gl.getUniformLocation(program, "uCameraPos");
  const uBaseColor = gl.getUniformLocation(program, "uBaseColor");
  const uEmissive = gl.getUniformLocation(program, "uEmissive");
  const uRoughness = gl.getUniformLocation(program, "uRoughness");
  const uSpecStrength = gl.getUniformLocation(program, "uSpecStrength");
  const uRimStrength = gl.getUniformLocation(program, "uRimStrength");
  const uAlpha = gl.getUniformLocation(program, "uAlpha");
  const uKeyDir = gl.getUniformLocation(program, "uKeyDir");
  const uKeyColor = gl.getUniformLocation(program, "uKeyColor");
  const uRimDir = gl.getUniformLocation(program, "uRimDir");
  const uRimColor = gl.getUniformLocation(program, "uRimColor");
  const uSkyColor = gl.getUniformLocation(program, "uSkyColor");
  const uGroundColor = gl.getUniformLocation(program, "uGroundColor");
  const uExposure = gl.getUniformLocation(program, "uExposure");
  const uShadowCenters = gl.getUniformLocation(program, "uShadowCenters");
  const uIsBoard = gl.getUniformLocation(program, "uIsBoard");

  const createdBuffers: MeshBuffers[] = [];

  function uploadGeometry(raw: RawGeometry): MeshBuffers {
    const vao = gl!.createVertexArray();
    gl!.bindVertexArray(vao);

    const posBuf = gl!.createBuffer()!;
    gl!.bindBuffer(gl!.ARRAY_BUFFER, posBuf);
    gl!.bufferData(gl!.ARRAY_BUFFER, raw.positions, gl!.STATIC_DRAW);
    gl!.enableVertexAttribArray(aPosition);
    gl!.vertexAttribPointer(aPosition, 3, gl!.FLOAT, false, 0, 0);

    const normBuf = gl!.createBuffer()!;
    gl!.bindBuffer(gl!.ARRAY_BUFFER, normBuf);
    gl!.bufferData(gl!.ARRAY_BUFFER, raw.normals, gl!.STATIC_DRAW);
    gl!.enableVertexAttribArray(aNormal);
    gl!.vertexAttribPointer(aNormal, 3, gl!.FLOAT, false, 0, 0);

    const idxBuf = gl!.createBuffer()!;
    gl!.bindBuffer(gl!.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, raw.indices, gl!.STATIC_DRAW);

    gl!.bindVertexArray(null);
    const mb = { vao, posBuf, normBuf, idxBuf, indexCount: raw.indices.length };
    createdBuffers.push(mb);
    return mb;
  }

  /* --- Shared Meshes --- */
  const squareSize = 0.88;
  const boardCount = 8;
  const halfSpan = (boardCount * squareSize) / 2;

  const frameMesh = uploadGeometry(buildBoxGeometry(boardCount * squareSize + 0.64, 0.36, boardCount * squareSize + 0.64));
  const rimMesh = uploadGeometry(buildBoxGeometry(boardCount * squareSize + 0.14, 0.06, boardCount * squareSize + 0.14));
  const boardMesh = uploadGeometry(buildBoxGeometry(halfSpan * 2, 0.075, halfSpan * 2));
  const ringMesh = uploadGeometry(buildRingGeometry(0.37, 0.425, 64));

  const pawnBodyMesh = uploadGeometry(
    buildLatheGeometry(
      [
        [0.01, 0.0],
        [0.34, 0.0],
        [0.35, 0.06],
        [0.31, 0.13],
        [0.24, 0.21],
        [0.2, 0.34],
        [0.14, 0.62],
        [0.12, 0.78],
        [0.21, 0.84],
        [0.19, 0.91],
        [0.12, 0.96],
        [0.01, 0.98],
      ],
      segs
    )
  );
  const pawnHeadMesh = uploadGeometry(buildSphereGeometry(0.21, segs, 16, 1.14));

  const rookBodyMesh = uploadGeometry(
    buildLatheGeometry(
      [
        [0.01, 0.0],
        [0.39, 0.0],
        [0.4, 0.08],
        [0.34, 0.17],
        [0.27, 0.27],
        [0.22, 0.56],
        [0.2, 0.96],
        [0.28, 1.08],
        [0.31, 1.24],
        [0.23, 1.24],
        [0.23, 1.12],
        [0.01, 1.12],
      ],
      segs
    )
  );
  const merlonMesh = uploadGeometry(buildBoxGeometry(0.14, 0.15, 0.1));

  const bishopBodyMesh = uploadGeometry(
    buildLatheGeometry(
      [
        [0.01, 0.0],
        [0.38, 0.0],
        [0.39, 0.08],
        [0.33, 0.18],
        [0.25, 0.28],
        [0.19, 0.62],
        [0.15, 1.02],
        [0.24, 1.1],
        [0.18, 1.17],
        [0.25, 1.32],
        [0.23, 1.54],
        [0.14, 1.72],
        [0.05, 1.82],
        [0.01, 1.84],
      ],
      segs
    )
  );
  const bishopFinialMesh = uploadGeometry(buildSphereGeometry(0.085, 20, 12, 1.9));

  const knightBaseMesh = uploadGeometry(
    buildLatheGeometry(
      [
        [0.01, 0.0],
        [0.4, 0.0],
        [0.41, 0.08],
        [0.34, 0.18],
        [0.27, 0.3],
        [0.24, 0.46],
        [0.01, 0.47],
      ],
      segs
    )
  );
  const knightHeadMesh = uploadGeometry(buildKnightSculptGeometry());
  const knightEarMesh = uploadGeometry(buildBoxGeometry(0.08, 0.18, 0.07));

  const kingBodyMesh = uploadGeometry(
    buildLatheGeometry(
      [
        [0.01, 0.0],
        [0.46, 0.0],
        [0.48, 0.1],
        [0.41, 0.22],
        [0.32, 0.34],
        [0.25, 0.78],
        [0.21, 1.38],
        [0.32, 1.48],
        [0.26, 1.58],
        [0.36, 1.78],
        [0.39, 2.04],
        [0.32, 2.18],
        [0.16, 2.26],
        [0.01, 2.28],
      ],
      segs
    )
  );
  const crossVMesh = uploadGeometry(buildBoxGeometry(0.11, 0.46, 0.11));
  const crossHMesh = uploadGeometry(buildBoxGeometry(0.32, 0.11, 0.11));

  /* --- Warm Fusion Materials --- */
  const matIvory: MaterialDef = {
    color: [.94, .754, .52],
    roughness: 0.26,
    specStrength: 0.65,
    rimStrength: 0.52,
  };
  const matCaramel: MaterialDef = {
    color: [.155, .036, .014],
    roughness: 0.3,
    specStrength: 0.56,
    rimStrength: 0.58,
  };
  const matHoney: MaterialDef = {
    color: [.56, .205, .047],
    roughness: 0.28,
    specStrength: 0.6,
    rimStrength: 0.56,
  };
  const matFrame: MaterialDef = {
    color: [.11, .037, .016],
    roughness: 0.42,
    specStrength: 0.34,
    rimStrength: 0.22,
  };
  const matTileLight: MaterialDef = {
    color: [.79, .55, .31],
    roughness: 0.46,
    specStrength: 0.26,
    rimStrength: 0.12,
  };
  const matCoralInlay: MaterialDef = {
    color: [.39, .062, .06],
    roughness: 0.28,
    specStrength: 0.5,
    rimStrength: 0.4,
    emissive: [.039, .006, .007],
  };

  /* --- Piece Factory Helpers --- */
  const gridPos = (col: number, row: number): Vec3 => ({
    x: -halfSpan + squareSize * (col + 0.5),
    y: 0.04,
    z: -halfSpan + squareSize * (row + 0.5),
  });

  const makePawnParts = (mat: MaterialDef): DrawPart[] => [
    { mesh: pawnBodyMesh, mat },
    { mesh: pawnHeadMesh, mat },
  ];

  const makeBishopParts = (mat: MaterialDef): DrawPart[] => [
    { mesh: bishopBodyMesh, mat },
    { mesh: bishopFinialMesh, mat },
  ];

  const makeRookParts = (mat: MaterialDef): DrawPart[] => {
    const parts: DrawPart[] = [{ mesh: rookBodyMesh, mat }];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      parts.push({
        mesh: merlonMesh,
        mat,
        localOffset: [Math.cos(a) * 0.255, 1.3, Math.sin(a) * 0.255],
        localRotY: -a,
      });
    }
    return parts;
  };

  const makeKnightParts = (mat: MaterialDef): DrawPart[] => [
    { mesh: knightBaseMesh, mat },
    { mesh: knightHeadMesh, mat },
    { mesh: knightEarMesh, mat, localOffset: [0.02, 1.63, -0.07] },
    { mesh: knightEarMesh, mat, localOffset: [0.02, 1.63, 0.07] },
  ];

  const makeKingParts = (mat: MaterialDef): DrawPart[] => [
    { mesh: kingBodyMesh, mat },
    { mesh: crossVMesh, mat, localOffset: [0, 2.52, 0] },
    { mesh: crossHMesh, mat, localOffset: [0, 2.58, 0] },
  ];

  const piecesMap: Record<string, ScenePiece> = {};
  const piecesList: ScenePiece[] = [];

  function addPiece(name: string, parts: DrawPart[], col: number, row: number, scale: number, rotY = 0) {
    const pos = gridPos(col, row);
    const piece: ScenePiece = {
      name,
      parts,
      pos: { ...pos },
      home: { ...pos },
      rotY,
      scale,
    };
    piecesMap[name] = piece;
    piecesList.push(piece);
  }

  addPiece("Piece_King", makeKingParts(matIvory), 4, 3, 1.42, .32);
  addPiece("Piece_Knight_Hero", makeKnightParts(matHoney), 5, 2, 1.22, .69);
  addPiece("Piece_Knight_Ivory", makeKnightParts(matCaramel), 2, 4, 1.26, -2.29);
  addPiece("Piece_Bishop", makeBishopParts(matIvory), 3, 5, .97, .2);
  addPiece("Piece_Bishop_Back", makeBishopParts(matHoney), 7, 3, .98);
  addPiece("Piece_Rook", makeRookParts(matCaramel), 0, 2, 1.06);
  addPiece("Piece_Pawn_Hero", makePawnParts(matIvory), 4, 4, 1.12);
  addPiece("Piece_Pawn_Terracotta", makePawnParts(matCaramel), 1, 5, 1.04);
  addPiece("Piece_Pawn_Honey", makePawnParts(matHoney), 6, 5, 1.07);

  const modelRequest = new AbortController();
  let studio: Map<string, MeshBuffers> | undefined;
  canvas.dataset.model = "procedural";
  const names = ["Board", "Board_Frame", "Board_Inlay", ...piecesList.map(piece => piece.name)];
  import("./landing-model").then(async ({ loadStudioMeshes }) => {
    if (modelRequest.signal.aborted) return;
    const meshes = await loadStudioMeshes(names, modelRequest.signal);
    if (modelRequest.signal.aborted) return;
    studio = new Map([...meshes].map(([name, raw]) => [name, uploadGeometry(raw)]));
    for (const piece of piecesList) {
      piece.parts = [{ mesh: studio.get(piece.name)!, mat: piece.parts[0].mat }];
    }
    canvas.dataset.model = "studio";
    wake();
  }).catch(() => {
    // Missing model, WASM or worker support leaves the procedural set intact.
    if (!modelRequest.signal.aborted) canvas.dataset.model = "procedural-fallback";
  });

  const state = {
    activeFocus: "pra-pemula" as FocusKey,
    lighting: "sunset" as LightingKey,
    manualSpin: 0,
    pointerX: 0,
    pointerY: 0,
    highlightPulse: false,
    ringPos: { x: 0, y: 0.052, z: 0 },
    ringOpacity: 0,
    tacticalAnim: null as TacticalAnim | null,
  };
  const presets = {
    "pra-pemula": { yaw: -.32, pitch: .295, zoom: 1, x: 0 },
    basic: { yaw: -.64, pitch: .40, zoom: .95, x: .12 },
    intermediate: { yaw: .14, pitch: .36, zoom: 1, x: -.18 },
    portal: { yaw: -.12, pitch: .24, zoom: .93, x: 0 },
  };
  const start = performance.now();
  let intro = !reducedMotion && window.scrollY < 20;
  const viewState = { ...presets["pra-pemula"] };

  function triggerTacticalPreview(key: FocusKey) {
    for (const piece of piecesList) Object.assign(piece.pos, piece.home);
    const moves: Record<FocusKey, [ScenePiece, number, number, number]> = {
      "pra-pemula": [piecesMap.Piece_Pawn_Hero, 4, 5, .08],
      basic: [piecesMap.Piece_Bishop, 2, 6, .035],
      intermediate: [piecesMap.Piece_Knight_Hero, 6, 4, 1.62],
      portal: [piecesMap.Piece_King, 4, 3, 0],
    };
    const [piece, col, row, arc] = moves[key];
    const to = gridPos(col, row);
    state.ringPos = { ...to, y: .052 };
    state.ringOpacity = .92;
    state.tacticalAnim = { piece, from: piece.home, to, arc, duration: 830,
      start: performance.now() + (intro ? 1080 : 0) };
    wake();
  }

  const root = canvas.closest(".ssci-landing-3d")!;
  const slot = root.querySelector(".wf-board-slot")!;
  const puzzle = root.querySelector("#puzzle")!;
  const portal = root.querySelector("#portal")!;
  const closing = root.querySelector("#closing")!;
  let rafId = 0;
  let lastTime = start;
  let movingUntil = 0;
  function wake() {
    movingUntil = performance.now() + landingLoopTailMs(reducedMotion);
    if (!rafId && !document.hidden) rafId = requestAnimationFrame(frame);
  }
  function motionChanged() {
    reducedMotion = motionQuery.matches;
    intro = false;
    state.pointerX = state.pointerY = 0;
    resize();
  }
  let resizeRaf = 0;
  function applyResize() {
    resizeRaf = 0;
    wake();
    const dpr = landingCanvasDpr(window.devicePixelRatio || 1, isMobileViewport(), reducedMotion);
    const w = Math.max(1, Math.floor(window.innerWidth * dpr));
    const h = Math.max(1, Math.floor(window.innerHeight * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl!.viewport(0, 0, w, h);
    }
  }
  function resize() {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(applyResize);
  }

  function onPointerMove(e: PointerEvent) {
    if (reducedMotion || e.pointerType !== "mouse") return;
    wake();
    state.pointerX = (e.clientX / window.innerWidth - 0.5) * 2;
    state.pointerY = (e.clientY / window.innerHeight - 0.5) * 2;
  }

  const observer = new ResizeObserver(resize);
  observer.observe(root);
  observer.observe(slot);
  motionQuery.addEventListener("change", motionChanged);
  document.addEventListener("visibilitychange", wake);
  window.addEventListener("resize", resize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("scroll", wake, { passive: true });
  applyResize();
  const shadowUniformArray = new Float32Array(27);

  function drawMesh(
    mesh: MeshBuffers,
    modelMatrix: Mat4,
    mat: MaterialDef,
    isBoardFlag: number,
    emissiveBoost = 0
  ) {
    gl!.bindVertexArray(mesh.vao);
    gl!.uniformMatrix4fv(uModel, false, modelMatrix);
    gl!.uniform3f(uBaseColor, mat.color[0], mat.color[1], mat.color[2]);
    const em = mat.emissive ?? [0, 0, 0];
    gl!.uniform3f(uEmissive, em[0] + emissiveBoost * 0.22, em[1] + emissiveBoost * 0.06, em[2] + emissiveBoost * 0.08);
    gl!.uniform1f(uRoughness, mat.roughness);
    gl!.uniform1f(uSpecStrength, mat.specStrength);
    gl!.uniform1f(uRimStrength, mat.rimStrength);
    gl!.uniform1f(uAlpha, mat.alpha ?? 1.0);
    gl!.uniform1f(uIsBoard, isBoardFlag);
    gl!.drawElements(gl!.TRIANGLES, mesh.indexCount, gl!.UNSIGNED_SHORT, 0);
  }

  function frame(now: number) {
    rafId = 0;
    if (document.hidden) return;
    const dt = clamp((now - lastTime) / 1000, 0, .05);
    lastTime = now;
    const elapsed = (now - start) / 1000;
    const w = window.innerWidth, h = window.innerHeight;
    const rect = slot.getBoundingClientRect();
    const mobile = isMobileViewport();
    const blend = (el: Element) => {
      const t = clamp(1 - el.getBoundingClientRect().top / (h * .88), 0, 1);
      return t*t*(3-2*t);
    };
    const p = blend(puzzle), q = blend(portal);
    const end = closing.getBoundingClientRect();
    const r = clamp((h - end.top) / Math.min(h,end.height), 0, 1);
    const preset = presets[state.activeFocus];
    const damp = reducedMotion ? 1 : 1 - Math.exp(-7 * dt);
    const idle = reducedMotion || mobile ? 0 : Math.sin(elapsed * .48) * .067 * q * (1-r);
    const progress = intro ? 1 - Math.pow(1-clamp(elapsed/2.35,0,1),3) : 1;
    if (progress === 1) intro = false;

    // Off-axis projection keeps the board in the space reserved by the actual page layout.
    const mix = (hero: number, training: number, roles: number, cta: number) =>
      lerp(lerp(lerp(hero, training, p), roles, q), cta, r);
    viewState.yaw = lerp(viewState.yaw, mix(preset.yaw,.58,-.58,0) + state.manualSpin*(1-p) + idle + state.pointerX*.08, damp);
    viewState.pitch = lerp(viewState.pitch, mix(preset.pitch,.61,.38,.17) + state.pointerY*.035, damp);
    viewState.zoom = lerp(viewState.zoom, mix(preset.zoom,.78,.78,.84), damp);
    viewState.x = lerp(viewState.x, mix(preset.x,0,0,-.4), damp);
    const size = Math.min(rect.width/6.6, rect.height/(mobile ? 5.25 : 4.97));
    const scale = size * viewState.zoom;
    const anchorX = mix(rect.left+rect.width*.5, w*.215, w*.81, w*.5) + scale*viewState.x;
    const anchorY = mix(rect.top + window.scrollY + rect.height*(mobile ? .78 : .84), h*.57, h*.59, h*.59);
    const pitch = viewState.pitch;
    const camPos = { x: 0, y: 15*Math.sin(pitch), z: 15*Math.cos(pitch) };
    const camLook = { x: 0, y: 0, z: 0 };
    const visibility = mobile ? (1-p)*(1-r) : 1;
    canvas.style.opacity = String(visibility);
    if (!visibility) return;
    const yaw = viewState.yaw - (1-progress)*.86;

    // Tactical piece animation
    if (state.tacticalAnim) {
      const anim = state.tacticalAnim;
      const t = reducedMotion ? 1 : clamp((now - anim.start) / anim.duration, 0, 1);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      anim.piece.pos.x = lerp(anim.from.x, anim.to.x, ease);
      anim.piece.pos.z = lerp(anim.from.z, anim.to.z, ease);
      anim.piece.pos.y = anim.from.y + Math.sin(t * Math.PI) * anim.arc;
      state.ringOpacity = t < 1 ? .45 + Math.sin(t*Math.PI)*.54 : .92;
      if (t === 1) state.tacticalAnim = null;
    }

    const settled =
      Math.abs(viewState.yaw - (mix(preset.yaw,.58,-.58,0) + state.manualSpin*(1-p) + idle + state.pointerX*.08)) < 0.002 &&
      Math.abs(viewState.pitch - (mix(preset.pitch,.61,.38,.17) + state.pointerY*.035)) < 0.002;
    if (!reducedMotion && (intro || state.tacticalAnim || now < movingUntil ||
        (!mobile && q > 0 && r < 1) || state.highlightPulse || !settled)) {
      rafId = requestAnimationFrame(frame);
    }
    // Clear & setup GL state
    gl!.clearColor(0, 0, 0, 0);
    gl!.clear(gl!.COLOR_BUFFER_BIT | gl!.DEPTH_BUFFER_BIT);
    gl!.enable(gl!.DEPTH_TEST);
    gl!.enable(gl!.CULL_FACE);
    gl!.enable(gl!.BLEND);
    gl!.blendFunc(gl!.SRC_ALPHA, gl!.ONE_MINUS_SRC_ALPHA);

    const aspect = canvas.width / Math.max(1, canvas.height);
    const proj = mat4Perspective(2*Math.atan(h/(30*scale)), aspect, .1, 100);
    proj[8] = 1 - 2*anchorX/w - (1-progress)*1.4;
    proj[9] = 2*anchorY/h - 1 + (1-progress)*.95;
    const view = mat4LookAt(camPos, camLook, { x: 0, y: 1, z: 0 });
    const projView = mat4Multiply(proj, view);

    // Lighting uniforms
    const lp = LIGHTING_PRESETS[state.lighting];
    gl!.uniformMatrix4fv(uProjView, false, projView);
    gl!.uniform3f(uCameraPos, camPos.x, camPos.y, camPos.z);
    gl!.uniform3f(uKeyDir, -0.79, 0.85, 0.31);
    gl!.uniform3f(uKeyColor, lp.keyColor[0], lp.keyColor[1], lp.keyColor[2]);
    gl!.uniform3f(uRimDir, 0.68, 0.45, -0.52);
    gl!.uniform3f(uRimColor, lp.rimColor[0], lp.rimColor[1], lp.rimColor[2]);
    gl!.uniform3f(uSkyColor, lp.skyColor[0], lp.skyColor[1], lp.skyColor[2]);
    gl!.uniform3f(uGroundColor, lp.groundColor[0], lp.groundColor[1], lp.groundColor[2]);
    gl!.uniform1f(uExposure, lp.exposure);

    // Root Assembly Transform
    const rootMat = mat4RotateY(yaw);

    // Compute world shadow emitter centers for the 9 pieces
    for (let i = 0; i < 9; i++) {
      const p = piecesList[i];
      if (!p) continue;
      // Transform local piece xz through rootMat
      const wx = rootMat[0] * p.pos.x + rootMat[4] * p.pos.y + rootMat[8] * p.pos.z + rootMat[12];
      const wz = rootMat[2] * p.pos.x + rootMat[6] * p.pos.y + rootMat[10] * p.pos.z + rootMat[14];
      const liftShrink = clamp(1 - (p.pos.y - p.home.y) * 0.35, 0.55, 1);
      shadowUniformArray[i * 3] = wx;
      shadowUniformArray[i * 3 + 1] = 0.44 * p.scale * liftShrink;
      shadowUniformArray[i * 3 + 2] = wz;
    }
    gl!.uniform3fv(uShadowCenters, shadowUniformArray);

    const pulseBoost = !reducedMotion && state.highlightPulse ? 0.5 + 0.5 * Math.sin(elapsed * 5) : 0;

    // 1. Draw Wooden Frame & Coral Inlay Rim
    if (studio) {
      drawMesh(studio.get("Board_Frame")!, rootMat, matFrame, 0);
      drawMesh(studio.get("Board_Inlay")!, rootMat, matCoralInlay, 0, pulseBoost);
      drawMesh(studio.get("Board")!, rootMat, matTileLight, 1);
    } else {
      drawMesh(frameMesh, mat4Multiply(rootMat, mat4Translate(0,-.2,0)), matFrame, 0);
      drawMesh(rimMesh, mat4Multiply(rootMat, mat4Translate(0,-.025,0)), matCoralInlay, 0, pulseBoost);
      drawMesh(boardMesh, rootMat, matTileLight, 1);
    }

    // 3. Draw Target Coral Ring when active
    if (state.ringOpacity > 0.02) {
      const rScale = state.activeFocus === "portal" ? 1.52 : 1.08;
      let rMat = mat4Multiply(rootMat, mat4Translate(state.ringPos.x, state.ringPos.y, state.ringPos.z));
      rMat = mat4Multiply(rMat, mat4Scale(rScale, 1, rScale));
      gl!.disable(gl!.CULL_FACE);
      drawMesh(
        ringMesh,
        rMat,
        {
          color: [.58, .02, .04],
          roughness: 0.2,
          specStrength: 0.2,
          rimStrength: 0.1,
          emissive: [.38, .013, .021],
          alpha: state.ringOpacity,
        },
        0
      );
      gl!.enable(gl!.CULL_FACE);
    }

    // 4. Draw All Sculpted Chess Pieces
    for (const piece of piecesList) {
      let pieceMat = mat4Multiply(rootMat, mat4Translate(piece.pos.x, piece.pos.y, piece.pos.z));
      if (piece.rotY !== 0) pieceMat = mat4Multiply(pieceMat, mat4RotateY(piece.rotY));
      if (piece.scale !== 1) pieceMat = mat4Multiply(pieceMat, mat4Scale(piece.scale, piece.scale, piece.scale));

      for (const part of piece.parts) {
        let m = pieceMat;
        if (part.localOffset) {
          m = mat4Multiply(m, mat4Translate(part.localOffset[0], part.localOffset[1], part.localOffset[2]));
        }
        if (part.localRotY) {
          m = mat4Multiply(m, mat4RotateY(part.localRotY));
        }
        if (part.localScale) {
          m = mat4Multiply(m, mat4Scale(part.localScale[0], part.localScale[1], part.localScale[2]));
        }
        drawMesh(part.mesh, m, part.mat, 0);
      }
    }
  }

  return {
    setFocus(key: FocusKey) {
      state.activeFocus = key;
      state.manualSpin = 0;
      triggerTacticalPreview(key);
    },
    setLighting(key: LightingKey) {
      state.lighting = key;
      wake();
    },
    spinBoard() {
      state.manualSpin += Math.PI * .5;
      wake();
    },
    setHighlightPulse(active: boolean) {
      state.highlightPulse = active;
      wake();
    },
    dispose() {
      cancelAnimationFrame(rafId);
      if (resizeRaf) cancelAnimationFrame(resizeRaf);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("scroll", wake);
      motionQuery.removeEventListener("change", motionChanged);
      document.removeEventListener("visibilitychange", wake);
      observer.disconnect();
      modelRequest.abort();
      for (const b of createdBuffers) {
        if (b.vao) gl.deleteVertexArray(b.vao);
        gl.deleteBuffer(b.posBuf);
        gl.deleteBuffer(b.normBuf);
        gl.deleteBuffer(b.idxBuf);
      }
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}

// The WebGL view: one program for the block world (with swaying foliage, corner shade and a water
// pass), one for the sky (gradient, sun, moon, stars and the post-storm rainbow), one for additive
// sprites, and a line pass for the block the player is aiming at. Mesh sections are cached and only
// rebuilt when the world says they are dirty.
import { SECTION, TILE, WORLD, COLORS } from './config.js';
import { buildSection, FLOATS_PER_VERTEX } from './mesher.js';
import { createRandom } from './rng.js';

const SX = Math.ceil(WORLD.sx / SECTION);
const SY = Math.ceil(WORLD.sy / SECTION);
const SZ = Math.ceil(WORLD.sz / SECTION);

// ------------------------------------------------------------------ matrices

export function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

export function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, 2 * far * near * nf, 0,
  ]);
}

export function lookAt(eye, target, up) {
  let fx = target[0] - eye[0];
  let fy = target[1] - eye[1];
  let fz = target[2] - eye[2];
  let len = Math.hypot(fx, fy, fz) || 1;
  fx /= len; fy /= len; fz /= len;
  let sx = fy * up[2] - fz * up[1];
  let sy = fz * up[0] - fx * up[2];
  let sz = fx * up[1] - fy * up[0];
  len = Math.hypot(sx, sy, sz) || 1;
  sx /= len; sy /= len; sz /= len;
  const ux = sy * fz - sz * fy;
  const uy = sz * fx - sx * fz;
  const uz = sx * fy - sy * fx;
  return new Float32Array([
    sx, ux, -fx, 0,
    sy, uy, -fy, 0,
    sz, uz, -fz, 0,
    -(sx * eye[0] + sy * eye[1] + sz * eye[2]),
    -(ux * eye[0] + uy * eye[1] + uz * eye[2]),
    (fx * eye[0] + fy * eye[1] + fz * eye[2]),
    1,
  ]);
}

export function multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c += 1) {
    for (let r = 0; r < 4; r += 1) {
      out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
  }
  return out;
}

export function invert(a) {
  const out = new Float32Array(16);
  const [a00, a01, a02, a03, a10, a11, a12, a13, a20, a21, a22, a23, a30, a31, a32, a33] = a;
  const b00 = a00 * a11 - a01 * a10;
  const b01 = a00 * a12 - a02 * a10;
  const b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11;
  const b04 = a01 * a13 - a03 * a11;
  const b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30;
  const b07 = a20 * a32 - a22 * a30;
  const b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31;
  const b10 = a21 * a33 - a23 * a31;
  const b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) return mat4Identity();
  det = 1 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
  return out;
}

// ------------------------------------------------------------------ shaders

const TERRAIN_VS = `
attribute vec3 aPos;
attribute vec2 aUV;
attribute float aShade;
attribute vec3 aColor;
attribute float aSway;
attribute float aGlow;
uniform mat4 uProj;
uniform mat4 uView;
uniform float uTime;
uniform float uWind;
uniform float uWater;
varying vec2 vUV;
varying float vShade;
varying vec3 vColor;
varying float vGlow;
varying float vDist;
void main() {
  vec3 p = aPos;
  float wave = sin(uTime * 1.7 + p.y * 0.9 + p.z * 0.4) * 0.65 + cos(uTime * 1.15 + p.x * 0.5) * 0.35;
  p.x += wave * aSway * uWind;
  p.z += cos(uTime * 1.35 + p.y * 0.7 + p.x * 0.3) * aSway * uWind * 0.6;
  vec2 uv = aUV;
  if (uWater > 0.5) {
    uv.x += uTime * 0.035;
    uv.y += uTime * 0.14;
  }
  vUV = uv;
  vShade = aShade;
  vColor = aColor;
  vGlow = aGlow;
  vec4 vp = uView * vec4(p, 1.0);
  vDist = length(vp.xyz);
  gl_Position = uProj * vp;
}`;

const TERRAIN_FS = `
precision highp float;
uniform sampler2D uTex;
uniform vec3 uFog;
uniform vec3 uSun;
uniform float uDay;
uniform float uFogNear;
uniform float uFogFar;
uniform float uFlash;
uniform float uWater;
uniform float uTime;
varying vec2 vUV;
varying float vShade;
varying vec3 vColor;
varying float vGlow;
varying float vDist;
void main() {
  vec4 t = texture2D(uTex, vUV);
  if (t.a < 0.4) discard;
  float light = mix(0.36, 1.0, uDay);
  vec3 c = t.rgb * vColor * (vShade * light + vGlow * 0.9);
  c *= mix(vec3(0.78, 0.86, 1.0), uSun, clamp(vShade * uDay, 0.0, 1.0));
  if (uWater > 0.5) {
    float sparkle = texture2D(uTex, vUV * 2.0 + vec2(0.0, -uTime * 0.25)).r;
    c += vec3(0.35, 0.55, 0.75) * pow(sparkle, 3.0) * 0.7;
  }
  c += uFlash;
  float fog = clamp((vDist - uFogNear) / (uFogFar - uFogNear), 0.0, 1.0);
  c = mix(c, uFog, fog);
  gl_FragColor = vec4(c, uWater > 0.5 ? 0.76 : 1.0);
}`;

const SKY_VS = `
attribute vec2 aPos;
varying vec2 vPos;
void main() {
  vPos = aPos;
  gl_Position = vec4(aPos, 0.999, 1.0);
}`;

const SKY_FS = `
precision highp float;
uniform mat4 uInvVP;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uTop;
uniform vec3 uHorizon;
uniform vec3 uStormColor;
uniform float uNight;
uniform float uStorm;
uniform float uRainbow;
uniform float uFlash;
uniform float uTime;
varying vec2 vPos;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

vec3 hsv2rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}

void main() {
  vec4 p = uInvVP * vec4(vPos, 1.0, 1.0);
  vec3 dir = normalize(p.xyz / p.w);
  float h = clamp(dir.y * 1.4 + 0.06, 0.0, 1.0);
  vec3 col = mix(uHorizon, uTop, pow(h, 0.62));
  if (dir.y < 0.0) {
    float voidness = clamp(-dir.y * 2.4, 0.0, 1.0);
    col = mix(col, mix(uHorizon, vec3(0.05, 0.04, 0.12), 0.8), voidness);
  }
  float sd = max(dot(dir, uSunDir), 0.0);
  col += uSunColor * (pow(sd, 420.0) * 2.2 + pow(sd, 9.0) * 0.24);
  float md = max(dot(dir, -uSunDir), 0.0);
  col += vec3(0.85, 0.9, 1.0) * pow(md, 900.0) * uNight * 1.4;

  if (uNight > 0.05 && dir.y > 0.0) {
    vec3 cell = floor(dir * 320.0);
    float star = hash(cell);
    if (star > 0.994) {
      float tw = 0.6 + 0.4 * sin(uTime * 2.5 + star * 60.0);
      col += vec3(0.9, 0.95, 1.0) * tw * uNight * smoothstep(0.0, 0.15, dir.y);
    }
  }

  if (uRainbow > 0.001) {
    vec3 anti = normalize(vec3(-uSunDir.x, 0.16, -uSunDir.z));
    float ang = acos(clamp(dot(dir, anti), -1.0, 1.0));
    float band = smoothstep(0.40, 0.47, ang) * (1.0 - smoothstep(0.62, 0.70, ang));
    float hue = mix(0.78, 0.0, clamp((ang - 0.40) / 0.30, 0.0, 1.0));
    vec3 rainbow = hsv2rgb(vec3(hue, 0.85, 1.0));
    col += rainbow * band * uRainbow * 0.5 * smoothstep(0.01, 0.16, dir.y);
  }

  col = mix(col, uStormColor, uStorm * 0.82);
  col += uFlash;
  gl_FragColor = vec4(col, 1.0);
}`;

const SPRITE_VS = `
attribute vec3 aPos;
attribute vec2 aUV;
attribute vec4 aColor;
uniform mat4 uProj;
uniform mat4 uView;
varying vec2 vUV;
varying vec4 vColor;
void main() {
  vUV = aUV;
  vColor = aColor;
  gl_Position = uProj * uView * vec4(aPos, 1.0);
}`;

const SPRITE_FS = `
precision mediump float;
uniform sampler2D uTex;
varying vec2 vUV;
varying vec4 vColor;
void main() {
  vec4 t = texture2D(uTex, vUV);
  gl_FragColor = vec4(t.rgb * vColor.rgb, t.a * vColor.a);
}`;

const LINE_VS = `
attribute vec3 aPos;
uniform mat4 uProj;
uniform mat4 uView;
void main() { gl_Position = uProj * uView * vec4(aPos, 1.0); }`;

const LINE_FS = `
precision mediump float;
uniform vec4 uColor;
void main() { gl_FragColor = uColor; }`;

// ------------------------------------------------------------------ help

function compile(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
  const uniforms = {};
  const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i += 1) {
    const info = gl.getActiveUniform(p, i);
    uniforms[info.name] = gl.getUniformLocation(p, info.name);
  }
  const attribs = {};
  const acount = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
  for (let i = 0; i < acount; i += 1) {
    const info = gl.getActiveAttrib(p, i);
    attribs[info.name] = gl.getAttribLocation(p, info.name);
  }
  return { p, uniforms, attribs };
}

function frustumPlanes(m) {
  const planes = [];
  const row = (r) => [m[r], m[4 + r], m[8 + r], m[12 + r]];
  const r0 = row(0); const r1 = row(1); const r2 = row(2); const r3 = row(3);
  const add = (sign) => planes.push([
    r3[0] + sign * r0[0], r3[1] + sign * r0[1], r3[2] + sign * r0[2], r3[3] + sign * r0[3],
  ]);
  add(1); add(-1);
  planes.push([r3[0] + r1[0], r3[1] + r1[1], r3[2] + r1[2], r3[3] + r1[3]]);
  planes.push([r3[0] - r1[0], r3[1] - r1[1], r3[2] - r1[2], r3[3] - r1[3]]);
  planes.push([r3[0] + r2[0], r3[1] + r2[1], r3[2] + r2[2], r3[3] + r2[3]]);
  planes.push([r3[0] - r2[0], r3[1] - r2[1], r3[2] - r2[2], r3[3] - r2[3]]);
  return planes;
}

function visible(planes, min, max) {
  for (const p of planes) {
    const x = p[0] > 0 ? max[0] : min[0];
    const y = p[1] > 0 ? max[1] : min[1];
    const z = p[2] > 0 ? max[2] : min[2];
    if (p[0] * x + p[1] * y + p[2] * z + p[3] < 0) return false;
  }
  return true;
}

// ------------------------------------------------------------------ renderer

export function createRenderer(canvas, atlas) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' });
  if (!gl) throw new Error('WebGL is not available');

  const terrain = program(gl, TERRAIN_VS, TERRAIN_FS);
  const sky = program(gl, SKY_VS, SKY_FS);
  const sprite = program(gl, SPRITE_VS, SPRITE_FS);
  const line = program(gl, LINE_VS, LINE_FS);

  const atlasTexture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.canvas);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const skyQuad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyQuad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const dynamicBuffer = gl.createBuffer();
  const lineBuffer = gl.createBuffer();
  let world = null;
  const sections = new Map();
  let clouds = null;
  let cloudBuffer = null;
  let cloudCount = 0;
  const uvWhite = atlas.uv(TILE.white);
  const uvGlow = atlas.uv(TILE.glow);

  function sectionBounds(sx, sy, sz) {
    return [[sx * SECTION, sy * SECTION, sz * SECTION], [
      Math.min(WORLD.sx, (sx + 1) * SECTION),
      Math.min(WORLD.sy, (sy + 1) * SECTION),
      Math.min(WORLD.sz, (sz + 1) * SECTION),
    ]];
  }

  function upload(array) {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, array, gl.STATIC_DRAW);
    return buffer;
  }

  function rebuild(worldRef, key) {
    const sx = key % SX;
    const sy = Math.floor(key / SX) % SY;
    const sz = Math.floor(key / (SX * SY));
    const built = buildSection(worldRef, sx * SECTION, sy * SECTION, sz * SECTION);
    const old = sections.get(key);
    if (old) {
      if (old.opaque) gl.deleteBuffer(old.opaque);
      if (old.water) gl.deleteBuffer(old.water);
      if (old.cloud) gl.deleteBuffer(old.cloud);
    }
    sections.set(key, {
      opaque: built.opaque.length ? upload(built.opaque) : null,
      opaqueCount: built.opaque.length / FLOATS_PER_VERTEX,
      water: built.water.length ? upload(built.water) : null,
      waterCount: built.water.length / FLOATS_PER_VERTEX,
      cloud: built.cloud.length ? upload(built.cloud) : null,
      cloudCount: built.cloud.length / FLOATS_PER_VERTEX,
    });
  }

  function setWorld(next) {
    world = next;
    for (const entry of sections.values()) {
      if (entry.opaque) gl.deleteBuffer(entry.opaque);
      if (entry.water) gl.deleteBuffer(entry.water);
      if (entry.cloud) gl.deleteBuffer(entry.cloud);
    }
    sections.clear();
    world.dirty.clear();
    for (let k = 0; k < SX * SY * SZ; k += 1) rebuild(world, k);
  }

  /** A boxy cloud field high over the isles, drifting west to east and wrapping around. */
  function buildClouds() {
    const rnd = createRandom(0xc10d5);
    const data = [];
    const faceLight = [0.9, 0.82, 1, 0.72, 0.88, 0.8];
    const pushQuad = (a, b, c, d, uv, light) => {
      for (const p of [a, b, c, a, c, d]) {
        data.push(p[0], p[1], p[2], uv.u, uv.v, light, 1, 1, 1, 0, 0);
      }
    };
    const uv = atlas.uv(TILE.cloud);
    const cubes = [];
    for (let i = 0; i < 16; i += 1) {
      const cx = -50 + rnd() * 190;
      const cz = -20 + rnd() * 120;
      const cy = 97 + rnd() * 5;
      const w = 5 + rnd() * 11;
      const h = 2 + rnd() * 2;
      const d = 4 + rnd() * 8;
      cubes.push([cx, cy, cz, w, h, d]);
      if (rnd() < 0.6) cubes.push([cx + w * 0.5, cy + h * 0.6, cz + 2, w * 0.6, h * 0.7, d * 0.6]);
    }
    for (const [cx, cy, cz, w, h, d] of cubes) {
      const x0 = cx - w / 2; const x1 = cx + w / 2;
      const y0 = cy - h / 2; const y1 = cy + h / 2;
      const z0 = cz - d / 2; const z1 = cz + d / 2;
      const u0 = uv.u0; const u1 = uv.u1; const v0 = uv.v0; const v1 = uv.v1;
      pushQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], { u: u0, v: v1 }, faceLight[0]);
      pushQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], { u: u0, v: v1 }, faceLight[1]);
      pushQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], { u: u0, v: v1 }, faceLight[2]);
      pushQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], { u: u0, v: v1 }, faceLight[3]);
      pushQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], { u: u0, v: v1 }, faceLight[4]);
      pushQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], { u: u0, v: v1 }, faceLight[5]);
    }
    clouds = new Float32Array(data);
    cloudBuffer = upload(clouds);
    cloudCount = clouds.length / FLOATS_PER_VERTEX;
  }

  function bindTerrain(buffer) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    const stride = FLOATS_PER_VERTEX * 4;
    const attrs = [
      [terrain.attribs.aPos, 3, 0], [terrain.attribs.aUV, 2, 12], [terrain.attribs.aShade, 1, 20],
      [terrain.attribs.aColor, 3, 24], [terrain.attribs.aSway, 1, 36], [terrain.attribs.aGlow, 1, 40],
    ];
    for (const [loc, size, offset] of attrs) {
      if (loc === undefined || loc < 0) continue;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
    }
  }

  function drawTerrainBuffer(buffer, count, waterPass, cull) {
    if (!buffer || !count) return;
    bindTerrain(buffer);
    if (cull) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, count);
  }

  function drawDynamic(array, additive = false) {
    if (!array || array.length === 0) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, array, gl.DYNAMIC_DRAW);
    const stride = 9 * 4;
    const aPos = sprite.attribs.aPos;
    const aUV = sprite.attribs.aUV;
    const aColor = sprite.attribs.aColor;
    gl.enableVertexAttribArray(aPos); gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(aUV); gl.vertexAttribPointer(aUV, 2, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(aColor); gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, stride, 20);
    gl.blendFunc(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, array.length / 9);
  }

  buildClouds();

  function draw(scene) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
    const width = Math.floor(canvas.clientWidth * dpr) || 1280;
    const height = Math.floor(canvas.clientHeight * dpr) || 720;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clearColor(scene.fog[0], scene.fog[1], scene.fog[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    for (const key of world.dirty) rebuild(world, key);
    world.dirty.clear();

    const aspect = canvas.width / Math.max(1, canvas.height);
    const proj = perspective(scene.fov ?? 62, aspect, 0.08, 320);
    const view = lookAt(scene.eye, scene.look, scene.up);
    const vp = multiply(proj, view);
    const planes = frustumPlanes(vp);

    // Sky
    gl.depthMask(false);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyQuad);
    gl.enableVertexAttribArray(sky.attribs.aPos);
    gl.vertexAttribPointer(sky.attribs.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniformMatrix4fv(sky.uniforms.uInvVP, false, invert(vp));
    gl.uniform3fv(sky.uniforms.uSunDir, scene.sunDir);
    gl.uniform3fv(sky.uniforms.uSunColor, scene.sunColor);
    gl.uniform3fv(sky.uniforms.uTop, scene.skyTop);
    gl.uniform3fv(sky.uniforms.uHorizon, scene.skyHorizon);
    gl.uniform3fv(sky.uniforms.uStormColor, COLORS.storm);
    gl.uniform1f(sky.uniforms.uNight, scene.night);
    gl.uniform1f(sky.uniforms.uStorm, scene.storm);
    gl.uniform1f(sky.uniforms.uRainbow, scene.rainbow);
    gl.uniform1f(sky.uniforms.uFlash, scene.flash);
    gl.uniform1f(sky.uniforms.uTime, scene.time);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.useProgram(terrain.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    gl.uniform1i(terrain.uniforms.uTex, 0);
    gl.uniformMatrix4fv(terrain.uniforms.uProj, false, proj);
    gl.uniformMatrix4fv(terrain.uniforms.uView, false, view);
    gl.uniform1f(terrain.uniforms.uTime, scene.time);
    gl.uniform1f(terrain.uniforms.uWind, scene.wind);
    gl.uniform1f(terrain.uniforms.uDay, scene.day);
    gl.uniform1f(terrain.uniforms.uWater, 0);
    gl.uniform1f(terrain.uniforms.uFlash, scene.flash);
    gl.uniform1f(terrain.uniforms.uFogNear, scene.fogNear);
    gl.uniform1f(terrain.uniforms.uFogFar, scene.fogFar);
    gl.uniform3fv(terrain.uniforms.uFog, scene.fog);
    gl.uniform3fv(terrain.uniforms.uSun, scene.sunColor);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);

    const drawClouds = (offset) => {
      gl.uniform1f(terrain.uniforms.uWind, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, cloudBuffer);
      bindTerrain(cloudBuffer);
      // Clouds drift: shift the model sideways by rebuilding their positions is costly, so translate
      // with the camera-space trick below instead (a small shader-free offset via uniform is not
      // available here); instead they are drawn from three offset copies of the same mesh.
      gl.uniformMatrix4fv(terrain.uniforms.uView, false, translateView(view, offset, 0, 0));
      drawTerrainBuffer(cloudBuffer, cloudCount, false, false);
    };
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    const drift = ((scene.time * 1.1) % 160) - 40;
    drawClouds(drift - 160);
    drawClouds(drift);
    drawClouds(drift + 160);
    gl.depthMask(true);
    gl.enable(gl.CULL_FACE);
    gl.uniformMatrix4fv(terrain.uniforms.uView, false, view);
    gl.uniform1f(terrain.uniforms.uWind, scene.wind);

    const camX = scene.eye[0]; const camY = scene.eye[1]; const camZ = scene.eye[2];
    const far2 = scene.drawDistance * scene.drawDistance;
    // Opaque terrain sections
    for (const [key, entry] of sections) {
      if (!entry.opaqueCount) continue;
      const sx = key % SX;
      const sy = Math.floor(key / SX) % SY;
      const sz = Math.floor(key / (SX * SY));
      const [min, max] = sectionBounds(sx, sy, sz);
      const cx = (min[0] + max[0]) / 2 - camX;
      const cy = (min[1] + max[1]) / 2 - camY;
      const cz = (min[2] + max[2]) / 2 - camZ;
      if (cx * cx + cy * cy + cz * cz > far2 * 2.2) continue;
      if (!visible(planes, min, max)) continue;
      drawTerrainBuffer(entry.opaque, entry.opaqueCount, false, true);
    }

    // Creatures and the player, as boxes, uploaded fresh every frame.
    if (scene.entityMesh && scene.entityMesh.length) drawTerrainBufferDynamic(scene.entityMesh, false);

    // Water, blended and without depth writes.
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.uniform1f(terrain.uniforms.uWater, 1);
    gl.disable(gl.CULL_FACE);
    for (const entry of sections.values()) {
      drawTerrainBuffer(entry.water, entry.waterCount, true, false);
    }
    gl.uniform1f(terrain.uniforms.uWater, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    // Selection outline.
    if (scene.selection) {
      const [x, y, z] = scene.selection;
      const e = 0.004;
      const v = [];
      const p = (a, b, c) => v.push(x + a, y + b, z + c);
      const edges = [
        [1, 0, 0, 1, 1, 0], [1, 1, 0, 0, 1, 0], [0, 1, 0, 0, 0, 0], [0, 0, 0, 1, 0, 0],
        [1, 0, 1, 1, 1, 1], [1, 1, 1, 0, 1, 1], [0, 1, 1, 0, 0, 1], [0, 0, 1, 1, 0, 1],
        [1, 0, 0, 1, 0, 1], [1, 1, 0, 1, 1, 1], [0, 1, 0, 0, 1, 1], [0, 0, 0, 0, 0, 1],
      ];
      for (const [ax, ay, az, bx, by, bz] of edges) {
        p(ax - e, ay - e, az - e);
        p(bx + e, by + e, bz + e);
      }
      gl.useProgram(line.p);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(line.attribs.aPos);
      gl.vertexAttribPointer(line.attribs.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.uniformMatrix4fv(line.uniforms.uProj, false, proj);
      gl.uniformMatrix4fv(line.uniforms.uView, false, view);
      gl.uniform4fv(line.uniforms.uColor, new Float32Array([1, 0.98, 0.8, 0.9]));
      gl.drawArrays(gl.LINES, 0, v.length / 3);
      gl.useProgram(terrain.p);
      gl.uniformMatrix4fv(terrain.uniforms.uProj, false, proj);
      gl.uniformMatrix4fv(terrain.uniforms.uView, false, view);
    }

    // Sprites: particles, rain, fireflies, sparks.
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.useProgram(sprite.p);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, atlasTexture);
    gl.uniform1i(sprite.uniforms.uTex, 0);
    gl.uniformMatrix4fv(sprite.uniforms.uProj, false, proj);
    gl.uniformMatrix4fv(sprite.uniforms.uView, false, view);
    drawDynamic(scene.particles, true);
    drawDynamic(scene.softParticles, false);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function drawTerrainBufferDynamic(array, waterPass) {
    gl.bindBuffer(gl.ARRAY_BUFFER, dynamicBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, array, gl.DYNAMIC_DRAW);
    bindTerrain(dynamicBuffer);
    gl.enable(gl.CULL_FACE);
    gl.drawArrays(gl.TRIANGLES, 0, array.length / FLOATS_PER_VERTEX);
  }

  /** Shift the view matrix sideways so a static cloud mesh can be drawn in wrapped copies. */
  function translateView(view, dx, dy, dz) {
    const out = new Float32Array(view);
    // View-space translation of the camera by (dx,dy,dz) is the row-vector form below.
    out[12] = view[12] + (view[0] * dx + view[4] * dy + view[8] * dz);
    out[13] = view[13] + (view[1] * dx + view[5] * dy + view[9] * dz);
    out[14] = view[14] + (view[2] * dx + view[6] * dy + view[10] * dz);
    return out;
  }

  return {
    gl, setWorld, draw, uvWhite, uvGlow, atlas,
    get sectionCount() { return sections.size; },
  };
}

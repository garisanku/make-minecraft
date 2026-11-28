// Turns blocks into triangles: one mesh section at a time, with hidden faces dropped, texture
// tiles picked per face, corner ambient occlusion baked into the vertex shade, and a sway weight for
// foliage so the vertex shader can move leaves and grass in the wind. Water and cloudstone get
// their own buffers so they can be drawn with their own passes.
import { AIR, BLOCKS, CLOUD, LEAVES, WATER, WORLD } from './config.js';

const FLOATS_PER_VERTEX = 11;
const VERTS_PER_QUAD = 4;
const STRIDE = FLOATS_PER_VERTEX * VERTS_PER_QUAD;

const FACE_LIGHT = [0.8, 0.68, 1, 0.46, 0.9, 0.62];

// Each face: outward normal, one corner, and two edge vectors. UVs run along U and up along V.
const FACES = [
  { n: [1, 0, 0], o: [1, 0, 1], u: [0, 0, -1], v: [0, 1, 0], tile: 1, light: FACE_LIGHT[0] },
  { n: [-1, 0, 0], o: [0, 0, 0], u: [0, 0, 1], v: [0, 1, 0], tile: 1, light: FACE_LIGHT[1] },
  { n: [0, 1, 0], o: [0, 1, 1], u: [1, 0, 0], v: [0, 0, -1], tile: 0, light: FACE_LIGHT[2] },
  { n: [0, -1, 0], o: [0, 0, 0], u: [1, 0, 0], v: [0, 0, 1], tile: 2, light: FACE_LIGHT[3] },
  { n: [0, 0, 1], o: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], tile: 1, light: FACE_LIGHT[4] },
  { n: [0, 0, -1], o: [1, 0, 0], u: [-1, 0, 0], v: [0, 1, 0], tile: 1, light: FACE_LIGHT[5] },
];

/** A growable float buffer with the quad emitting helpers the mesher needs. */
class MeshBuilder {
  constructor(capacity = 2048) {
    this.data = new Float32Array(capacity * STRIDE);
    this.length = 0;
  }

  ensure(quads) {
    if (this.length + quads * STRIDE <= this.data.length) return;
    let cap = this.data.length * 2;
    while (cap < this.length + quads * STRIDE) cap *= 2;
    const grown = new Float32Array(cap);
    grown.set(this.data.subarray(0, this.length));
    this.data = grown;
  }

  vertex(x, y, z, u, v, shade, color, sway, glow) {
    const d = this.data;
    let i = this.length;
    d[i] = x; d[i + 1] = y; d[i + 2] = z;
    d[i + 3] = u; d[i + 4] = v;
    d[i + 5] = shade;
    d[i + 6] = color[0]; d[i + 7] = color[1]; d[i + 8] = color[2];
    d[i + 9] = sway; d[i + 10] = glow;
    this.length = i + FLOATS_PER_VERTEX;
  }

  quad(a, b, c, d) {
    this.ensure(1);
    for (const p of [a, b, c, a, c, d]) {
      this.vertex(p.x, p.y, p.z, p.u, p.v, p.shade, p.color, p.sway, p.glow);
    }
  }

  result() {
    return this.data.subarray(0, this.length);
  }
}

const WHITE = [1, 1, 1];

function isOccluder(world, x, y, z) {
  const b = BLOCKS[world.get(x, y, z)];
  return b.opaque;
}

function exposed(world, x, y, z, id) {
  const other = world.get(x, y, z);
  if (other === AIR) return true;
  const b = BLOCKS[other];
  if (b.opaque) return false;
  if (other === id && (id === LEAVES || b.kind === 1)) return false;
  if (other === WATER && id !== WATER) return true;
  if (id === WATER) return other !== WATER && b.kind !== 1;
  return true;
}

/** Build one 16x16x16 section. Returns its opaque, water and cloud vertex arrays. */
export function buildSection(world, ox, oy, oz) {
  const opaque = new MeshBuilder();
  const water = new MeshBuilder();
  const cloud = new MeshBuilder();
  const atlasUV = world.uv;
  const size = 16;

  for (let y = oy; y < oy + size; y += 1) {
    for (let z = oz; z < oz + size; z += 1) {
      for (let x = ox; x < ox + size; x += 1) {
        const id = world.get(x, y, z);
        if (id === AIR) continue;
        const block = BLOCKS[id];
        if (block.kind === 1) {
          emitPlant(opaque, world, x, y, z, id, atlasUV);
          continue;
        }
        if (block.kind === 2) {
          emitLiquid(water, world, x, y, z, id, atlasUV);
          continue;
        }
        const builder = block.kind === 4 ? cloud : opaque;
        emitCube(builder, world, x, y, z, id, atlasUV);
      }
    }
  }
  return { opaque: opaque.result(), water: water.result(), cloud: cloud.result() };
}

function emitCube(builder, world, x, y, z, id, atlasUV) {
  const block = BLOCKS[id];
  const isGlow = block.glow ?? 0;
  const sway = block.foliage ? 0.045 : 0;
  const depth = world.heights[x + z * WORLD.sx];
  // Blocks below the surface fade toward the dark, so caves read as deeper than the meadow.
  const deep = depth > 0 ? Math.max(0.45, 1 - Math.max(0, depth - y) * 0.035) : 1;
  for (const face of FACES) {
    if (!exposed(world, x + face.n[0], y + face.n[1], z + face.n[2], id)) continue;
    const tile = atlasUV(block.tiles[face.tile]);
    const corners = [
      { u: 0, v: 0 }, { u: 1, v: 0 }, { u: 1, v: 1 }, { u: 0, v: 1 },
    ];
    // Ambient occlusion per corner: neighbours along the two face tangents.
    for (const corner of corners) {
      const su = corner.u ? 1 : -1;
      const sv = corner.v ? 1 : -1;
      const bx = x + face.n[0];
      const by = y + face.n[1];
      const bz = z + face.n[2];
      const ux = face.u[0] * su; const uy = face.u[1] * su; const uz = face.u[2] * su;
      const vx = face.v[0] * sv; const vy = face.v[1] * sv; const vz = face.v[2] * sv;
      const s1 = isOccluder(world, bx + ux, by + uy, bz + uz) ? 1 : 0;
      const s2 = isOccluder(world, bx + vx, by + vy, bz + vz) ? 1 : 0;
      const sc = isOccluder(world, bx + ux + vx, by + uy + vy, bz + uz + vz) ? 1 : 0;
      const ao = s1 && s2 ? 0 : 3 - s1 - s2 - sc;
      const shade = face.light * deep * (0.6 + (ao / 3) * 0.4);
      corner.x = x + face.o[0] + face.u[0] * corner.u + face.v[0] * corner.v;
      corner.y = y + face.o[1] + face.u[1] * corner.u + face.v[1] * corner.v;
      corner.z = z + face.o[2] + face.u[2] * corner.u + face.v[2] * corner.v;
      corner.u = tile.u0 + (tile.u1 - tile.u0) * corner.u;
      corner.v = tile.v1 - (tile.v1 - tile.v0) * corner.v;
      corner.shade = shade;
      corner.color = WHITE;
      corner.sway = sway;
      corner.glow = isGlow;
    }
    builder.quad(corners[0], corners[1], corners[2], corners[3]);
  }
}

function emitLiquid(builder, world, x, y, z, id, atlasUV) {
  const block = BLOCKS[id];
  const tile = atlasUV(block.tiles[0]);
  const top = 0.88;
  const above = world.get(x, y + 1, z);
  const shade = 0.95;
  const push = (ax, ay, az, bx, by, bz, cx, cy, cz, dx, dy, dz) => {
    builder.quad(
      { x: ax, y: ay, z: az, u: tile.u0, v: tile.v1, shade, color: WHITE, sway: 0, glow: 0 },
      { x: bx, y: by, z: bz, u: tile.u1, v: tile.v1, shade, color: WHITE, sway: 0, glow: 0 },
      { x: cx, y: cy, z: cz, u: tile.u1, v: tile.v0, shade, color: WHITE, sway: 0, glow: 0 },
      { x: dx, y: dy, z: dz, u: tile.u0, v: tile.v0, shade, color: WHITE, sway: 0, glow: 0 },
    );
  };
  if (above !== WATER) push(x, y + top, z + 1, x + 1, y + top, z + 1, x + 1, y + top, z, x, y + top, z);
  if (exposed(world, x + 1, y, z, WATER)) push(x + 1, y, z + 1, x + 1, y, z, x + 1, y + top, z, x + 1, y + top, z + 1);
  if (exposed(world, x - 1, y, z, WATER)) push(x, y, z, x, y, z + 1, x, y + top, z + 1, x, y + top, z);
  if (exposed(world, x, y, z + 1, WATER)) push(x, y, z + 1, x + 1, y, z + 1, x + 1, y + top, z + 1, x, y + top, z + 1);
  if (exposed(world, x, y, z - 1, WATER)) push(x + 1, y, z, x, y, z, x, y + top, z, x + 1, y + top, z);
}

function emitPlant(builder, world, x, y, z, id, atlasUV) {
  const tile = atlasUV(BLOCKS[id].tiles[0]);
  const sway = 0.16;
  const mid = [
    { x: x + 0.5, y, z: z + 0.5, u: (tile.u0 + tile.u1) / 2, v: tile.v1, shade: 0.95 },
  ];
  const corners = [
    { a: [0.12, 0.12], b: [0.88, 0.88] },
    { a: [0.12, 0.88], b: [0.88, 0.12] },
  ];
  for (const { a, b } of corners) {
    const v = (px, pz, top, u) => ({
      x: x + px, y: y + (top ? 1 : 0), z: z + pz, u, v: top ? tile.v0 : tile.v1,
      shade: 0.95, color: WHITE, sway: top ? sway : 0, glow: 0,
    });
    const p = [
      v(a[0], a[1], false, tile.u0),
      v(b[0], b[1], false, tile.u1),
      v(b[0], b[1], true, tile.u1),
      v(a[0], a[1], true, tile.u0),
    ];
    builder.quad(p[0], p[1], p[2], p[3]);
    // The back face, so a blade reads from both sides.
    builder.quad(p[1], p[0], p[3], p[2]);
  }
}

export { FLOATS_PER_VERTEX };

// The small moving things: chips flying off a struck block, crystal sparks, smoke, drifting leaves,
// rain, meteor streaks and the beacon's light column. Every particle is a camera-facing quad in one
// of two buffers, one additive for glows and one alpha-blended for leaves and dust.
import { BLOCKS, TILE } from './config.js';

const GRAV = 16;

function randRange(a, b) {
  return a + Math.random() * (b - a);
}

export class Particles {
  constructor(atlas) {
    this.list = [];
    this.atlas = atlas;
    this.uvGlow = atlas.uv(TILE.glow);
    this.uvLeaf = atlas.uv(TILE.leaves);
    this.leafTimer = 0;
    this.ambient = true;
  }

  spawn(p) {
    if (this.list.length > 1400) this.list.shift();
    this.list.push(p);
  }

  blockBit(x, y, z, id, color = null, scale = 1) {
    const rgb = color || blockColor(id);
    for (let i = 0; i < 7; i += 1) {
      this.spawn({
        x, y, z,
        vx: randRange(-2.2, 2.2) * scale,
        vy: randRange(1, 4.6) * scale,
        vz: randRange(-2.2, 2.2) * scale,
        life: randRange(0.45, 0.95), max: 1,
        size: randRange(0.07, 0.16) * scale,
        color: [rgb[0], rgb[1], rgb[2], 1],
        kind: 'dust', g: GRAV, rot: Math.random() * 6.28, spin: randRange(-6, 6),
        uv: TILE.white,
      });
    }
  }

  sparkle(x, y, z, type = 'crystal') {
    const tint = type === 'respawn' ? [0.6, 0.9, 1] : type === 'beacon' ? [1, 0.9, 0.55] : [0.72, 0.55, 1];
    for (let i = 0; i < 1 + Math.floor(Math.random() * 3); i += 1) {
      this.spawn({
        x: x + randRange(-0.4, 0.4), y: y + randRange(-0.3, 0.4), z: z + randRange(-0.4, 0.4),
        vx: randRange(-0.7, 0.7), vy: randRange(0.5, 2.2), vz: randRange(-0.7, 0.7),
        life: randRange(0.8, 1.9), max: 2,
        size: randRange(0.05, 0.13),
        color: [tint[0], tint[1], tint[2], 1],
        kind: 'spark', g: -1.2, rot: 0, spin: 0, uv: TILE.glow,
      });
    }
  }

  puff(x, y, z, color = [0.8, 0.8, 0.85]) {
    for (let i = 0; i < 5; i += 1) {
      this.spawn({
        x: x + randRange(-0.2, 0.2), y: y + randRange(0, 0.4), z: z + randRange(-0.2, 0.2),
        vx: randRange(-0.6, 0.6), vy: randRange(0.4, 1.6), vz: randRange(-0.6, 0.6),
        life: randRange(0.6, 1.2), max: 1.2,
        size: randRange(0.12, 0.26), color: [color[0], color[1], color[2], 1],
        kind: 'smoke', g: -0.6, rot: 0, spin: 0, uv: TILE.glow,
      });
    }
  }

  burst(x, y, z, count, color, speed = 4, kind = 'spark') {
    for (let i = 0; i < count; i += 1) {
      this.spawn({
        x, y, z,
        vx: randRange(-speed, speed), vy: randRange(-speed * 0.4, speed), vz: randRange(-speed, speed),
        life: randRange(0.4, 1.4), max: 1.4,
        size: randRange(0.08, 0.2),
        color: [color[0], color[1], color[2], 1],
        kind, g: kind === 'spark' ? 2 : GRAV, rot: 0, spin: 0, uv: kind === 'leaf' ? TILE.leaves : TILE.glow,
      });
    }
  }

  leaf(x, y, z) {
    this.spawn({
      x, y, z,
      vx: randRange(-0.6, 0.6), vy: randRange(-1.1, -0.4), vz: randRange(-0.6, 0.6),
      life: randRange(3.5, 7), max: 7,
      size: randRange(0.1, 0.19),
      color: [randRange(0.55, 0.95), randRange(0.6, 0.9), randRange(0.18, 0.4), 1],
      kind: 'leaf', g: 0.7, rot: Math.random() * 6.28, spin: randRange(-2.5, 2.5),
      uv: TILE.leaves,
    });
  }

  rainDrop(x, y, z) {
    this.spawn({
      x, y, z, vx: -3.5, vy: -19, vz: 1.2,
      life: 0.9, max: 0.9, size: 0.055,
      color: [0.65, 0.78, 0.95, 0.72], kind: 'rain', g: 0, rot: 0, spin: 0, uv: TILE.glow,
    });
  }

  meteor(x, y, z) {
    this.spawn({
      x, y, z, vx: randRange(-9, 9), vy: randRange(-24, -15), vz: randRange(-9, 9),
      life: randRange(1.1, 1.8), max: 1.8, size: 0.16,
      color: [1, 0.62, 0.25, 1], kind: 'meteor', g: 6,
      rot: Math.atan2(randRange(-9, 9), -20), spin: 0, uv: TILE.glow, trail: true,
    });
  }

  update(dt, game) {
    const cam = game.renderCamera;
    const list = this.list;
    this.leafTimer -= dt;
    if (this.ambient && this.leafTimer <= 0) {
      this.leafTimer = 0.22;
      // Leaves drift down from the canopies and from the sky isle's hanging trees.
      const x = cam ? cam[0] + randRange(-22, 22) : 40;
      const z = cam ? cam[2] + randRange(-22, 22) : 40;
      if (Math.random() < 0.55) this.leaf(x, (game.player.pos.y > 50 ? 74 : 34) + randRange(-2, 3), z);
      else this.leaf(x, 26 + randRange(-2, 4), z);
    }
    for (let i = list.length - 1; i >= 0; i -= 1) {
      const p = list[i];
      p.life -= dt;
      if (p.life <= 0) {
        list.splice(i, 1);
        continue;
      }
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += p.spin * dt;
      if (p.kind === 'dust' || p.kind === 'smoke') {
        p.vx *= 1 - dt * 1.6;
        p.vz *= 1 - dt * 1.6;
      }
      if (p.kind === 'leaf') {
        p.vx += Math.sin(p.life * 2.2 + p.z) * dt * 0.7;
        p.vz += Math.cos(p.life * 1.7 + p.x) * dt * 0.7;
      }
      // Chips and dust stop at the ground.
      if (p.kind === 'dust' && game.world.solid(Math.floor(p.x), Math.floor(p.y), Math.floor(p.z))) {
        p.vy = Math.abs(p.vy) * 0.2;
        p.y += 0.05;
      }
    }
  }

  /** Build both sprite buffers for this frame from the camera's right and up vectors. */
  build(right, up) {
    const add = [];
    const soft = [];
    const { uv } = this.atlas;
    for (const p of this.list) {
      const fade = Math.min(1, p.life / Math.min(0.5, p.max));
      let s = p.size;
      let stretched = 1;
      const out = p.kind === 'spark' || p.kind === 'rain' || p.kind === 'meteor' ? add : soft;
      if (p.kind === 'rain') stretched = 5;
      if (p.kind === 'meteor') stretched = 7;
      let rx = right[0];
      let ry = right[1];
      let rz = right[2];
      let ux = up[0];
      let uy = up[1];
      let uz = up[2];
      if (p.rot) {
        const c = Math.cos(p.rot);
        const sn = Math.sin(p.rot);
        const nrx = rx * c + ux * sn;
        const nry = ry * c + uy * sn;
        const nrz = rz * c + uz * sn;
        const nux = ux * c - rx * sn;
        const nuy = uy * c - ry * sn;
        const nuz = uz * c - rz * sn;
        rx = nrx; ry = nry; rz = nrz;
        ux = nux; uy = nuy; uz = nuz;
      }
      s *= p.kind === 'leaf' ? 1 : 1;
      const ax = rx * s; const ay = ry * s; const az = rz * s;
      const bx = ux * s * stretched; const by = uy * s * stretched; const bz = uz * s * stretched;
      const tile = uv(p.uv ?? TILE.glow);
      const alpha = p.kind === 'smoke' ? fade * 0.45 : p.kind === 'rain' ? 0.7 : fade;
      const col = [p.color[0], p.color[1], p.color[2], p.color[3] * alpha];
      const corners = [
        [p.x - ax - bx, p.y - ay - by, p.z - az - bz, tile.u0, tile.v1],
        [p.x + ax - bx, p.y + ay - by, p.z + az - bz, tile.u1, tile.v1],
        [p.x + ax + bx, p.y + ay + by, p.z + az + bz, tile.u1, tile.v0],
        [p.x - ax + bx, p.y - ay + by, p.z - az + bz, tile.u0, tile.v0],
      ];
      for (const idx of [0, 1, 2, 0, 2, 3]) {
        const c = corners[idx];
        out.push(c[0], c[1], c[2], c[3], c[4], col[0], col[1], col[2], col[3]);
      }
      if (p.trail) {
        // A short glowing tail behind meteors and rain streaks.
        p.trail = false;
      }
    }
    return { additive: new Float32Array(add), soft: new Float32Array(soft) };
  }

  clear() {
    this.list.length = 0;
  }
}

function blockColor(id) {
  const b = BLOCKS[id];
  if (!b || !b.tiles) return [0.7, 0.7, 0.72];
  const palette = {
    1: [0.48, 0.72, 0.3], 2: [0.58, 0.4, 0.24], 3: [0.55, 0.56, 0.6], 4: [0.6, 0.62, 0.66],
    5: [0.9, 0.83, 0.62], 7: [0.48, 0.34, 0.2], 8: [0.7, 0.84, 0.3], 9: [0.96, 0.78, 0.26],
    10: [0.4, 0.85, 0.93], 11: [0.72, 0.55, 1], 12: [0.73, 0.52, 0.3], 13: [1, 0.86, 0.5],
    16: [0.4, 0.75, 0.65], 17: [0.5, 0.52, 0.68], 20: [0.62, 0.56, 0.45], 21: [1, 0.85, 0.5],
    22: [0.72, 0.34, 0.26], 23: [0.7, 0.72, 0.78],
  };
  return palette[id] || [0.7, 0.7, 0.72];
}

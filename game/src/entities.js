// Everything that lives: seven lantern-keepers walking the village paths with blocks in their arms,
// grazing mossbacks and skittish pipkins, birds wheeling overhead, fish in the river, butterflies by
// day and fireflies by night, and the player's own avatar with its pickaxe. Each is a handful of
// shaded boxes, rebuilt into one dynamic buffer every frame.
import { BLOCKS, WATER, WORLD } from './config.js';
import { createRandom } from './rng.js';

const FACE_SHADE = [0.82, 0.64, 1, 0.46, 0.9, 0.7];

class BoxWriter {
  constructor(uv) {
    this.data = [];
    this.uv = uv;
  }

  push(x, y, z, u, v, shade, c, glow) {
    this.data.push(x, y, z, u, v, shade, c[0], c[1], c[2], 0, glow);
  }

  /** One quad from four body-local points, each [x,y,z] with a shared colour, placed at `at`. */
  quad(points, uv, shade, color, glow, rot, flipS, yaw, at) {
    const order = [points[0], points[1], points[2], points[0], points[2], points[3]];
    for (const p of order) {
      const [x, y, z] = transform(p, rot, flipS, yaw, at);
      this.push(x, y, z, uv.u, uv.v, shade, color, glow);
    }
  }

  result() {
    return new Float32Array(this.data);
  }
}

/** Rotate a body-local point into the world: limb swing, gravity flip, then facing. */
function transform(p, rot, flipS, yaw, at) {
  let [x, y, z] = p;
  if (rot) {
    const cy = Math.cos(rot.angle);
    const sy = Math.sin(rot.angle);
    const dy = y - rot.py;
    const dz = z - rot.pz;
    y = rot.py + dy * cy - dz * sy;
    z = rot.pz + dy * sy + dz * cy;
  }
  // A half turn about X lays the model on its back: upside-down, with winding intact.
  y *= flipS;
  z *= flipS;
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const wx = x * c - z * s;
  const wz = x * s + z * c;
  return [wx + at.x, y + at.y, wz + at.z];
}

/** One box in body-local coordinates: centre, size, colour, and an optional limb rotation. */
function box(writer, cx, cy, cz, sx, sy, sz, color, opts = {}) {
  const uv = opts.uv || writer.uv;
  const rot = opts.rot || null;
  const flipS = opts.flipS ?? 1;
  const yaw = opts.yaw || 0;
  const at = opts.at || { x: 0, y: 0, z: 0 };
  const glow = opts.glow || 0;
  const x0 = cx - sx / 2; const x1 = cx + sx / 2;
  const y0 = cy - sy / 2; const y1 = cy + sy / 2;
  const z0 = cz - sz / 2; const z1 = cz + sz / 2;
  const q = (a, b, c, d, shade) => writer.quad([a, b, c, d], uv, shade, color, glow, rot, flipS, yaw, at);
  q([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], FACE_SHADE[0]);
  q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], FACE_SHADE[1]);
  q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], FACE_SHADE[2]);
  q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], FACE_SHADE[3]);
  q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], FACE_SHADE[4]);
  q([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], FACE_SHADE[5]);
}

const SKIN = [0.94, 0.76, 0.6];
const ROBES = [[0.24, 0.6, 0.58], [0.68, 0.32, 0.36], [0.5, 0.38, 0.66], [0.86, 0.55, 0.25]];
const HAT = [0.92, 0.78, 0.45];
const ANIMAL = {
  mossback: { body: [0.42, 0.55, 0.3], trim: [0.68, 0.72, 0.45], size: 1.1, head: 0.44 },
  pipkin: { body: [0.87, 0.52, 0.26], trim: [0.98, 0.82, 0.6], size: 0.7, head: 0.32 },
  cloudlamb: { body: [0.92, 0.93, 0.97], trim: [0.68, 0.72, 0.85], size: 0.85, head: 0.34 },
};

const rand = createRandom(0x1a11e5);

function groundSpot(world, tries = 80) {
  for (let i = 0; i < tries; i += 1) {
    const x = 4 + Math.floor(rand() * (WORLD.sx - 8));
    const z = 4 + Math.floor(rand() * (WORLD.sz - 8));
    const h = world.heights[x + z * WORLD.sx];
    if (h < 0) continue;
    const top = world.get(x, h, z);
    const above = world.get(x, h + 1, z);
    const above2 = world.get(x, h + 2, z);
    if ((top === 1 || top === 5) && above === 0 && above2 === 0) return { x: x + 0.5, y: h + 1, z: z + 0.5 };
  }
  return { x: 40.5, y: 24, z: 40.5 };
}

function waterSpot(world) {
  for (let i = 0; i < 300; i += 1) {
    const x = 4 + Math.floor(rand() * (WORLD.sx - 8));
    const z = 4 + Math.floor(rand() * (WORLD.sz - 8));
    for (let y = 26; y > 4; y -= 1) {
      if (world.get(x, y, z) === WATER && world.get(x, y + 1, z) === 0) return { x: x + 0.5, y: y + 0.75, z: z + 0.5 };
    }
  }
  return { x: 40.5, y: 18, z: 40.5 };
}

export class Entities {
  constructor(world) {
    this.world = world;
    this.villagers = [];
    this.animals = [];
    this.birds = [];
    this.fish = [];
    this.flies = [];
    this.butterflies = [];
    this.villagerWaves = 0;

    const paths = world.paths.length ? world.paths : [{ x: world.shrine.x + 0.5, y: world.shrine.y, z: world.shrine.z }];
    for (let i = 0; i < 7; i += 1) {
      const p = paths[Math.floor(rand() * paths.length)];
      this.villagers.push({
        x: p.x, y: p.y, z: p.z, yaw: rand() * 6.28, speed: 0.9 + rand() * 0.7,
        robe: ROBES[i % ROBES.length], legPhase: rand() * 6.28, idle: 0, target: p, wait: 0, wave: 0,
        lantern: world.lanterns[i % Math.max(1, world.lanterns.length)],
        carrying: i % 3 !== 2, name: ['Merra', 'Tobin', 'Sable', 'Ivo', 'Wren', 'Pell', 'Juno'][i],
      });
    }
    const species = ['mossback', 'mossback', 'pipkin', 'pipkin', 'cloudlamb', 'mossback', 'pipkin', 'cloudlamb'];
    for (const kind of species) {
      const p = groundSpot(world);
      this.animals.push({
        kind, x: p.x, y: p.y, z: p.z, yaw: rand() * 6.28, graze: rand() * 6.28,
        speed: kind === 'pipkin' ? 3.4 : 1.3, state: 'graze', target: p, timer: rand() * 4,
      });
    }
    for (let i = 0; i < 9; i += 1) {
      this.birds.push({
        cx: 20 + rand() * 40, cz: 20 + rand() * 40, cy: 44 + rand() * 14,
        radius: 9 + rand() * 12, angle: rand() * 6.28, speed: 0.18 + rand() * 0.2,
        bob: rand() * 6.28, flap: rand() * 6.28,
      });
    }
    for (let i = 0; i < 10; i += 1) {
      const p = waterSpot(world);
      this.fish.push({ x: p.x, y: p.y, z: p.z, angle: rand() * 6.28, speed: 0.7 + rand() * 0.6, phase: rand() * 6.28 });
    }
    for (let i = 0; i < 18; i += 1) {
      const p = groundSpot(world);
      this.butterflies.push({ x: p.x, y: p.y + 0.7, z: p.z, angle: rand() * 6.28, radius: 1 + rand() * 2, speed: 0.6 + rand() * 0.6, phase: rand() * 6.28 });
    }
    for (let i = 0; i < 30; i += 1) {
      const p = groundSpot(world);
      this.flies.push({ x: p.x, y: p.y + 0.8 + rand() * 2.5, z: p.z, angle: rand() * 6.28, radius: 0.6 + rand() * 1.6, speed: 0.25 + rand() * 0.4, phase: rand() * 6.28 });
    }
  }

  /** Walk, graze, flee, circle and flap. Everything is time-driven, so a still frame still moves. */
  update(dt, game) {
    const { player, weather } = game;
    const px = player.pos.x; const pz = player.pos.z;
    const dusk = weather.light < 0.45;
    this.villagerWaves = 0;

    for (const v of this.villagers) {
      const nearPlayer = Math.hypot(v.x - px, v.z - pz) < 4.5;
      if (nearPlayer) {
        v.wave = Math.min(1, v.wave + dt * 5);
        this.villagerWaves += 1;
        v.yaw = Math.atan2(px - v.x, pz - v.z);
      } else {
        v.wave = Math.max(0, v.wave - dt * 3);
      }
      v.wait = Math.max(0, v.wait - dt);
      if (v.wave > 0.5) continue;
      const goal = dusk && v.lantern ? { x: v.lantern.x, y: v.lantern.y, z: v.lantern.z } : v.target;
      const dx = goal.x - v.x;
      const dz = goal.z - v.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.5) {
        if (v.wait <= 0) {
          v.wait = 1.2 + rand() * 3;
          const p = game.world.paths[Math.floor(rand() * game.world.paths.length)];
          v.target = p;
        }
      } else if (v.wait <= 0) {
        const step = Math.min(d, v.speed * dt);
        v.x += (dx / d) * step;
        v.z += (dz / d) * step;
        v.y = this.groundAt(v.x, v.z, v.y);
        v.legPhase += dt * v.speed * 5.5;
        v.yaw = Math.atan2(dx, dz);
      }
    }

    for (const a of this.animals) {
      const dPlayer = Math.hypot(a.x - px, a.z - pz);
      a.timer -= dt;
      if (dPlayer < 5.2) {
        a.state = 'flee';
        const away = Math.atan2(a.x - px, a.z - pz);
        const step = a.speed * dt * 1.6;
        a.x += Math.sin(away) * step;
        a.z += Math.cos(away) * step;
        a.y = this.groundAt(a.x, a.z, a.y);
        a.yaw = away;
        a.graze += dt * 9;
      } else if (a.state === 'flee') {
        a.state = 'graze';
        a.timer = 2;
      } else if (dusk) {
        const lx = game.world.waterfall ? game.world.waterfall.x : 40;
        const lz = game.world.waterfall ? game.world.waterfall.z : 40;
        const dx = lx - a.x; const dz = lz - a.z;
        const d = Math.hypot(dx, dz) || 1;
        a.x += (dx / d) * 0.55 * dt;
        a.z += (dz / d) * 0.55 * dt;
        a.y = this.groundAt(a.x, a.z, a.y);
        a.yaw = Math.atan2(dx, dz);
        a.graze += dt * 2.5;
      } else if (a.timer <= 0) {
        a.timer = 2.5 + rand() * 5;
        a.state = rand() < 0.5 ? 'walk' : 'graze';
        if (a.state === 'walk') a.target = groundSpot(game.world, 12);
      } else if (a.state === 'walk') {
        const dx = a.target.x - a.x; const dz = a.target.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.5) {
          const step = a.speed * 0.5 * dt;
          a.x += (dx / d) * step;
          a.z += (dz / d) * step;
          a.y = this.groundAt(a.x, a.z, a.y);
          a.yaw = Math.atan2(dx, dz);
        } else a.state = 'graze';
        a.graze += dt * 4;
      } else {
        a.graze += dt * 1.2;
      }
    }

    for (const b of this.birds) {
      b.angle += b.speed * dt;
      b.flap += dt * 9;
      b.bob += dt;
    }
    for (const f of this.fish) {
      f.angle += dt * 0.7;
      f.phase += dt * 3;
    }
    for (const b of this.butterflies) {
      b.angle += dt * b.speed;
      b.phase += dt * 7;
    }
    for (const f of this.flies) {
      f.angle += dt * f.speed;
      f.phase += dt * 2.4;
    }
  }

  groundAt(x, z, fallback) {
    const height = this.world.heights[Math.floor(x) + Math.floor(z) * WORLD.sx];
    if (height > 0) return height + 1;
    return fallback;
  }

  /** Build the frame's creature geometry. */
  build(game, uvWhite) {
    const writer = new BoxWriter(uvWhite);
    writer.uv = uvWhite;
    const { player, weather } = game;
    this.drawPlayer(writer, player, game);

    for (const v of this.villagers) {
      const at = { x: v.x, y: v.y, z: v.z };
      const opts = { yaw: v.yaw, at };
      const swing = Math.sin(v.legPhase) * 0.45;
      const wave = v.wave;
      box(writer, -0.14, 0.42, 0, 0.18, 0.85, 0.2, v.robe, { ...opts, rot: { angle: swing, py: 0.85, pz: 0 } });
      box(writer, 0.14, 0.42, 0, 0.18, 0.85, 0.2, v.robe, { ...opts, rot: { angle: -swing, py: 0.85, pz: 0 } });
      box(writer, 0, 1.16, 0, 0.5, 0.72, 0.3, v.robe, opts);
      box(writer, 0, 1.2, 0.03, 0.52, 0.22, 0.33, [0.9, 0.82, 0.6], opts);
      box(writer, 0, 1.7, 0, 0.42, 0.42, 0.4, SKIN, opts);
      box(writer, 0, 1.94, 0, 0.56, 0.12, 0.56, HAT, opts);
      box(writer, 0, 2.03, 0, 0.34, 0.14, 0.34, [0.82, 0.66, 0.34], opts);
      const armAngle = wave > 0.05 ? -2.5 * wave : swing * 0.7;
      const armBob = wave > 0.05 ? Math.sin(game.time * 10) * 0.25 * wave : 0;
      box(writer, -0.33, 1.3, 0, 0.14, 0.62, 0.16, v.robe, { ...opts, rot: { angle: -swing * 0.7, py: 1.5, pz: 0 } });
      box(writer, 0.33, 1.3 + armBob * 0.2, 0, 0.14, 0.62, 0.16, v.robe, { ...opts, rot: { angle: armAngle, py: 1.5, pz: 0 } });
      box(writer, -0.33, 0.97, 0.02, 0.13, 0.14, 0.13, SKIN, opts);
      box(writer, 0.33, 0.97, 0.02, 0.13, 0.14, 0.13, SKIN, opts);
      if (v.carrying) {
        box(writer, 0, 1.16, 0.3, 0.32, 0.32, 0.3, [0.72, 0.52, 0.28], opts);
        box(writer, 0, 1.16, 0.3, 0.34, 0.1, 0.32, [0.9, 0.72, 0.36], opts);
      } else {
        box(writer, 0.36, 1.0, 0.22, 0.16, 0.22, 0.16, [0.32, 0.24, 0.2], opts);
        box(writer, 0.36, 1.11, 0.22, 0.1, 0.1, 0.1, [1, 0.86, 0.5], { ...opts, glow: 1 });
      }
    }

    for (const a of this.animals) this.drawAnimal(writer, a);

    for (const b of this.birds) {
      const x = b.cx + Math.cos(b.angle) * b.radius;
      const z = b.cz + Math.sin(b.angle) * b.radius;
      const y = b.cy + Math.sin(b.bob * 0.7) * 1.4;
      const yaw = Math.atan2(-Math.sin(b.angle), Math.cos(b.angle));
      const flap = Math.sin(b.flap) * 0.7;
      const at = { x, y, z };
      const opts = { yaw, at };
      box(writer, 0, 0, 0, 0.3, 0.24, 0.62, [0.24, 0.28, 0.42], opts);
      box(writer, 0, 0.04, 0.36, 0.18, 0.18, 0.18, [0.82, 0.64, 0.32], opts);
      box(writer, -0.45, 0.05, 0, 0.8, 0.06, 0.4, [0.32, 0.4, 0.6], { ...opts, rot: { angle: flap, py: 0, pz: 0 } });
      box(writer, 0.45, 0.05, 0, 0.8, 0.06, 0.4, [0.32, 0.4, 0.6], { ...opts, rot: { angle: -flap, py: 0, pz: 0 } });
      box(writer, -0.05, 0.12, -0.34, 0.18, 0.05, 0.3, [0.2, 0.24, 0.34], opts);
    }

    for (const f of this.fish) {
      const x = f.x + Math.cos(f.angle + f.phase) * 1.6;
      const z = f.z + Math.sin(f.angle + f.phase) * 1.6;
      const y = f.y + Math.sin(f.phase) * 0.08;
      const opts = { yaw: f.angle + f.phase + Math.PI / 2, at: { x, y, z } };
      box(writer, 0, 0, 0, 0.22, 0.2, 0.52, [0.78, 0.6, 0.28], opts);
      box(writer, 0, 0, -0.34, 0.3, 0.03, 0.24, [0.95, 0.86, 0.6], opts);
    }

    if (weather.light > 0.35) {
      for (const b of this.butterflies) {
        const x = b.x + Math.cos(b.angle) * b.radius;
        const z = b.z + Math.sin(b.angle) * b.radius;
        const y = b.y + Math.sin(b.phase) * 0.5;
        const flap = Math.sin(b.phase) * 0.9;
        const at = { x, y, z };
        const opts = { yaw: b.angle, at };
        box(writer, 0, 0, 0, 0.07, 0.06, 0.18, [0.3, 0.2, 0.15], opts);
        box(writer, -0.12, 0, 0, 0.24, 0.02, 0.2, [1, 0.72, 0.3], { ...opts, rot: { angle: flap, py: 0, pz: 0 } });
        box(writer, 0.12, 0, 0, 0.24, 0.02, 0.2, [1, 0.72, 0.3], { ...opts, rot: { angle: -flap, py: 0, pz: 0 } });
      }
    }

    if (weather.light < 0.5) {
      for (const f of this.flies) {
        const x = f.x + Math.cos(f.angle) * f.radius;
        const z = f.z + Math.sin(f.angle) * f.radius;
        const y = f.y + Math.sin(f.phase) * 0.6;
        box(writer, 0, 0, 0, 0.1, 0.1, 0.1, [1, 0.9, 0.5], { at: { x, y, z }, glow: 1 });
      }
    }

    return writer.result();
  }

  drawAnimal(writer, a) {
    const spec = ANIMAL[a.kind];
    const s = spec.size;
    const graze = a.state === 'graze' ? (Math.sin(a.graze) * 0.5 + 0.5) * 0.7 : 0;
    const opts = { yaw: a.yaw, at: { x: a.x, y: a.y, z: a.z } };
    const legSwing = Math.sin(a.graze) * (a.state === 'walk' || a.state === 'flee' ? 0.5 : 0.06);
    const legLen = 0.5 * s;
    const bodyY = legLen + 0.34 * s;
    for (const [lx, lz] of [[-0.24, -0.34], [0.24, -0.34], [-0.24, 0.34], [0.24, 0.34]]) {
      box(writer, lx * s, legLen / 2, lz * s, 0.16 * s, legLen, 0.16 * s, spec.trim,
        { ...opts, rot: { angle: legSwing * (lz > 0 ? 1 : -1), py: legLen, pz: 0 } });
    }
    box(writer, 0, bodyY, 0, 0.72 * s, 0.6 * s, 1.1 * s, spec.body, opts);
    const headY = bodyY + 0.28 * s - graze * 0.55;
    const headZ = 0.62 * s + graze * 0.28;
    const head = spec.head;
    box(writer, 0, headY, headZ, head, head, head * 1.15, spec.body, opts);
    box(writer, 0, headY + head * 0.42, headZ + head * 0.2, head * 0.9, head * 0.24, head * 0.9, spec.trim, opts);
    box(writer, 0, headY - head * 0.05, headZ + head * 0.62, head * 0.42, head * 0.3, head * 0.3, [0.94, 0.82, 0.7], opts);
    box(writer, -head * 0.38, headY + head * 0.5, headZ, 0.1 * s, 0.26 * s, 0.08 * s, spec.trim, opts);
    box(writer, head * 0.38, headY + head * 0.5, headZ, 0.1 * s, 0.26 * s, 0.08 * s, spec.trim, opts);
    box(writer, 0, bodyY + 0.1 * s, -0.62 * s, 0.12 * s, 0.12 * s, 0.3 * s, spec.trim, opts);
    if (a.kind === 'mossback') {
      for (let i = 0; i < 3; i += 1) {
        box(writer, 0, bodyY + 0.32 * s, (i - 1) * 0.3 * s, 0.5 * s, 0.08 * s, 0.16 * s, [0.55, 0.76, 0.4], opts);
      }
    }
    if (a.kind === 'cloudlamb') {
      for (let i = 0; i < 4; i += 1) {
        box(writer, (i - 1.5) * 0.2 * s, bodyY + 0.36 * s, (i % 2 ? 0.15 : -0.15) * s, 0.34 * s, 0.2 * s, 0.34 * s, [1, 1, 1], opts);
      }
    }
  }

  drawPlayer(writer, player, game) {
    const a = player.avatar();
    const flipS = a.gravity < 0 ? -1 : 1;
    const opts = { yaw: a.yaw, flipS, at: { x: a.x, y: a.y, z: a.z } };
    const swing = Math.sin(a.walk) * 0.6;
    const tunic = [0.16, 0.52, 0.64];
    const pants = [0.25, 0.24, 0.34];
    const boot = [0.36, 0.28, 0.22];
    const skin = [0.93, 0.74, 0.56];
    const hair = [0.28, 0.18, 0.12];
    box(writer, -0.14, 0.42, 0, 0.2, 0.84, 0.22, pants, { ...opts, rot: { angle: swing, py: 0.84, pz: 0 } });
    box(writer, 0.14, 0.42, 0, 0.2, 0.84, 0.22, pants, { ...opts, rot: { angle: -swing, py: 0.84, pz: 0 } });
    box(writer, -0.14, 0.06, 0.04, 0.24, 0.16, 0.3, boot, { ...opts, rot: { angle: swing, py: 0.84, pz: 0 } });
    box(writer, 0.14, 0.06, 0.04, 0.24, 0.16, 0.3, boot, { ...opts, rot: { angle: -swing, py: 0.84, pz: 0 } });
    box(writer, 0, 1.16, 0, 0.56, 0.74, 0.34, tunic, opts);
    box(writer, 0, 0.86, 0, 0.58, 0.12, 0.36, [0.42, 0.3, 0.2], opts);
    box(writer, 0, 1.18, -0.26, 0.4, 0.44, 0.2, [0.5, 0.38, 0.28], opts);
    const armSwing = a.dig ? -1.2 + Math.sin(game.time * 14) * 0.7 : swing * 0.8;
    box(writer, -0.35, 1.3, 0, 0.16, 0.66, 0.18, tunic, { ...opts, rot: { angle: -swing * 0.8, py: 1.6, pz: 0 } });
    box(writer, 0.35, 1.3, 0, 0.16, 0.66, 0.18, tunic, { ...opts, rot: { angle: armSwing, py: 1.6, pz: 0 } });
    box(writer, -0.35, 0.96, 0.02, 0.15, 0.16, 0.15, skin, opts);
    box(writer, 0.35, 0.96, 0.02, 0.15, 0.16, 0.15, skin, opts);
    box(writer, 0, 1.78, 0, 0.44, 0.46, 0.42, skin, opts);
    box(writer, 0, 1.98, -0.02, 0.48, 0.14, 0.46, hair, opts);
    box(writer, 0, 1.76, -0.24, 0.4, 0.3, 0.06, hair, opts);
    // A wooden pick in the right hand: shaft and steel head swing with the arm.
    box(writer, 0.35, 1.25, 0.22, 0.06, 0.06, 0.95, [0.55, 0.4, 0.24], { ...opts, rot: { angle: armSwing, py: 1.6, pz: 0 } });
    box(writer, 0.35, 1.62, 0.62, 0.46, 0.1, 0.16, [0.72, 0.76, 0.82], { ...opts, rot: { angle: armSwing, py: 1.6, pz: 0 } });
    void BLOCKS;
  }
}

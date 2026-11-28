// The isles themselves: a floating low island of meadow, river, caves and a village, and overhead the
// great upside-down sky isle with its hanging trees and crystals. Generation is seeded, and every
// change goes through set() so the renderer knows which mesh sections to rebuild. The sky isle's rim
// erodes on its own schedule, and blocks built past the rim start to crumble.
import {
  AIR, BEACON, BRICK, CLOUD, COBBLE, CRYSTAL, DIAMOND, DIRT, FLOWER, GLOWROCK, GOLD, GRASS,
  LANTERN, LEAVES, LOG, MUSHROOM, PATH, PLANKS, ROOF, SAND, SEA, SECTION, SKY_BASE, SKYROCK,
  SKYMOSS, SOFT, STONE, TUFT, WATER, WORLD, BLOCKS, SKY_BLOCKS,
} from './config.js';
import { createRandom, fbm2, fbm3, noise2, noise3, hash2 } from './rng.js';

const SX = Math.ceil(WORLD.sx / SECTION);
const SY = Math.ceil(WORLD.sy / SECTION);
const SZ = Math.ceil(WORLD.sz / SECTION);
const SKY_ISLE_RADIUS = 23;
const SKY_ISLE_CENTER = { x: 40, z: 38 };
const ERODE_EVERY = 7;
const CRUMBLE_FUSE = 7;

const idx = (x, y, z) => x + WORLD.sx * (y + WORLD.sy * z);

export class World {
  constructor(seed) {
    this.seed = seed;
    this.vox = new Uint8Array(WORLD.sx * WORLD.sy * WORLD.sz);
    this.heights = new Int16Array(WORLD.sx * WORLD.sz);
    this.dirty = new Set();
    this.lanterns = [];
    this.paths = [];
    this.shrine = null;
    this.skyShrine = null;
    this.beacon = null;
    this.spawn = { x: 40, y: 30, z: 46 };
    this.skyRadius = SKY_ISLE_RADIUS;
    this.erosionTimer = ERODE_EVERY;
    this.erosion = 0;
    this.skyRim = [];
    this.crumbs = new Map();
    this.onRemoved = null;
    this.generate();
  }

  sectionKey(sx, sy, sz) {
    return sx + sy * SX + sz * SX * SY;
  }

  mark(x, y, z) {
    const sx0 = Math.floor((x - 1) / SECTION);
    const sx1 = Math.floor((x + 1) / SECTION);
    const sy0 = Math.floor((y - 1) / SECTION);
    const sy1 = Math.floor((y + 1) / SECTION);
    const sz0 = Math.floor((z - 1) / SECTION);
    const sz1 = Math.floor((z + 1) / SECTION);
    for (let sx = Math.max(0, sx0); sx <= Math.min(SX - 1, sx1); sx += 1) {
      for (let sy = Math.max(0, sy0); sy <= Math.min(SY - 1, sy1); sy += 1) {
        for (let sz = Math.max(0, sz0); sz <= Math.min(SZ - 1, sz1); sz += 1) {
          this.dirty.add(this.sectionKey(sx, sy, sz));
        }
      }
    }
  }

  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < WORLD.sx && y < WORLD.sy && z < WORLD.sz;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return AIR;
    return this.vox[idx(x, y, z)];
  }

  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    const i = idx(x, y, z);
    if (this.vox[i] === id) return;
    this.vox[i] = id;
    this.mark(x, y, z);
  }

  solid(x, y, z) {
    return BLOCKS[this.get(x, y, z)].solid;
  }

  /** Remove one block and tell whoever is listening (particles, sound). */
  breakBlock(x, y, z, byPlayer = false) {
    const id = this.get(x, y, z);
    if (id === AIR) return AIR;
    this.set(x, y, z, AIR);
    this.crumbs.delete(idx(x, y, z));
    if (this.onRemoved) this.onRemoved(x, y, z, id, byPlayer);
    return id;
  }

  placeBlock(x, y, z, id) {
    if (this.get(x, y, z) !== AIR) return false;
    this.set(x, y, z, id);
    if (y >= SKY_BASE - 2) {
      const d = Math.hypot(x - SKY_ISLE_CENTER.x, z - SKY_ISLE_CENTER.z);
      if (d > this.skyRadius - 2.2 && SKY_BLOCKS.has(id) === false) this.crumbs.set(idx(x, y, z), CRUMBLE_FUSE);
    }
    return true;
  }

  // ---------------------------------------------------------------------------------------------
  // Generation

  generate() {
    const rnd = createRandom(this.seed);
    const cx = WORLD.sx / 2;
    const cz = WORLD.sz / 2;
    this.village = { x: cx + 8, z: cz - 7, y: 0 };
    const flatY = SEA + 4;

    // 1. The low isle: a heightmap inside a noisy coastline, with an underside that tapers to the rim.
    for (let z = 0; z < WORLD.sz; z += 1) {
      for (let x = 0; x < WORLD.sx; x += 1) {
        const dx = x - cx;
        const dz = z - cz;
        const r = Math.hypot(dx, dz);
        const warp = (fbm2(x * 0.07 + 3, z * 0.07 + 9, this.seed + 21) - 0.5) * 7;
        const edge = 29 + warp - r;
        if (edge <= 0) {
          this.heights[x + z * WORLD.sx] = -1;
          continue;
        }
        const ridge = fbm2(x * 0.055, z * 0.055, this.seed + 2, 5);
        let h = SEA + 3 + (ridge - 0.42) * 17;
        const blend = Math.min(1, edge / 4);
        h = SEA - 3 + (h - (SEA - 3)) * blend;
        const dVillage = Math.hypot(x - this.village.x, z - this.village.z);
        if (dVillage < 10) {
          const t = Math.min(1, (10 - dVillage) / 4);
          h = h + (flatY - h) * t;
        }
        this.heights[x + z * WORLD.sx] = Math.max(3, Math.round(h));
      }
    }

    // 2. A river from the high north side to the south rim, and a lake on the west.
    const river = (z) => cx + Math.sin(z * 0.11 + 0.8) * 9 + (noise2(z * 0.05, 3.3, this.seed + 7) - 0.5) * 6;
    const lake = { x: cx - 12, z: cz + 9, r: 7.5 };
    for (let z = 0; z < WORLD.sz; z += 1) {
      const rx = river(z);
      for (let x = 0; x < WORLD.sx; x += 1) {
        const i = x + z * WORLD.sx;
        if (this.heights[i] < 0) continue;
        const dr = Math.abs(x - rx);
        const dl = Math.hypot(x - lake.x, z - lake.z);
        if (dr < 3.4 || dl < lake.r) {
          const bed = SEA - 2;
          this.heights[i] = Math.min(this.heights[i], bed);
        }
      }
    }
    this.riverX = river;

    // 3. Fill columns, carve caves, then scatter ore.
    for (let z = 0; z < WORLD.sz; z += 1) {
      for (let x = 0; x < WORLD.sx; x += 1) {
        const h = this.heights[x + z * WORLD.sx];
        if (h < 0) continue;
        const r = Math.hypot(x - cx, z - cz);
        const taper = fbm2(x * 0.09 + 5, z * 0.09 + 2, this.seed + 33);
        const bottom = Math.max(1, Math.round(2 + Math.max(0, 1 - r / 31) * 10 + taper * 3));
        const beach = h <= SEA + 2;
        for (let y = bottom; y <= h; y += 1) {
          let id = STONE;
          const depth = h - y;
          if (depth === 0) id = beach ? SAND : GRASS;
          else if (depth < 3) id = beach ? SAND : DIRT;
          else if (depth < 5) id = DIRT;
          if (y > bottom + 1 && y < h - 2) {
            const cave = fbm3(x * 0.09, y * 0.11, z * 0.09, this.seed + 51, 3);
            const tunnel = noise3(x * 0.055, y * 0.07, z * 0.055, this.seed + 77);
            if (cave > 0.66 || tunnel > 0.78) id = AIR;
          }
          this.vox[idx(x, y, z)] = id;
        }
        // Water above a carved bed.
        for (let y = h + 1; y <= SEA; y += 1) {
          if (this.vox[idx(x, y, z)] === AIR) this.vox[idx(x, y, z)] = WATER;
        }
      }
    }

    // 4. Gold and diamond veins in the stone below.
    this.scatterOre(rnd, GOLD, 46, 4, 7);
    this.scatterOre(rnd, DIAMOND, 22, 3, 6);

    // 5. Trees, flowers and grass on the meadow.
    this.plantLowlands(rnd, cx, cz);

    // 6. The village, its paths and lanterns, the flip shrine and the beacon.
    this.buildVillage(rnd, flatY);
    this.buildShrine();
    this.buildBeacon(flatY);

    // 7. A waterfall off the south rim where the river leaves the isle.
    this.buildWaterfall(river);

    // 8. The upside-down sky isle, its hanging trees, crystals and islets.
    this.buildSkyIsle(rnd);

    // 9. Precompute the sky isle's rim, outermost first, for the erosion.
    this.collectSkyRim();

    const sh = this.shrine;
    this.spawn = { x: sh.x + 0.5, y: sh.y + 1, z: sh.z + 4.5 };
  }

  scatterOre(rnd, id, veins, minSize, maxSize) {
    for (let v = 0; v < veins; v += 1) {
      let x = 2 + Math.floor(rnd() * (WORLD.sx - 4));
      let z = 2 + Math.floor(rnd() * (WORLD.sz - 4));
      const h = this.heights[x + z * WORLD.sx];
      if (h < 0) continue;
      let y = 2 + Math.floor(rnd() * Math.max(1, h - 6));
      const size = minSize + Math.floor(rnd() * (maxSize - minSize + 1));
      for (let i = 0; i < size; i += 1) {
        if (this.get(x, y, z) === STONE) this.vox[idx(x, y, z)] = id;
        x += Math.floor(rnd() * 3) - 1;
        y += Math.floor(rnd() * 3) - 1;
        z += Math.floor(rnd() * 3) - 1;
        x = Math.max(1, Math.min(WORLD.sx - 2, x));
        y = Math.max(1, Math.min(WORLD.sy - 2, y));
        z = Math.max(1, Math.min(WORLD.sz - 2, z));
      }
    }
  }

  plantLowlands(rnd, cx, cz) {
    const placed = [];
    for (let attempt = 0; attempt < 900 && placed.length < 46; attempt += 1) {
      const x = 3 + Math.floor(rnd() * (WORLD.sx - 6));
      const z = 3 + Math.floor(rnd() * (WORLD.sz - 6));
      const h = this.heights[x + z * WORLD.sx];
      if (h < 0 || this.get(x, h, z) !== GRASS) continue;
      if (Math.hypot(x - this.village.x, z - this.village.z) < 12) continue;
      if (Math.abs(x - this.riverX(z)) < 5 || Math.hypot(x - cx + 12, z - cz - 9) < 10) continue;
      if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < 4.2)) continue;
      placed.push([x, z]);
      const tall = rnd() < 0.35;
      const trunk = tall ? 6 : 4 + Math.floor(rnd() * 2);
      for (let i = 1; i <= trunk; i += 1) this.set(x, h + i, z, LOG);
      const crownY = h + trunk + 1;
      const rx = tall ? 2.4 : 2.8;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          for (let dz = -3; dz <= 3; dz += 1) {
            const d = (dx * dx + dz * dz) / (rx * rx) + (dy * dy) / 2.6;
            if (d > 1) continue;
            if (d > 0.6 && hash2(x + dx, z + dz + dy * 17, this.seed + 9) < 0.28) continue;
            if (this.get(x + dx, crownY + dy, z + dz) === AIR) this.set(x + dx, crownY + dy, z + dz, LEAVES);
          }
        }
      }
      // A few extra lower boughs make the canopy read as leafy from afar.
      for (let i = 0; i < 4; i += 1) {
        const a = rnd() * Math.PI * 2;
        const rr = 2 + rnd() * 1.4;
        const lx = x + Math.round(Math.cos(a) * rr);
        const lz = z + Math.round(Math.sin(a) * rr);
        this.set(lx, h + trunk, lz, LEAVES);
        this.set(lx, h + trunk - 1, lz, LEAVES);
      }
    }
    // Ground cover: blooms, wind grass, puffcaps.
    for (let i = 0; i < 2200; i += 1) {
      const x = 2 + Math.floor(rnd() * (WORLD.sx - 4));
      const z = 2 + Math.floor(rnd() * (WORLD.sz - 4));
      const h = this.heights[x + z * WORLD.sx];
      if (h < 0) continue;
      if (this.get(x, h, z) !== GRASS || this.get(x, h + 1, z) !== AIR) continue;
      const r = rnd();
      const near = Math.hypot(x - this.village.x, z - this.village.z) < 11;
      if (r < 0.16) this.set(x, h + 1, z, FLOWER);
      else if (r < 0.7) this.set(x, h + 1, z, TUFT);
      else if (r < 0.73 && !near) this.set(x, h + 1, z, MUSHROOM);
    }
  }

  buildVillage(rnd, flatY) {
    const { x: vx, z: vz } = this.village;
    this.village.y = flatY;
    // A ring path and spokes: gravel that reads as a village from the air.
    const pathAt = (x, z) => {
      const d = Math.hypot(x - vx, z - vz);
      const ring = Math.abs(d - 5.5) < 1.1;
      const spoke = (Math.abs(x - vx) < 1 && Math.abs(z - vz) < 8) || (Math.abs(z - vz) < 1 && Math.abs(x - vx) < 8);
      return ring || spoke;
    };
    for (let z = vz - 10; z <= vz + 10; z += 1) {
      for (let x = vx - 10; x <= vx + 10; x += 1) {
        if (!this.inBounds(x, flatY, z) || this.get(x, flatY, z) === AIR) continue;
        if (pathAt(x, z)) {
          this.set(x, flatY, z, PATH);
          this.set(x, flatY + 1, z, AIR);
          this.set(x, flatY + 2, z, AIR);
          this.paths.push({ x: x + 0.5, y: flatY + 1, z: z + 0.5 });
        }
      }
    }
    if (this.paths.length > 400) {
      const stride = Math.ceil(this.paths.length / 400);
      this.paths = this.paths.filter((_, i) => i % stride === 0);
    }
    // Five cottages around the ring, each with walls, a door and a stepped terracotta roof.
    const cottages = [
      [vx - 8, vz - 3, 1], [vx + 5, vz - 8, 0], [vx + 7, vz + 4, 1],
      [vx - 4, vz + 7, 0], [vx - 7, vz + 6, 1],
    ];
    for (const [hx, hz, rot] of cottages) {
      const w = 5;
      const d = 4;
      const floor = flatY;
      for (let dz = 0; dz < d; dz += 1) {
        for (let dx = 0; dx < w; dx += 1) {
          const x = hx + dx;
          const z = hz + dz;
          const edge = dx === 0 || dz === 0 || dx === w - 1 || dz === d - 1;
          this.set(x, floor, z, PLANKS);
          if (edge) {
            const door = (rot === 1 ? dz === 0 && dx === 2 : dx === 0 && dz === 2);
            if (!door) {
              for (let y = 1; y <= 3; y += 1) this.set(x, floor + y, z, y === 2 ? LANTERN : PLANKS);
            } else {
              for (let y = 1; y <= 2; y += 1) this.set(x, floor + y, z, AIR);
            }
          }
        }
      }
      // Roof: two stepped slabs of terracotta over a gable.
      for (let dz = -1; dz <= d; dz += 1) {
        for (let dx = -1; dx <= w; dx += 1) {
          const x = hx + dx;
          const z = hz + dz;
          this.set(x, floor + 4, z, ROOF);
          if (dx >= 1 && dx <= w - 2) this.set(x, floor + 5, z, ROOF);
        }
      }
      for (let dx = 1; dx <= w - 2; dx += 1) this.set(hx + dx, floor + 6, hz + 1, ROOF);
      for (let y = 1; y <= 5; y += 1) {
        this.set(hx + 2, floor + y, hz, AIR);
      }
      // A lantern post at one corner.
      this.addLantern(hx - 1, floor, hz - 1);
    }
    // Lantern posts along the ring.
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * Math.PI * 2;
      const lx = Math.round(vx + Math.cos(a) * 7.5);
      const lz = Math.round(vz + Math.sin(a) * 7.5);
      this.addLantern(lx, flatY, lz);
    }
  }

  addLantern(x, floor, z) {
    const top = floor + 3;
    for (let y = floor + 1; y < top; y += 1) this.set(x, y, z, LOG);
    this.set(x, top, z, LANTERN);
    this.lanterns.push({ x: x + 0.5, y: top, z: z + 0.5 });
    // Clear space so the lamp reads against the sky.
    for (let dy = 1; dy <= 3; dy += 1) {
      this.set(x + 1, floor + dy, z, AIR);
    }
  }

  buildShrine() {
    const x = Math.round(this.village.x - 2);
    const z = Math.round(this.village.z + 1);
    const y = this.village.y;
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        this.set(x + dx, y, z + dz, BRICK);
        for (let dy = 1; dy <= 5; dy += 1) this.set(x + dx, y + dy, z + dz, AIR);
      }
    }
    for (const sx of [-2, 2]) {
      for (let dy = 1; dy <= 4; dy += 1) this.set(x + sx, y + dy, z, COBBLE);
    }
    for (let dx = -2; dx <= 2; dx += 1) this.set(x + dx, y + 5, z, COBBLE);
    this.set(x, y + 4, z, CRYSTAL);
    this.set(x, y + 3, z, CRYSTAL);
    this.set(x, y + 1, z, GLOWROCK);
    this.shrine = { x, y: y + 1, z };
  }

  buildBeacon(flatY) {
    const x = Math.round(this.village.x + 2);
    const z = Math.round(this.village.z - 9);
    const y = flatY;
    for (let dz = -1; dz <= 1; dz += 1) {
      for (let dx = -1; dx <= 1; dx += 1) this.set(x + dx, y, z + dz, BRICK);
    }
    for (let dy = 1; dy <= 3; dy += 1) this.set(x, y + dy, z, BRICK);
    this.set(x, y + 4, z, BEACON);
    this.beacon = { x, y: y + 4, z };
  }

  buildWaterfall(river) {
    // Where the river meets the south coast, water sheets off the island into the void.
    let z = WORLD.sz - 4;
    let x = Math.round(river(z));
    for (let i = 0; i < 12; i += 1) {
      if (this.heights[x + z * WORLD.sx] >= 0) break;
      z -= 1;
    }
    for (let y = SEA - 1; y > -2; y -= 1) {
      this.set(x, y, z, WATER);
      this.set(x + 1, y, z, WATER);
    }
    this.waterfall = { x: x + 0.5, y: SEA, z };
  }

  buildSkyIsle(rnd) {
    const cx = SKY_ISLE_CENTER.x;
    const cz = SKY_ISLE_CENTER.z;
    for (let z = 0; z < WORLD.sz; z += 1) {
      for (let x = 0; x < WORLD.sx; x += 1) {
        const r = Math.hypot(x - cx, z - cz);
        const warp = (fbm2(x * 0.09 + 17, z * 0.09 + 4, this.seed + 61) - 0.5) * 5;
        const edge = SKY_ISLE_RADIUS + warp - r;
        if (edge <= 0) continue;
        const thickness = Math.round(3 + Math.max(0, edge / 6) ** 0.8 * 8 + fbm2(x * 0.12, z * 0.12, this.seed + 71) * 5);
        for (let y = SKY_BASE; y < SKY_BASE + thickness; y += 1) {
          const cavity = fbm3(x * 0.1, y * 0.13, z * 0.1, this.seed + 83, 2);
          let id = y === SKY_BASE ? SKYMOSS : SKYROCK;
          if (y > SKY_BASE + 1 && cavity > 0.62) id = AIR;
          this.vox[idx(x, y, z)] = id;
        }
        // Hanging growth under the rim.
        if (rnd() < 0.3 && edge < 6) {
          const len = 2 + Math.floor(rnd() * 4);
          for (let i = 1; i <= len; i += 1) this.set(x, SKY_BASE - i, z, i === len ? TUFT : LEAVES);
        }
      }
    }
    // Crystals threaded through the sky rock, mostly near the rim where they read from below.
    let placed = 0;
    for (let attempt = 0; attempt < 900 && placed < 26; attempt += 1) {
      const a = rnd() * Math.PI * 2;
      const rr = (0.25 + rnd() * 0.7) * SKY_ISLE_RADIUS;
      const x = Math.round(cx + Math.cos(a) * rr);
      const z = Math.round(cz + Math.sin(a) * rr);
      const y = SKY_BASE + 1 + Math.floor(rnd() * 6);
      if (this.get(x, y, z) !== SKYROCK) continue;
      for (let i = 0; i < 3; i += 1) {
        if (this.get(x + i, y, z) === SKYROCK) this.set(x + i, y, z, CRYSTAL);
        if (this.get(x, y + i, z) === SKYROCK) this.set(x, y + i, z, CRYSTAL);
      }
      placed += 1;
    }
    // Hanging trees: trunks grow downward from the moss.
    const treeCount = 7;
    for (let t = 0; t < treeCount; t += 1) {
      const a = (t / treeCount) * Math.PI * 2 + rnd() * 0.5;
      const rr = 7 + rnd() * 10;
      const x = Math.round(cx + Math.cos(a) * rr);
      const z = Math.round(cz + Math.sin(a) * rr);
      if (this.get(x, SKY_BASE, z) !== SKYMOSS) continue;
      const len = 4 + Math.floor(rnd() * 3);
      for (let i = 1; i <= len; i += 1) this.set(x, SKY_BASE - i, z, LOG);
      const cy = SKY_BASE - len - 1;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          for (let dz = -3; dz <= 3; dz += 1) {
            if ((dx * dx + dz * dz) / 8 + (dy * dy) / 3 > 1) continue;
            if (hash2(x + dx * 3, z + dz * 3 + dy * 11, this.seed + 99) < 0.2) continue;
            if (this.get(x + dx, cy + dy, z + dz) === AIR) this.set(x + dx, cy + dy, z + dz, LEAVES);
          }
        }
      }
    }
    // The sky shrine, hanging under the middle of the isle.
    const sx = Math.round(cx - 3);
    const sz = Math.round(cz + 2);
    for (let dz = -2; dz <= 2; dz += 1) {
      for (let dx = -2; dx <= 2; dx += 1) {
        this.set(sx + dx, SKY_BASE - 1, sz + dz, BRICK);
        for (let dy = 0; dy < 5; dy += 1) this.set(sx + dx, SKY_BASE - 2 - dy, sz + dz, AIR);
      }
    }
    for (const ox of [-2, 2]) {
      for (let dy = 1; dy <= 4; dy += 1) this.set(sx + ox, SKY_BASE - 1 - dy, sz, COBBLE);
    }
    for (let dx = -2; dx <= 2; dx += 1) this.set(sx + dx, SKY_BASE - 6, sz, COBBLE);
    this.set(sx, SKY_BASE - 2, sz, CRYSTAL);
    this.set(sx, SKY_BASE - 5, sz, CRYSTAL);
    this.skyShrine = { x: sx, y: SKY_BASE - 1, z: sz };

    // Satellite islets: little sky rocks with crystals, so the air is not empty.
    const islets = [[-30, 8, 6], [24, -26, 5], [-8, -30, 4.5], [31, 22, 4]];
    for (const [ox, oz, rr] of islets) {
      const ix = Math.round(cx + ox);
      const iz = Math.round(cz + oz);
      const iy = SKY_BASE + 8 + Math.round(rnd() * 8);
      for (let dz = -6; dz <= 6; dz += 1) {
        for (let dx = -6; dx <= 6; dx += 1) {
          const d = Math.hypot(dx, dz);
          if (d > rr) continue;
          const th = Math.round(2 + (1 - d / rr) * 4);
          for (let y = 0; y < th; y += 1) this.set(ix + dx, iy + y, iz + dz, y === 0 ? (d > rr - 2 ? CRYSTAL : SKYMOSS) : SKYROCK);
        }
      }
      for (let y = 1; y <= 3; y += 1) this.set(ix, iy - y, iz, LOG);
      for (let i = 0; i < 5; i += 1) this.set(ix - 2 + i, iy - 4, iz, LEAVES);
    }
  }

  collectSkyRim() {
    const cx = SKY_ISLE_CENTER.x;
    const cz = SKY_ISLE_CENTER.z;
    const rim = [];
    for (let y = SKY_BASE - 1; y < WORLD.sy; y += 1) {
      for (let z = 1; z < WORLD.sz - 1; z += 1) {
        for (let x = 1; x < WORLD.sx - 1; x += 1) {
          const id = this.get(x, y, z);
          if (!SKY_BLOCKS.has(id)) continue;
          const exposed = this.get(x + 1, y, z) === AIR || this.get(x - 1, y, z) === AIR
            || this.get(x, y, z + 1) === AIR || this.get(x, y, z - 1) === AIR
            || this.get(x, y + 1, z) === AIR || this.get(x, y - 1, z) === AIR;
          if (!exposed) continue;
          const d = Math.hypot(x - cx, z - cz);
          rim.push({ x, y, z, d });
        }
      }
    }
    rim.sort((a, b) => b.d - a.d);
    this.skyRim = rim;
  }

  // ---------------------------------------------------------------------------------------------

  /** The sky isle's rim falls away on a timer; blocks built past it crumble a few seconds later. */
  update(dt) {
    this.erosionTimer -= dt;
    if (this.erosionTimer <= 0) {
      this.erosionTimer = ERODE_EVERY;
      this.erosion += 1;
      this.skyRadius = Math.max(14, SKY_ISLE_RADIUS - this.erosion * 0.6);
      const gone = [];
      for (const p of this.skyRim) {
        if (p.d <= this.skyRadius) break;
        if (this.get(p.x, p.y, p.z) !== AIR && SKY_BLOCKS.has(this.get(p.x, p.y, p.z))) {
          gone.push(p);
          this.breakBlock(p.x, p.y, p.z, false);
        }
      }
      if (gone.length) {
        const cx = SKY_ISLE_CENTER.x;
        const cz = SKY_ISLE_CENTER.z;
        for (const p of gone) {
          const a = Math.atan2(p.z - cz, p.x - cx);
          if (this.onRemoved) this.onRemoved(p.x, p.y, p.z, SKYROCK, false, { debris: true, angle: a });
        }
      }
    }
    for (const [key, fuse] of this.crumbs) {
      const left = fuse - dt;
      if (left > 0) {
        this.crumbs.set(key, left);
        continue;
      }
      this.crumbs.delete(key);
      const x = key % WORLD.sx;
      const y = Math.floor(key / WORLD.sx) % WORLD.sy;
      const z = Math.floor(key / (WORLD.sx * WORLD.sy));
      if (this.get(x, y, z) !== AIR) this.breakBlock(x, y, z, false);
    }
  }

  /** Every sky crystal still in the rock, for the minimap of sparks and the HUD count. */
  countCrystalsLeft() {
    let n = 0;
    for (let i = 0; i < this.vox.length; i += 1) if (this.vox[i] === CRYSTAL) n += 1;
    return n;
  }

  /** Sky-crystal sparks: a handful of marked positions near the player for the renderer. */
  sparklePoints(out, px, pz, limit = 24) {
    const cx = SKY_ISLE_CENTER.x;
    const cz = SKY_ISLE_CENTER.z;
    for (let i = 0; i < this.skyRim.length && out.length < limit; i += 7) {
      const p = this.skyRim[i];
      if (this.get(p.x, p.y, p.z) !== CRYSTAL) continue;
      out.push({ x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 });
    }
    return out;
  }

  isSoft(id) {
    return SOFT.has(id);
  }

  isSkyBlock(id) {
    return SKY_BLOCKS.has(id);
  }

  /** In world-space: is this cell inside the sky isle's footprint? */
  underSky(x, z) {
    return Math.hypot(x - SKY_ISLE_CENTER.x, z - SKY_ISLE_CENTER.z) < SKY_ISLE_RADIUS + 4;
  }

  isLantern(id) {
    return id === LANTERN;
  }

  get skyCenterX() { return SKY_ISLE_CENTER.x; }

  get skyCenterZ() { return SKY_ISLE_CENTER.z; }
}

export { SKY_ISLE_CENTER, SKY_ISLE_RADIUS, SX, SY, SZ };

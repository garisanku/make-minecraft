// The game's own art: every block texture is painted here at 16x16 pixels into one atlas, from a
// seeded stream, so the whole look is generated and nothing is loaded from disk. Tiles are indexed
// by TILE in config.js.
import { TILE } from './config.js';
import { createRandom } from './rng.js';

const SIZE = 16;
const COLS = 8;
const TILE_TEXELS = 16;

function rgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function css([r, g, b], a = 1) {
  return `rgba(${r | 0},${g | 0},${b | 0},${a})`;
}

/** A paint brush for one 16x16 tile: base fill, dithering and pixel plotting in tile space. */
function brush(ctx, ox, oy, random) {
  return {
    ctx,
    random,
    dot(x, y, color, alpha = 1) {
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
      ctx.fillStyle = css(color, alpha);
      ctx.fillRect(ox + x, oy + y, 1, 1);
    },
    rect(x, y, w, h, color, alpha = 1) {
      ctx.fillStyle = css(color, alpha);
      ctx.fillRect(ox + x, oy + y, w, h);
    },
    /** Cover the tile in one colour, then dither it with two neighbours for a hand-painted grain. */
    grain(base, light, dark, strength = 0.3) {
      for (let y = 0; y < SIZE; y += 1) {
        for (let x = 0; x < SIZE; x += 1) {
          const n = random();
          let c = base;
          if (n < strength * 0.5) c = mix(base, dark, 0.35 + random() * 0.4);
          else if (n > 1 - strength * 0.5) c = mix(base, light, 0.35 + random() * 0.5);
          else c = mix(base, dark, random() * 0.12);
          this.dot(x, y, c);
        }
      }
    },
    speckle(color, count, alpha = 1, size = 1) {
      for (let i = 0; i < count; i += 1) {
        const x = Math.floor(random() * SIZE);
        const y = Math.floor(random() * SIZE);
        if (size === 1) this.dot(x, y, color, alpha);
        else this.rect(x, y, size, size, color, alpha);
      }
    },
  };
}

const PAL = {
  grassTop: rgb('#6cae43'), grassLight: rgb('#8fd05a'), grassDark: rgb('#437a2c'),
  dirt: rgb('#8a5c38'), dirtLight: rgb('#a8764b'), dirtDark: rgb('#654028'),
  stone: rgb('#8b8d97'), stoneLight: rgb('#b3b6bf'), stoneDark: rgb('#5f616b'),
  sand: rgb('#e4cf96'), sandLight: rgb('#f5e6b8'), sandDark: rgb('#bfa26b'),
  water: rgb('#3f8fd4'), waterLight: rgb('#6fc0e8'), waterDark: rgb('#2c6aa8'),
  bark: rgb('#7a5133'), barkLight: rgb('#96683f'), barkDark: rgb('#54351f'),
  leaf: rgb('#a7cf4a'), leafLight: rgb('#cbe66a'), leafDark: rgb('#587f28'),
  gold: rgb('#f5c542'), goldLight: rgb('#fff0a8'), goldDark: rgb('#b4871c'),
  azure: rgb('#54d8e8'), azureLight: rgb('#c8fbff'), azureDark: rgb('#1d94b5'),
  crystal: rgb('#b58cff'), crystalLight: rgb('#ecdcff'), crystalDark: rgb('#6d47c9'),
  plank: rgb('#b9824c'), plankLight: rgb('#d8a169'), plankDark: rgb('#8b5c32'),
  cloud: rgb('#eef4fb'), cloudLight: rgb('#ffffff'), cloudDark: rgb('#c3d4e8'),
  skyMoss: rgb('#4f9f8e'), skyMossLight: rgb('#79c9ae'), skyMossDark: rgb('#2f6d64'),
  skyRock: rgb('#6a6c8f'), skyRockLight: rgb('#8e91b7'), skyRockDark: rgb('#464763'),
  brick: rgb('#9ca0ad'), brickLight: rgb('#c3c7d1'), brickDark: rgb('#6c707c'),
  roof: rgb('#b5533c'), roofLight: rgb('#d1715a'), roofDark: rgb('#7f3427'),
  path: rgb('#9a8c74'), pathLight: rgb('#c0b296'), pathDark: rgb('#6f6350'),
  glow: rgb('#ffd98a'), glowLight: rgb('#fff6cf'), glowDark: rgb('#c7942f'),
};

function paintTile(idx, ctx, ox, oy, random) {
  const p = brush(ctx, ox, oy, random);
  switch (idx) {
    case TILE.grassTop: {
      p.grain(PAL.grassTop, PAL.grassLight, PAL.grassDark, 0.62);
      for (let i = 0; i < 22; i += 1) {
        const x = Math.floor(random() * 16);
        const y = Math.floor(random() * 16);
        p.dot(x, y, PAL.grassLight, 0.85);
        p.dot(x, y - 1, PAL.grassDark, 0.45);
      }
      break;
    }
    case TILE.grassSide: {
      p.grain(PAL.dirt, PAL.dirtLight, PAL.dirtDark, 0.5);
      for (let x = 0; x < 16; x += 1) {
        const depth = 3 + Math.floor(random() * 3);
        for (let y = 0; y < depth; y += 1) p.dot(x, y, y === 0 ? PAL.grassLight : PAL.grassTop);
        p.dot(x, depth, PAL.grassDark, 0.7);
      }
      break;
    }
    case TILE.dirt:
      p.grain(PAL.dirt, PAL.dirtLight, PAL.dirtDark, 0.65);
      p.speckle(PAL.dirtDark, 5, 1, 2);
      break;
    case TILE.stone: {
      p.grain(PAL.stone, PAL.stoneLight, PAL.stoneDark, 0.4);
      let x = Math.floor(random() * 12) + 2;
      let y = 1;
      for (; y < 14; y += 1) {
        p.dot(x, y, PAL.stoneDark, 0.75);
        if (random() < 0.28) x += random() < 0.5 ? -1 : 1;
      }
      break;
    }
    case TILE.cobble: {
      p.grain(PAL.stoneDark, PAL.stone, PAL.stoneDark, 0.25);
      const cells = [[0, 0, 7, 6], [8, 0, 7, 4], [0, 7, 4, 8], [5, 5, 6, 4], [5, 10, 5, 6], [11, 9, 5, 7], [12, 5, 4, 3]];
      for (const [x, y, w, h] of cells) {
        p.rect(x + 1, y + 1, w - 1, h - 1, PAL.stone);
        for (let i = 0; i < w * h * 0.5; i += 1) {
          p.dot(x + 1 + Math.floor(random() * (w - 1)), y + 1 + Math.floor(random() * (h - 1)),
            random() < 0.5 ? PAL.stoneLight : PAL.stoneDark, 0.5);
        }
      }
      break;
    }
    case TILE.sand:
      p.grain(PAL.sand, PAL.sandLight, PAL.sandDark, 0.5);
      for (let i = 0; i < 6; i += 1) p.dot(Math.floor(random() * 16), Math.floor(random() * 16), PAL.sandLight, 0.9);
      break;
    case TILE.water: {
      p.grain(PAL.water, PAL.waterLight, PAL.waterDark, 0.35);
      for (let y = 0; y < 16; y += 4) {
        for (let x = 0; x < 16; x += 1) {
          if ((x + y) % 5 === 0) p.dot(x, y + 1, PAL.waterLight, 0.5);
        }
      }
      break;
    }
    case TILE.logSide:
      p.grain(PAL.bark, PAL.barkLight, PAL.barkDark, 0.55);
      for (let x = 0; x < 16; x += 3) p.rect(x, 0, 1, 16, PAL.barkDark, 0.5);
      p.speckle(PAL.barkLight, 8, 0.5);
      break;
    case TILE.logTop: {
      p.grain(PAL.bark, PAL.barkLight, PAL.barkDark, 0.4);
      const center = [7.5, 7.5];
      for (let y = 0; y < 16; y += 1) {
        for (let x = 0; x < 16; x += 1) {
          const d = Math.hypot(x - center[0], y - center[1]);
          const ring = Math.sin(d * 1.5) * 0.5 + 0.5;
          if (Math.floor(d) % 2 === 0) p.dot(x, y, mix(PAL.barkLight, PAL.bark, ring), 0.85);
          if (d > 7.1) p.dot(x, y, PAL.barkDark);
        }
      }
      break;
    }
    case TILE.leaves: {
      for (let y = 0; y < 16; y += 1) {
        for (let x = 0; x < 16; x += 1) {
          const n = random();
          if (n < 0.12) continue;
          const c = n < 0.3 ? PAL.leafDark : n > 0.8 ? PAL.leafLight : PAL.leaf;
          p.dot(x, y, mix(c, PAL.leafDark, random() * 0.35), 0.95);
        }
      }
      for (let i = 0; i < 10; i += 1) {
        p.dot(Math.floor(random() * 16), Math.floor(random() * 16), PAL.leafLight, 0.9);
      }
      break;
    }
    case TILE.gold: {
      p.grain(PAL.stone, PAL.stoneLight, PAL.stoneDark, 0.4);
      for (let i = 0; i < 5; i += 1) {
        const x = 1 + Math.floor(random() * 12);
        const y = 1 + Math.floor(random() * 12);
        p.rect(x, y, 2, 2, PAL.gold);
        p.dot(x, y, PAL.goldLight);
        p.dot(x + 1, y + 1, PAL.goldDark);
      }
      break;
    }
    case TILE.diamond: {
      p.grain(PAL.stone, PAL.stoneLight, PAL.stoneDark, 0.4);
      const spots = [[3, 4], [9, 2], [6, 9], [11, 10]];
      for (const [x, y] of spots) {
        p.rect(x, y, 2, 2, PAL.azure);
        p.dot(x, y, PAL.azureLight);
        p.rect(x, y + 2, 2, 1, PAL.azureDark, 0.8);
      }
      break;
    }
    case TILE.crystal: {
      p.grain(PAL.crystalDark, PAL.crystal, PAL.crystalDark, 0.3);
      for (const [x, y, h] of [[2, 2, 9], [7, 1, 12], [12, 4, 8]]) {
        for (let i = 0; i < h; i += 1) {
          p.dot(x, y + i, mix(PAL.crystal, PAL.crystalLight, i / h));
          p.dot(x + 1, y + i, PAL.crystal, 0.85);
          p.dot(x + 2, y + i, PAL.crystalDark, 0.7);
        }
        p.dot(x + 1, y - 1, PAL.crystalLight);
      }
      p.speckle(PAL.crystalLight, 6, 0.85);
      break;
    }
    case TILE.planks: {
      p.grain(PAL.plank, PAL.plankLight, PAL.plankDark, 0.4);
      for (let y = 0; y < 16; y += 5) p.rect(0, y, 16, 1, PAL.plankDark, 0.9);
      for (let y = 0; y < 16; y += 5) p.dot(3 + Math.floor(random() * 8), y + 2, PAL.plankDark, 0.8);
      break;
    }
    case TILE.lantern: {
      p.grain(PAL.stoneDark, PAL.stone, PAL.stoneDark, 0.3);
      p.rect(2, 2, 12, 12, PAL.barkDark);
      p.rect(3, 3, 10, 10, PAL.glow);
      p.rect(5, 5, 6, 6, PAL.glowLight);
      p.rect(1, 0, 14, 2, PAL.stoneDark);
      p.rect(1, 14, 14, 2, PAL.stoneDark);
      p.speckle(PAL.glowLight, 8, 0.7);
      break;
    }
    case TILE.cloud:
      p.grain(PAL.cloud, PAL.cloudLight, PAL.cloudDark, 0.5);
      p.rect(0, 0, 16, 3, PAL.cloudLight, 0.6);
      break;
    case TILE.beacon: {
      p.grain(PAL.brick, PAL.brickLight, PAL.brickDark, 0.35);
      p.rect(4, 2, 8, 12, PAL.azureDark);
      p.rect(5, 3, 6, 10, PAL.azure);
      p.rect(7, 4, 2, 8, PAL.azureLight);
      break;
    }
    case TILE.skyMoss:
      p.grain(PAL.skyMoss, PAL.skyMossLight, PAL.skyMossDark, 0.65);
      p.speckle(PAL.skyMossLight, 10, 0.8);
      break;
    case TILE.skyRock: {
      p.grain(PAL.skyRock, PAL.skyRockLight, PAL.skyRockDark, 0.45);
      p.speckle(PAL.crystal, 3, 0.5);
      break;
    }
    case TILE.flower: {
      p.rect(7, 8, 2, 8, PAL.grassDark);
      p.dot(6, 8, PAL.grassTop);
      p.dot(10, 9, PAL.grassTop);
      const petals = [[5, 4], [8, 3], [10, 5], [9, 7], [6, 7]];
      for (const [x, y] of petals) p.rect(x, y, 3, 3, PAL.crystalLight);
      p.rect(7, 5, 3, 3, PAL.gold);
      p.dot(8, 4, PAL.goldLight);
      break;
    }
    case TILE.tuft: {
      for (let x = 1; x < 16; x += 2) {
        const h = 5 + Math.floor(random() * 9);
        for (let i = 0; i < h; i += 1) {
          p.dot(x + (i > h - 3 ? (x % 2 ? 1 : 0) : 0), 15 - i, i > h - 3 ? PAL.grassLight : PAL.grassTop);
        }
      }
      p.rect(0, 15, 16, 1, PAL.grassDark);
      break;
    }
    case TILE.path:
      p.grain(PAL.path, PAL.pathLight, PAL.pathDark, 0.6);
      p.speckle(PAL.pathDark, 6, 1, 2);
      break;
    case TILE.glowRock:
      p.grain(PAL.glow, PAL.glowLight, PAL.glowDark, 0.5);
      p.speckle(PAL.glowLight, 12, 0.9);
      break;
    case TILE.roof:
      p.grain(PAL.roof, PAL.roofLight, PAL.roofDark, 0.45);
      for (let y = 0; y < 16; y += 4) {
        p.rect(0, y, 16, 1, PAL.roofDark);
        for (let x = (y / 4) % 2 ? 0 : 2; x < 16; x += 4) p.dot(x, y + 2, PAL.roofLight, 0.7);
      }
      break;
    case TILE.brick: {
      p.grain(PAL.brick, PAL.brickLight, PAL.brickDark, 0.3);
      for (let y = 0; y < 16; y += 4) {
        p.rect(0, y, 16, 1, PAL.brickDark);
        for (let x = y % 8 ? 0 : 4; x < 16; x += 8) p.rect(x, y, 1, 4, PAL.brickDark);
      }
      break;
    }
    case TILE.mushroom: {
      p.rect(7, 9, 2, 7, PAL.cloudDark);
      p.rect(4, 4, 8, 5, PAL.skyMoss);
      p.rect(5, 3, 6, 2, PAL.skyMossLight);
      p.dot(6, 5, PAL.cloudLight);
      p.dot(10, 6, PAL.cloudLight);
      p.dot(8, 7, PAL.cloudLight);
      break;
    }
    case TILE.white:
      p.rect(0, 0, 16, 16, [255, 255, 255]);
      break;
    case TILE.glow:
      for (let y = 0; y < 16; y += 1) {
        for (let x = 0; x < 16; x += 1) {
          const d = Math.hypot(x - 7.5, y - 7.5) / 8;
          if (d < 1) p.dot(x, y, [255, 255, 255], Math.max(0, 1 - d * d));
        }
      }
      break;
    default:
      p.grain(PAL.stone, PAL.stoneLight, PAL.stoneDark, 0.3);
  }
}

/** Paint the atlas and return it with UV helpers for a tile index. */
export function createAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = COLS * TILE_TEXELS;
  canvas.height = COLS * TILE_TEXELS;
  const ctx = canvas.getContext('2d');
  const random = createRandom(0x5eedc0de);
  for (let i = 0; i < COLS * COLS; i += 1) {
    const ox = (i % COLS) * TILE_TEXELS;
    const oy = Math.floor(i / COLS) * TILE_TEXELS;
    paintTile(i, ctx, ox, oy, random);
  }
  // A tiny half-texel inset stops neighbouring tiles bleeding at the edges.
  const inset = 0.02 / COLS;
  function uv(tile) {
    const col = tile % COLS;
    const row = Math.floor(tile / COLS);
    return {
      u0: col / COLS + inset, u1: (col + 1) / COLS - inset,
      v0: row / COLS + inset, v1: (row + 1) / COLS - inset,
    };
  }
  return { canvas, size: canvas.width, tileTexels: TILE_TEXELS, uv };
}

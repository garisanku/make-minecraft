// Every tuning number and every block of Skyfall Isles in one place: the world's size, its palette,
// the block catalogue (texture tiles, hardness, drops, sway and glow) and the player's body.
// Lengths are in blocks, time in seconds.

/** Fixed simulation step. */
export const STEP = 1 / 60;
/** The drawing surface, in pixels; the canvas is scaled to the window. */
export const VIEW = { width: 1280, height: 720 };
/** The world, in blocks. Height covers the low isles and the sky isle overhead. */
export const WORLD = { sx: 80, sy: 104, sz: 80 };
/** Sea level of the low world. */
export const SEA = 17;
/** The underside of the great sky isle: the first block of it hangs here. */
export const SKY_BASE = 78;
/** Chunks (mesh sections) are this many blocks on a side. */
export const SECTION = 16;

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const COBBLE = 4;
export const SAND = 5;
export const WATER = 6;
export const LOG = 7;
export const LEAVES = 8;
export const GOLD = 9;
export const DIAMOND = 10;
export const CRYSTAL = 11;
export const PLANKS = 12;
export const LANTERN = 13;
export const CLOUD = 14;
export const BEACON = 15;
export const SKYMOSS = 16;
export const SKYROCK = 17;
export const FLOWER = 18;
export const TUFT = 19;
export const PATH = 20;
export const GLOWROCK = 21;
export const ROOF = 22;
export const BRICK = 23;
export const MUSHROOM = 24;

// Texture atlas tile indices (see atlas.js, which paints each one).
export const TILE = {
  grassTop: 0, grassSide: 1, dirt: 2, stone: 3, cobble: 4, sand: 5, water: 6,
  logSide: 7, logTop: 8, leaves: 9, gold: 10, diamond: 11, crystal: 12,
  planks: 13, lantern: 14, cloud: 15, beacon: 16, skyMoss: 17, skyRock: 18,
  flower: 19, tuft: 20, path: 21, glowRock: 22, roof: 23, brick: 24,
  mushroom: 25, white: 26, glow: 27,
};

// kind: 0 solid cube, 1 cross plant, 2 liquid, 3 cube with glow, 4 cloud cube
export const BLOCKS = [
  { name: 'Air', kind: 0, solid: false, opaque: false },
  { name: 'Meadow grass', kind: 0, solid: true, opaque: true, tiles: [TILE.grassTop, TILE.grassSide, TILE.dirt], drop: DIRT, hardness: 0.42 },
  { name: 'Loam', kind: 0, solid: true, opaque: true, tiles: [TILE.dirt, TILE.dirt, TILE.dirt], drop: DIRT, hardness: 0.4 },
  { name: 'Grey stone', kind: 0, solid: true, opaque: true, tiles: [TILE.stone, TILE.stone, TILE.stone], drop: COBBLE, hardness: 0.9 },
  { name: 'Cobble', kind: 0, solid: true, opaque: true, tiles: [TILE.cobble, TILE.cobble, TILE.cobble], drop: COBBLE, hardness: 0.8 },
  { name: 'Warm sand', kind: 0, solid: true, opaque: true, tiles: [TILE.sand, TILE.sand, TILE.sand], drop: SAND, hardness: 0.35 },
  { name: 'Water', kind: 2, solid: false, opaque: false, liquid: true, tiles: [TILE.water, TILE.water, TILE.water] },
  { name: 'Sunleaf log', kind: 0, solid: true, opaque: true, tiles: [TILE.logTop, TILE.logSide, TILE.logTop], drop: LOG, hardness: 0.7 },
  { name: 'Sunleaf canopy', kind: 0, solid: true, opaque: false, foliage: true, tiles: [TILE.leaves, TILE.leaves, TILE.leaves], drop: LEAVES, hardness: 0.22 },
  { name: 'Gilded ore', kind: 0, solid: true, opaque: true, tiles: [TILE.gold, TILE.gold, TILE.gold], drop: GOLD, hardness: 1.3, sparkle: 0.8 },
  { name: 'Azure ore', kind: 0, solid: true, opaque: true, tiles: [TILE.diamond, TILE.diamond, TILE.diamond], drop: DIAMOND, hardness: 1.7, sparkle: 1 },
  { name: 'Sky crystal', kind: 3, solid: true, opaque: true, tiles: [TILE.crystal, TILE.crystal, TILE.crystal], drop: CRYSTAL, hardness: 2.1, glow: 0.85 },
  { name: 'Plank', kind: 0, solid: true, opaque: true, tiles: [TILE.planks, TILE.planks, TILE.planks], drop: PLANKS, hardness: 0.5 },
  { name: 'Hearth lantern', kind: 3, solid: true, opaque: true, tiles: [TILE.lantern, TILE.lantern, TILE.lantern], drop: LANTERN, hardness: 0.4, glow: 1 },
  { name: 'Cloudstone', kind: 4, solid: true, opaque: false, tiles: [TILE.cloud, TILE.cloud, TILE.cloud], hardness: 0.3 },
  { name: 'Beacon', kind: 3, solid: true, opaque: true, tiles: [TILE.beacon, TILE.beacon, TILE.beacon], hardness: 3, glow: 0.9 },
  { name: 'Sky moss', kind: 0, solid: true, opaque: true, tiles: [TILE.skyMoss, TILE.skyRock, TILE.skyMoss], drop: SKYMOSS, hardness: 0.5 },
  { name: 'Sky rock', kind: 0, solid: true, opaque: true, tiles: [TILE.skyRock, TILE.skyRock, TILE.skyRock], drop: SKYROCK, hardness: 0.85 },
  { name: 'Glimmer bloom', kind: 1, solid: false, opaque: false, foliage: true, tiles: [TILE.flower, TILE.flower, TILE.flower], drop: FLOWER, hardness: 0.1 },
  { name: 'Wind grass', kind: 1, solid: false, opaque: false, foliage: true, tiles: [TILE.tuft, TILE.tuft, TILE.tuft], drop: TUFT, hardness: 0.08 },
  { name: 'Village path', kind: 0, solid: true, opaque: true, tiles: [TILE.path, TILE.path, TILE.path], drop: PATH, hardness: 0.35 },
  { name: 'Glowstone', kind: 3, solid: true, opaque: true, tiles: [TILE.glowRock, TILE.glowRock, TILE.glowRock], drop: GLOWROCK, hardness: 0.6, glow: 0.75 },
  { name: 'Terracotta roof', kind: 0, solid: true, opaque: true, tiles: [TILE.roof, TILE.roof, TILE.roof], drop: ROOF, hardness: 0.5 },
  { name: 'Cut brick', kind: 0, solid: true, opaque: true, tiles: [TILE.brick, TILE.brick, TILE.brick], drop: BRICK, hardness: 0.8 },
  { name: 'Puffcap', kind: 1, solid: false, opaque: false, foliage: true, tiles: [TILE.mushroom, TILE.mushroom, TILE.mushroom], drop: MUSHROOM, hardness: 0.1 },
];

/** Placeable blocks, in hotbar order (keys 1 to 6). */
export const HOTBAR = [PLANKS, COBBLE, DIRT, SAND, LANTERN, GLOWROCK];

/** Blocks a pickaxe bites through fastest. */
export const SOFT = new Set([GRASS, DIRT, SAND, LEAVES, FLOWER, TUFT, MUSHROOM, PATH, CLOUD]);

/** Blocks the sky isle is built from (what the rim erosion takes away). */
export const SKY_BLOCKS = new Set([SKYMOSS, SKYROCK, CRYSTAL, LOG, LEAVES, FLOWER, TUFT]);

export const PLAYER = {
  width: 0.62, height: 1.74, eye: 1.52,
  speed: 5.6, sprint: 8.4, jump: 8.6, gravity: 24, terminal: 46,
  reach: 7, mineSpeed: 1,
};

export const CAMERA = { distance: 7.2, min: 3, max: 15, height: 1.1, fov: 62 };
export const LIVES = 3;
export const CRYSTALS_TO_WIN = 10;

/** The sky storm rolls in every this many seconds, and lasts this long. */
export const STORM_EVERY = 180;
export const STORM_LENGTH = 20;
export const RAINBOW_LENGTH = 26;
/** Day length, and the hour (0..1) it starts at. */
export const DAY_LENGTH = 300;
export const START_HOUR = 0.32;

export const COLORS = {
  skyDay: [0.42, 0.68, 0.95],
  skyDusk: [0.96, 0.6, 0.42],
  skyNight: [0.04, 0.06, 0.15],
  storm: [0.2, 0.23, 0.3],
  fogDay: [0.63, 0.8, 0.95],
  fogNight: [0.07, 0.09, 0.18],
  sun: [1, 0.94, 0.78],
  lantern: [1, 0.76, 0.35],
};

export const BEST_KEY = 'skyfall-isles-best';

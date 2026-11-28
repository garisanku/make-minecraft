// The four screenshot scenes behind ?shot=title|mining|flip|build. Each starts from the same seeded
// world, puts the player and the villagers where the frame needs them, and returns a camera (the
// wide shots use a cinematic camera rather than the player's own). Nothing here advances time, so a
// scene paints exactly the same frame every run.
import {
  AIR, COBBLE, GOLD, LANTERN, LEAVES, PLANKS, SKY_BASE, SKYMOSS, SKYROCK, TUFT,
} from './config.js';

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

/** Reset the world's clock and colour palette for a scene, without letting any timers advance. */
function setWeather(weather, game, opts = {}) {
  weather.phase = opts.phase ?? 'clear';
  weather.phaseTime = opts.phaseTime ?? 0;
  weather.stormIn = opts.stormIn ?? 126;
  weather.rainLevel = opts.rainLevel ?? 0;
  weather.rainbow = opts.rainbow ?? 0;
  weather.flash = opts.flash ?? 0;
  weather.hour = opts.hour ?? 0.34;
  // Keep the automatic rain/lightning spawners quiet: the scene adds exactly the particles it wants.
  weather.rainTimer = 999;
  weather.lightningIn = 999;
  weather.meteorIn = 999;
  weather.update(0, game);
}

/** Find a column under the sky isle's underside with a few blocks of headroom below it. */
function underside(world, cx, cz, startRadius, preferredAngle = 0) {
  for (let ring = startRadius; ring >= 6; ring -= 2) {
    for (let i = 0; i < 24; i += 1) {
      const a = preferredAngle + (i / 24) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(a) * ring);
      const z = Math.round(cz + Math.sin(a) * ring);
      const id = world.get(x, SKY_BASE, z);
      if (id !== SKYMOSS && id !== SKYROCK) continue;
      if (world.solid(x, SKY_BASE - 1, z) || world.solid(x, SKY_BASE - 2, z) || world.solid(x, SKY_BASE - 3, z)) continue;
      return { x, z, ceiling: SKY_BASE };
    }
  }
  return { x: Math.round(cx), z: Math.round(cz), ceiling: SKY_BASE };
}

function stand(player, x, y, z, yaw, pitch) {
  player.pos = { x, y, z };
  player.vel = { x: 0, y: 0, z: 0 };
  player.yaw = yaw;
  player.pitch = pitch;
  player.onGround = true;
}

function face(fromX, fromZ, toX, toZ) {
  return Math.atan2(toZ - fromZ, toX - fromX);
}

// ---------------------------------------------------------------------------------------------

function titleScene(game) {
  const { world, weather } = game;
  setWeather(weather, game, { hour: 0.31, stormIn: 126 });
  game.time = 7.5;
  game.player.reset();
  game.player.target = null;
  const vx = world.village.x;
  const vz = world.village.z;
  // A high three-quarter view: the meadow village below, the inverted isle overhead.
  const camera = {
    eye: [vx - 42, 50, vz + 42],
    look: [vx + 4, 47, vz - 2],
    up: [0, 1, 0],
    fov: 64,
  };
  return { camera, mode: 'title', hud: false, overlay: 'title' };
}

function miningScene(game) {
  const { world, weather, player, entities, particles, hud } = game;
  setWeather(weather, game, { hour: 0.355, stormIn: 96 });
  game.time = 11.4;
  player.reset();
  hud.select(PLANKS);

  const vx = world.village.x;
  const vz = world.village.z;
  const ground = world.village.y + 1;
  const px = vx + 3.2;
  const pz = vz + 6.5;
  const yaw = Math.PI * 0.5;
  stand(player, px, ground, pz, yaw, -0.18);
  player.zoom = 6.2;
  player.gravity = 1;
  player.roll = 0;

  // A little ore face just ahead of the pick, so the crosshair has something to bite.
  const bx = Math.round(px + Math.cos(yaw) * 2.6);
  const bz = Math.round(pz + Math.sin(yaw) * 2.6);
  world.set(bx, ground, bz, GOLD);
  world.set(bx + 1, ground, bz, COBBLE);
  world.set(bx, ground + 1, bz, COBBLE);
  player.target = { x: bx, y: ground, z: bz, id: GOLD, nx: 0, ny: 1, nz: 0 };
  player.progress = 0.58;
  player.swing = 2.3;
  player.mined = 14;
  player.placed = 5;
  player.crystals = 4;
  player.score = 1820;

  // Villagers gather and wave; the animals graze close enough to read.
  const villagers = entities.villagers;
  const spots = [
    [px + 2.6, pz - 0.4, 1],
    [px - 2.8, pz + 1.2, 0.8],
  ];
  spots.forEach(([x, z, wave], i) => {
    const v = villagers[i];
    if (!v) return;
    v.x = x;
    v.y = ground;
    v.z = z;
    v.wave = wave;
    v.wait = 1;
    v.legPhase = i * 1.7;
    v.yaw = face(x, z, px, pz);
  });

  const animals = entities.animals;
  const herd = [
    [px + 2.1, pz - 1.8, 0],
    [px - 3.0, pz - 0.8, 2],
    [px - 1.2, pz + 2.6, 1],
    [px + 0.4, pz - 2.6, 4],
  ];
  herd.forEach(([x, z, index]) => {
    const a = animals[index];
    if (!a) return;
    a.x = x;
    a.y = ground;
    a.z = z;
    a.yaw = face(x, z, px, pz);
    a.state = 'graze';
    a.graze = 1.2 + index;
  });

  particles.blockBit(bx + 0.5, ground + 0.55, bz + 0.5, GOLD, [1, 0.82, 0.32]);
  particles.burst(bx + 0.5, ground + 0.95, bz + 0.5, 7, [1, 0.86, 0.42], 2.3, 'spark');

  // Over the miner's shoulder from the village side: the ore face, the herd and the meadow beyond.
  const camera = {
    eye: [px - 1.5, ground + 4.4, pz - 6.4],
    look: [px + 0.4, ground + 1.0, pz + 2.2],
    up: [0, 1, 0],
    fov: 62,
  };
  return { camera, mode: 'play', hud: true, overlay: null };
}

function flipScene(game) {
  const { world, weather, player, particles } = game;
  setWeather(weather, game, { hour: 0.4, stormIn: 112 });
  game.time = 9.2;
  player.reset();

  const cx = world.skyCenterX;
  const cz = world.skyCenterZ;
  // The miner hangs mid-air between the isles, upside down, caught in the flip.
  const px = cx + 34;
  const py = 54;
  const pz = cz + 36;
  player.pos = { x: px + 0.5, y: py, z: pz + 0.5 };
  player.vel = { x: 0, y: 0, z: 0 };
  player.gravity = -1;
  player.roll = Math.PI;
  player.onGround = false;
  player.yaw = face(px, pz, cx, cz);
  player.pitch = 0.1;
  player.zoom = 7;
  player.target = null;
  player.crystals = 7;
  player.score = 2640;
  player.mined = 22;

  for (let i = 0; i < 24; i += 1) {
    particles.sparkle(world.skyShrine.x + 0.5, world.skyShrine.y + 0.5, world.skyShrine.z + 0.5, 'crystal');
  }
  for (let i = 0; i < 8; i += 1) particles.sparkle(px + 0.5, py + 0.8, pz + 0.5, 'respawn');
  particles.burst(px + 0.5, py + 0.9, pz + 0.5, 14, [0.62, 0.9, 1], 3.4, 'spark');

  // Close on the falling miner with both isles behind: meadow far below, inverted isle overhead.
  const camera = {
    eye: [cx + 42, 58, cz + 44],
    look: [cx + 8, 54, cz + 8],
    up: [0, 1, 0],
    fov: 78,
  };
  return { camera, mode: 'play', hud: true, overlay: null };
}

function buildScene(game) {
  const { world, weather, player, particles, hud } = game;
  const cx = world.skyCenterX;
  const cz = world.skyCenterZ;
  // A clear stretch of rim to build the jetty from.
  const spot = underside(world, cx, cz, 22, 0.62);
  const dx = spot.x - cx;
  const dz = spot.z - cz;
  const len = Math.hypot(dx, dz) || 1;
  const ox = dx / len;
  const oz = dz / len;
  const tx = -oz;
  const tz = ox;
  // Planks sit in the lowest course of the rim, so their top face is flush with the isle's underside.
  const deckY = spot.ceiling - 1;
  const top = deckY + 1;
  const cellAt = (r, s) => ({
    x: Math.round(spot.x + ox * r + tx * s),
    z: Math.round(spot.z + oz * r + tz * s),
  });

  // Remove the hanging leaves and grass that would hang between the camera and the deck.
  for (let r = -3; r <= 11; r += 1) {
    for (let s = -5; s <= 5; s += 1) {
      const { x, z } = cellAt(r, s);
      for (let y = top - 8; y <= top + 2; y += 1) {
        const id = world.get(x, y, z);
        if (id === LEAVES || id === TUFT) world.set(x, y, z, AIR);
      }
    }
  }

  // A plank deck five wide and eight long, running from the rim out over the void.
  for (let r = -1; r <= 6; r += 1) {
    for (let s = -2; s <= 2; s += 1) {
      const { x, z } = cellAt(r, s);
      world.set(x, deckY, z, PLANKS);
    }
  }

  // The player stands on the outer half of the deck; one lit hearth lantern sits beside him.
  const stand = cellAt(4, 0);
  const lamp = cellAt(4, 2);
  world.set(lamp.x, top, lamp.z, LANTERN);

  setWeather(weather, game, {
    phase: 'storm', phaseTime: 6, stormIn: 180, rainLevel: 1, hour: 0.5, flash: 0.1,
  });
  game.time = 13.7;
  player.reset();
  player.gravity = 1;
  player.roll = 0;
  player.pos = { x: stand.x + 0.5, y: top, z: stand.z + 0.5 };
  player.vel = { x: 0, y: 0, z: 0 };
  player.onGround = true;
  player.pitch = 0;
  player.zoom = 7;
  player.crystals = 9;
  player.score = 3180;
  player.mined = 31;
  player.placed = 18;
  hud.select(PLANKS);
  player.progress = 0;
  player.swing = 0.6;

  // Look along the deck from out in the void: planks underfoot, the lantern, and the stormy rim behind.
  const camera = {
    eye: [
      spot.x + ox * 9.2 + tx * -4.2,
      top + 3.0,
      spot.z + oz * 9.2 + tz * -4.2,
    ],
    look: [player.pos.x + tx * 0.5, top + 1.35, player.pos.z + tz * 0.5],
    up: [0, 1, 0],
    fov: 61,
  };
  // The avatar faces local +z; turn that toward the camera so the shot shows the builder, not his back.
  player.yaw = face(player.pos.x, player.pos.z, camera.eye[0], camera.eye[2]) - Math.PI / 2;
  player.target = { x: lamp.x, y: top, z: lamp.z, id: LANTERN, nx: 0, ny: -1, nz: 0 };

  // Rain all around the shot, one meteor cutting across the open sky, and sparks off the new lantern.
  const eye = camera.eye;
  const look = camera.look;
  for (let i = 0; i < 340; i += 1) {
    particles.rainDrop(
      eye[0] + (Math.random() - 0.5) * 34,
      eye[1] - 2 + Math.random() * 24,
      eye[2] + (Math.random() - 0.5) * 34,
    );
  }
  const fw = norm(sub(look, eye));
  const right = norm([
    fw[1] * 0 - fw[2] * 1,
    fw[2] * 0 - fw[0] * 0,
    fw[0] * 1 - fw[1] * 0,
  ]);
  const camUp = [
    right[1] * fw[2] - right[2] * fw[1],
    right[2] * fw[0] - right[0] * fw[2],
    right[0] * fw[1] - right[1] * fw[0],
  ];
  particles.meteor(
    look[0] + right[0] * -7 + camUp[0] * 5.6 + fw[0] * 9,
    look[1] + right[1] * -7 + camUp[1] * 5.6 + fw[1] * 9,
    look[2] + right[2] * -7 + camUp[2] * 5.6 + fw[2] * 9,
  );
  particles.sparkle(lamp.x + 0.5, top + 0.7, lamp.z + 0.5, 'beacon');
  particles.sparkle(lamp.x + 0.5, top + 0.4, lamp.z + 0.5, 'beacon');
  particles.blockBit(stand.x + 0.5, top + 0.2, stand.z - 0.6, PLANKS, null, 0.5);

  return { camera, mode: 'play', hud: true, overlay: null };
}

/** Stage a shot by name (anything unknown is the title scene). */
export function stageShot(name, game) {
  switch (name) {
    case 'mining': return miningScene(game);
    case 'flip': return flipScene(game);
    case 'build': return buildScene(game);
    default: return titleScene(game);
  }
}

export { sub, norm };

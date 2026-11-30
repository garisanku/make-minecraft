// The four screenshot scenes behind ?shot=title|mining|flip|build. Each starts from the same seeded
// world, puts the player and the villagers where the frame needs them, and returns a camera (the
// wide shots use a cinematic camera rather than the player's own). Nothing here advances time, so a
// scene paints exactly the same frame every run.
import {
  AIR, COBBLE, CRYSTAL, GLOWROCK, GOLD, LANTERN, LEAVES, PLANKS, SKY_BASE, SKYMOSS, SKYROCK, TILE,
  TUFT, WORLD,
} from './config.js';

function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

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
  // A rainbow can hang over a storm in a staged frame: the arc itself is what sells the sky.
  if (opts.rainbowAfter) weather.rainbow = opts.rainbowAfter;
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

/** The first free ground cell above a column, or the village level when the column is void. */
function groundY(world, x, z) {
  const h = world.heights[Math.floor(x) + Math.floor(z) * WORLD.sx];
  return h > 0 ? h + 1 : world.village.y + 1;
}

/** A crystal shard rising: a short vertical glow streak, so a still frame reads as upward motion. */
function shard(particles, x, y, z, tint = [0.72, 0.6, 1], size = 0.07) {
  particles.spawn({
    x, y, z,
    vx: (Math.random() - 0.5) * 0.7,
    vy: 2.2 + Math.random() * 3.4,
    vz: (Math.random() - 0.5) * 0.7,
    life: 2.6, max: 2.6, size,
    color: [tint[0], tint[1], tint[2], 1],
    kind: 'meteor', g: 0, rot: 0, spin: 0, uv: TILE.glow,
  });
}

/** A tall column of warm additive light, so a lit beacon reads from across the valley. */
function beaconBeam(particles, x, y, z, height = 24) {
  for (let i = 0; i < 36; i += 1) {
    particles.spawn({
      x: x + (Math.random() - 0.5) * 0.7,
      y: y + (i / 35) * height,
      z: z + (Math.random() - 0.5) * 0.7,
      vx: 0, vy: 0.5, vz: 0, life: 3.2, max: 3.2,
      size: 1.0 + Math.random() * 0.8,
      color: [1, 0.78, 0.3, 1],
      kind: 'spark', g: 0, rot: 0, spin: 0, uv: TILE.glow,
    });
  }
}

// ---------------------------------------------------------------------------------------------

function titleScene(game) {
  const { world, weather, player, entities, particles } = game;
  setWeather(weather, game, { hour: 0.36, stormIn: 126 });
  game.time = 7.5;
  player.reset();
  player.target = null;
  const vx = world.village.x;
  const vz = world.village.z;
  const ground = world.village.y + 1;

  // A dawn hush, but the village is busy: half the keepers are out on the ring waving hello.
  const spots = [
    [vx - 4.2, vz + 2.2], [vx - 0.6, vz + 4.2], [vx + 3.4, vz + 3.4],
    [vx + 5.2, vz - 1.2], [vx - 5.4, vz - 1.6], [vx + 0.6, vz - 4.6], [vx - 2.6, vz - 6.2],
  ];
  spots.forEach(([x, z], i) => {
    const v = entities.villagers[i];
    if (!v) return;
    v.x = x;
    v.y = ground;
    v.z = z;
    v.wave = i < 6 ? 1 : 0.7;
    v.wait = 1;
    v.legPhase = i * 1.7;
    v.yaw = face(vx + 2, vz + 12, x, z);
  });

  // The herd wanders the meadow in front of the village, between the camera and the rooftops.
  const pasture = [
    [vx - 7.5, vz + 6.5], [vx - 3.4, vz + 8.4], [vx + 1.6, vz + 7.6], [vx + 5.8, vz + 6.2],
    [vx - 5.2, vz + 4.4], [vx + 3.2, vz + 5.0], [vx + 8.2, vz + 2.6], [vx - 1.2, vz + 10.2],
  ];
  pasture.forEach(([x, z], i) => {
    const a = entities.animals[i];
    if (!a) return;
    a.x = x;
    a.y = groundY(world, x, z);
    a.z = z;
    a.yaw = face(x, z, vx + 2, vz + 12);
    a.state = 'graze';
    a.graze = 1.2 + i * 0.9;
  });

  // The near meadow, between the camera and the village, gets its own life: keepers, herd, a crystal.
  const nearSpots = [[vx - 16, vz + 12], [vx - 11, vz + 11], [vx - 20, vz + 14]];
  nearSpots.forEach(([x, z], i) => {
    const v = entities.villagers[(i + 4) % entities.villagers.length];
    if (!v) return;
    v.x = x;
    v.y = groundY(world, x, z);
    v.z = z;
    v.wave = 1;
    v.wait = 1;
    v.yaw = Math.PI * 0.5;
    v.legPhase = i * 2.1;
  });
  const nearPasture = [[vx - 13, vz + 15], [vx - 7, vz + 14], [vx - 22, vz + 9], [vx - 18, vz + 7]];
  nearPasture.forEach(([x, z], i) => {
    const a = entities.animals[(i + 3) % entities.animals.length];
    if (!a) return;
    a.x = x;
    a.y = groundY(world, x, z);
    a.z = z;
    a.yaw = Math.PI * 0.5;
    a.state = 'graze';
    a.graze = i * 1.5;
  });

  // A glimmering crystal on a low plinth in the mid-ground, so the twist is hinted even on the cover.
  const gx = vx - 22;
  const gz = vz + 11;
  const gy = groundY(world, gx, gz);
  world.set(gx, gy, gz, COBBLE);
  world.set(gx + 1, gy, gz, GLOWROCK);
  world.set(gx, gy + 1, gz, CRYSTAL);
  world.set(gx, gy + 2, gz, CRYSTAL);
  for (let i = 0; i < 20; i += 1) particles.sparkle(gx + 0.5, gy + 1.4, gz + 0.5, 'crystal');
  particles.burst(gx + 0.5, gy + 1.6, gz + 0.5, 8, [0.72, 0.68, 1], 1.4, 'spark');
  for (let i = 0; i < 26; i += 1) particles.sparkle(vx - 2.5, ground + 4.4, vz + 1.5, 'beacon');
  particles.leaf(vx - 12, 34, vz + 16);
  particles.leaf(vx + 4, 40, vz + 20);
  particles.leaf(vx - 18, 30, vz + 6);

  // Birds wheel in the dawn air between the isles, so no quarter of the frame is still.
  for (let i = 0; i < 4; i += 1) {
    const b = entities.birds[i];
    if (!b) continue;
    b.cx = 6 - i * 3;
    b.cz = 50 + i * 3;
    b.cy = 42 + i * 3;
    b.radius = 2.5 + i;
    b.flap = i * 1.9;
  }

  // A high three-quarter view at dawn: the meadow village below, the inverted isle overhead.
  const camera = {
    eye: [vx - 46, 40, vz + 46],
    look: [vx, 50, vz - 4],
    up: [0, 1, 0],
    fov: 78,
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
  world.set(bx, ground, bz, COBBLE);
  world.set(bx + 1, ground, bz, GOLD);
  world.set(bx, ground + 1, bz, GOLD);
  player.target = { x: bx, y: ground + 1, z: bz, id: GOLD, nx: 0, ny: -1, nz: 0 };
  player.progress = 0.58;
  player.swing = 2.3;
  player.mined = 14;
  player.placed = 5;
  player.crystals = 4;
  player.score = 1820;

  // The whole village turns out: keepers on the lane either side of the ore and along the ring.
  // The purple-robed keeper is back on the right-hand lane, turned to wave at the lens.
  const camEye = [px - 1.5, ground + 4.2, pz - 5.1];
  const spots = [
    [vx + 5.8, vz + 6.1, 1],
    [vx + 1.6, vz + 10.0, 0.8],
    [vx + 1.4, vz + 5.6, 1],
    [vx - 1.2, vz + 5.9, 0.9],
    [vx + 4.2, vz + 6.8, 0.7],
    [vx - 0.4, vz - 3.0, 0.7],
    [vx + 8.4, vz + 5.1, 0.9],
  ];
  spots.forEach(([x, z, wave], i) => {
    const v = entities.villagers[i];
    if (!v) return;
    v.x = x;
    v.y = ground;
    v.z = z;
    v.wave = wave;
    v.wait = 1;
    v.legPhase = i * 1.7;
    // The purple keeper (index 2) turns toward the camera; the rest greet the miner.
    v.yaw = i === 2 ? face(x, z, camEye[0], camEye[2]) - Math.PI / 2 : face(x, z, px, pz);
  });

  const animals = entities.animals;
  const herd = [
    [px + 2.1, pz - 1.8, 0],
    [px - 4.3, pz + 0.7, 2],
    [px - 1.2, pz + 2.6, 1],
    [px + 0.4, pz - 2.6, 4],
    [px + 3.8, pz + 0.8, 3],
    [px - 2.2, pz + 3.8, 5],
    [px + 0.8, pz + 6.2, 6],
    [px - 4.0, pz + 1.6, 7],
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

  // Glowstone and a lantern dress the right-hand lane, warm against the cottage planks.
  const edgeX = vx - 1;
  const edgeZ = vz + 5;
  world.set(edgeX, ground, edgeZ, GLOWROCK);
  world.set(edgeX + 1, ground, edgeZ, GLOWROCK);
  world.set(edgeX, ground, edgeZ + 1, GLOWROCK);
  world.set(edgeX + 1, ground, edgeZ + 1, LANTERN);

  particles.blockBit(bx + 0.5, ground + 1.5, bz + 0.5, GOLD, [1, 0.82, 0.32]);
  particles.burst(bx + 0.5, ground + 1.9, bz + 0.5, 9, [1, 0.86, 0.42], 2.3, 'spark');
  for (let i = 0; i < 16; i += 1) particles.sparkle(edgeX + 0.5, ground + 1.4, edgeZ + 0.5, 'beacon');
  for (let i = 0; i < 12; i += 1) particles.sparkle(edgeX + 1.5, ground + 0.7, edgeZ + 0.5, 'beacon');

  // Over the miner's shoulder, past the shrine to the far side of the lane: the ore face, the herd,
  // the waving keeper and the village path, with the stone arch left behind the lens.
  const camera = {
    eye: camEye,
    look: [px + 0.2, ground + 1.0, pz + 2.7],
    up: [0, 1, 0],
    fov: 62,
  };
  return { camera, mode: 'play', hud: true, overlay: null };
}

function flipScene(game) {
  const { world, weather, player, entities, particles } = game;
  setWeather(weather, game, {
    phase: 'rainbow', phaseTime: 13, stormIn: 112, hour: 0.5,
  });
  game.time = 9.2;
  player.reset();

  const cx = world.skyCenterX;
  const cz = world.skyCenterZ;
  // The miner hangs mid-air out beyond the rim, upside down, caught in the flip.
  const px = cx + 34;
  const py = 52;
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

  // Close under the falling miner, looking up: the eye is dragged from the trail to the isle above.
  const camera = {
    eye: [px + 0.5, py - 8.4, pz + 12.5],
    look: [px + 0.5, py + 5.5, pz - 1.5],
    up: [0, 1, 0],
    fov: 70,
  };
  const eye = camera.eye;
  const fwd = norm(sub(camera.look, eye));
  const right = norm(cross(fwd, camera.up));
  const camUp = norm(cross(right, fwd));

  // A vertical trail of crystal and respawn light behind the miner, tracing the fall upward.
  for (let i = 0; i < 30; i += 1) {
    const t = i / 29;
    const y = py - 1.2 - t * 16;
    const wobble = Math.sin(t * 9 + 1.3) * 0.8;
    const x = px + 0.5 + wobble;
    const z = pz + 0.5 + Math.cos(t * 7) * 0.8;
    const tint = i % 3 === 0 ? [0.62, 0.9, 1] : [0.74, 0.58, 1];
    shard(particles, x, y, z, tint, 0.06 + t * 0.05);
    if (i % 2 === 0) particles.sparkle(x, y, z, i % 4 === 0 ? 'respawn' : 'crystal');
  }
  for (let i = 0; i < 8; i += 1) particles.sparkle(px + 0.5, py + 1.0, pz + 0.5, 'respawn');
  particles.burst(px + 0.5, py + 0.9, pz + 0.5, 8, [0.62, 0.9, 1], 2.0, 'spark');

  // Crystal glints rise in the corners of the frame, so the climb is held on light rather than blocks.
  const frameGlints = [
    [9, -6.5, -2.5], [10, 7.2, 3.4], [11, 8.2, -4.2], [8, -4.8, 4.6], [12, 2.6, 5.2],
  ];
  for (const [f, r, u] of frameGlints) {
    const x = eye[0] + fwd[0] * f + right[0] * r + camUp[0] * u;
    const y = eye[1] + fwd[1] * f + right[1] * r + camUp[1] * u;
    const z = eye[2] + fwd[2] * f + right[2] * r + camUp[2] * u;
    for (let i = 0; i < 5; i += 1) particles.sparkle(x, y, z, 'crystal');
    shard(particles, x, y, z, [0.72, 0.62, 1], 0.07);
  }

  // Sparkles down at the sky shrine so the isle overhead glitters too.
  for (let i = 0; i < 20; i += 1) {
    particles.sparkle(world.skyShrine.x + 0.5, world.skyShrine.y - 2.5, world.skyShrine.z + 0.5, 'crystal');
  }

  // Birds wheeling between the isles give the empty air some scale and life.
  const birds = entities.birds;
  for (let i = 0; i < 4; i += 1) {
    const b = birds[i];
    if (!b) continue;
    b.cx = px - 12 + i * 9;
    b.cz = pz - 10 - i * 4;
    b.cy = py + 8 + i * 3;
    b.radius = 6 + i * 2;
    b.flap = i * 1.4;
  }

  return { camera, mode: 'play', hud: true, overlay: null };
}

function buildScene(game) {
  const { world, weather, player, particles, hud, entities } = game;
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

  // The player stands on the outer end of the deck, a hearth lantern beside him.
  const stand = cellAt(5, 0);
  const lamp = cellAt(5, 2);
  world.set(lamp.x, top, lamp.z, LANTERN);

  // A second lit lantern at the deck's near corner and glowstone at the far edge.
  const lamp2 = cellAt(3, -2);
  world.set(lamp2.x, top, lamp2.z, LANTERN);
  const glow = cellAt(0, -2);
  world.set(glow.x, top, glow.z, GLOWROCK);

  setWeather(weather, game, {
    phase: 'storm', phaseTime: 6, stormIn: 180, rainLevel: 1, hour: 0.5, flash: 0.1,
    rainbowAfter: 0.55,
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
  player.crystals = 10;
  player.score = 3410;
  player.mined = 31;
  player.placed = 18;
  hud.select(LANTERN);
  player.progress = 0;
  player.swing = 0.6;

  // One keeper stands out on the deck, waving the victory home.
  const keeper = entities.villagers[0];
  if (keeper) {
    const spot2 = cellAt(2.6, 1.6);
    keeper.x = spot2.x + 0.5;
    keeper.y = top;
    keeper.z = spot2.z + 0.5;
    keeper.wave = 1;
    keeper.wait = 1;
    keeper.yaw = Math.PI * 0.5;
  }

  // Look down the deck from out over the void: planks underfoot, the joke of the whole village far below.
  const camera = {
    eye: [
      spot.x + ox * 11.5 + tx * -3.2,
      top + 4.0,
      spot.z + oz * 11.5 + tz * -3.2,
    ],
    look: [spot.x + ox * 2.4 + tx * -1.8, top - 7.2, spot.z + oz * 2.4 + tz * -1.8],
    up: [0, 1, 0],
    fov: 86,
  };
  // The avatar faces local +z; turn that toward the camera so the shot shows the builder, not his back.
  player.yaw = face(player.pos.x, player.pos.z, camera.eye[0], camera.eye[2]) - Math.PI / 2;
  player.target = { x: lamp.x, y: top, z: lamp.z, id: LANTERN, nx: 0, ny: -1, nz: 0 };

  // Rain all around the shot, one meteor cutting across the open sky, and sparks off the lanterns.
  const eye = camera.eye;
  const look = camera.look;
  for (let i = 0; i < 360; i += 1) {
    particles.rainDrop(
      eye[0] + (Math.random() - 0.5) * 44,
      look[1] - 26 + Math.random() * 40,
      eye[2] + (Math.random() - 0.5) * 44,
    );
  }
  const fw = norm(sub(look, eye));
  const right = norm(cross(fw, camera.up));
  const camUp = norm(cross(right, fw));
  particles.meteor(
    look[0] - right[0] * 9 + camUp[0] * 7 + fw[0] * 24,
    look[1] - right[1] * 9 + camUp[1] * 7 + fw[1] * 24,
    look[2] - right[2] * 9 + camUp[2] * 7 + fw[2] * 24,
  );
  particles.meteor(
    look[0] + right[0] * 12 + camUp[0] * 10 + fw[0] * 34,
    look[1] + right[1] * 12 + camUp[1] * 10 + fw[1] * 34,
    look[2] + right[2] * 12 + camUp[2] * 10 + fw[2] * 34,
  );
  for (const l of [lamp, lamp2]) {
    particles.sparkle(l.x + 0.5, top + 0.7, l.z + 0.5, 'beacon');
    particles.sparkle(l.x + 0.5, top + 0.4, l.z + 0.5, 'beacon');
    particles.sparkle(l.x + 0.5, top + 1.1, l.z + 0.5, 'beacon');
  }
  for (let i = 0; i < 12; i += 1) particles.sparkle(glow.x + 0.5, top + 0.6, glow.z + 0.5, 'beacon');
  particles.blockBit(stand.x + 0.5, top + 0.2, stand.z - 0.6, PLANKS, null, 0.5);

  // Birds wheel in the storm-lit air off both edges of the deck, so neither quarter is empty sky.
  for (let i = 0; i < 5; i += 1) {
    const b = entities.birds[i];
    if (!b) continue;
    b.cx = spot.x + ox * (4 + i * 2) + tx * (i % 2 === 0 ? -16 : 16);
    b.cz = spot.z + oz * (4 + i * 2) + tz * (i % 2 === 0 ? -16 : 16);
    b.cy = top - 1 + i * 1.6;
    b.radius = 4 + i;
    b.flap = i * 1.7;
  }

  // The victory beat: the village beacon is lit, a column of warm light climbing out of the storm.
  const beacon = world.beacon;
  beaconBeam(particles, beacon.x + 0.5, beacon.y + 1, beacon.z + 0.5, 30);
  for (let i = 0; i < 46; i += 1) {
    particles.sparkle(
      beacon.x + 0.5 + (Math.random() - 0.5) * 0.9,
      beacon.y + 1 + i * 0.75,
      beacon.z + 0.5 + (Math.random() - 0.5) * 0.9,
      'beacon',
    );
  }
  for (let i = 0; i < 22; i += 1) {
    particles.sparkle(
      beacon.x + 0.5 + (Math.random() - 0.5) * 7,
      beacon.y + 1 + Math.random() * 2,
      beacon.z + 0.5 + (Math.random() - 0.5) * 7,
      'beacon',
    );
  }

  // Crystal shards rise off the deck: the sky isle's low gravity, made visible.
  for (let i = 0; i < 46; i += 1) {
    const cell = cellAt(1 + Math.random() * 5, -2 + Math.random() * 4);
    shard(
      particles,
      cell.x + Math.random(),
      top + 0.4 + Math.random() * 6.5,
      cell.z + Math.random(),
      i % 3 === 0 ? [0.66, 0.9, 1] : [0.74, 0.6, 1],
    );
  }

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

// Boot and the one loop. The world is generated from ?seed= (or a random seed), the renderer draws one
// frame per animation frame, and the simulation runs in fixed 1/60 s steps so mining, weather and the
// gravity flip behave the same at any frame rate. Overlays cover title, pause, lost and won.
//
// ?shot=title|mining|flip|build stages one of the screenshot scenes instead of running the loop; it
// paints twice and then sets window.__shotReady, which the capture script waits for.
import {
  BEST_KEY, CAMERA, HOTBAR, LIVES, STEP, VIEW,
} from './config.js';
import { createAtlas } from './atlas.js';
import { createRenderer } from './renderer.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Entities } from './entities.js';
import { Weather } from './weather.js';
import { Audio } from './audio.js';
import { Particles } from './particles.js';
import { Hud } from './hud.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;
const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

// ------------------------------------------------------------------ the world

const canvas = $('game');
const atlas = createAtlas();
const renderer = createRenderer(canvas, atlas);
const world = new World(seed);
world.uv = atlas.uv;
renderer.setWorld(world);

const game = {
  world,
  time: 0,
  mode: 'title',
  renderCamera: null,
  cameraOverride: null,
};
const audio = new Audio();
const particles = new Particles(atlas);
const weather = new Weather();
const player = new Player(game);
const entities = new Entities(world);
game.audio = audio;
game.particles = particles;
game.weather = weather;
game.player = player;
game.entities = entities;

weather.update(0, game);
const hud = new Hud(game);
game.hud = hud;
window.__skyfall = game;

// Blocks that leave the world on their own (the sky rim eroding) throw chips and dust.
world.onRemoved = (x, y, z, id, byPlayer) => {
  if (byPlayer) return;
  particles.blockBit(x + 0.5, y + 0.5, z + 0.5, id, [0.55, 0.56, 0.76], 0.9);
};

const boxUV = (() => {
  const uv = renderer.uvWhite;
  return { u: (uv.u0 + uv.u1) / 2, v: (uv.v0 + uv.v1) / 2 };
})();

// ------------------------------------------------------------------ HUD and overlays

const overlays = { title: $('title'), pause: $('pause'), won: $('won'), lost: $('lost') };
const overlayFor = { title: 'title', play: null, paused: 'pause', won: 'won', lost: 'lost' };

function setMode(mode) {
  game.mode = mode;
  const visible = overlayFor[mode] ?? null;
  for (const [name, el] of Object.entries(overlays)) el.classList.toggle('hidden', name !== visible);
  if (mode === 'play' || mode === 'paused') hud.show(); else hud.hide();
  if (mode === 'title') refreshBest();
}

function statsHtml() {
  const s = hud.stats();
  return [
    [s.crystals, 'CRYSTALS'],
    [s.score, 'SCORE'],
    [s.mined, 'MINED'],
    [s.placed, 'BUILT'],
  ].map(([value, label]) => `<div><b>${value}</b><span>${label}</span></div>`).join('');
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function refreshBest() {
  const best = readBest();
  $('best').textContent = best > 0 ? `BEST SCORE ${best}` : '';
}

function noteBest() {
  try {
    const best = readBest();
    if (player.score > best) window.localStorage.setItem(BEST_KEY, String(player.score));
  } catch {
    // Storage may be off; the best then lasts this visit only.
  }
}

game.win = () => {
  if (game.mode !== 'play') return;
  noteBest();
  audio.play('win');
  $('won-stats').innerHTML = statsHtml();
  setMode('won');
  if (document.pointerLockElement) document.exitPointerLock();
};

game.lose = () => {
  if (game.mode !== 'play') return;
  noteBest();
  audio.play('lose');
  $('lost-stats').innerHTML = statsHtml();
  setMode('lost');
  if (document.pointerLockElement) document.exitPointerLock();
};

// ------------------------------------------------------------------ input

const keys = new Set();
let leftDown = false;
let placeQueued = false;
let accumulator = 0;
let lastFrame = performance.now();

function lockPointer() {
  if (game.mode !== 'play' || document.pointerLockElement === canvas) return;
  try {
    const request = canvas.requestPointerLock();
    if (request && typeof request.catch === 'function') request.catch(() => {});
  } catch {
    // A browser that refuses pointer lock still plays with the keys; looking needs a reload with it on.
  }
}

function beginRun() {
  audio.ensure();
  player.reset();
  // Reset in place: every other module holds the same Weather instance.
  Object.assign(game.weather, new Weather());
  game.weather.update(0, game);
  particles.clear();
  game.time = 0;
  game.cameraOverride = null;
  accumulator = 0;
  lastFrame = performance.now();
  setMode('play');
  lockPointer();
}

function resumeRun() {
  setMode('play');
  lastFrame = performance.now();
  lockPointer();
}

function togglePause() {
  if (game.mode === 'play') {
    setMode('paused');
    if (document.pointerLockElement) document.exitPointerLock();
  } else if (game.mode === 'paused') {
    resumeRun();
  }
}

function toggleMute() {
  audio.ensure();
  audio.setMuted(!audio.muted);
  hud.flash(audio.muted ? 'Sound muted' : 'Sound on', 1.4);
}

function readInput() {
  return {
    forward: (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0),
    strafe: (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0),
    jump: keys.has('Space'),
    sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    dig: leftDown,
    place: placeQueued,
    flip: false,
  };
}

$('start').addEventListener('click', beginRun);
$('retry').addEventListener('click', beginRun);
$('again').addEventListener('click', beginRun);
$('resume').addEventListener('click', resumeRun);

window.addEventListener('keydown', (event) => {
  const code = event.code;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(code)) event.preventDefault();

  if (code === 'KeyM') { toggleMute(); return; }
  if (code === 'Escape') { togglePause(); return; }
  if ((game.mode === 'lost' || game.mode === 'won') && code === 'KeyR') { beginRun(); return; }
  if (game.mode === 'title' && (code === 'Enter' || code === 'Space')) { beginRun(); return; }
  if (game.mode === 'paused' && (code === 'Enter' || code === 'Space')) { resumeRun(); return; }

  if (game.mode === 'play' && !event.repeat) {
    if (code === 'KeyE') { player.interact(); return; }
    if (code.startsWith('Digit')) {
      const n = Number.parseInt(code.slice(5), 10);
      if (n >= 1 && n <= HOTBAR.length) hud.select(HOTBAR[n - 1]);
      return;
    }
  }
  keys.add(code);
});

window.addEventListener('keyup', (event) => { keys.delete(event.code); });
window.addEventListener('blur', () => { keys.clear(); leftDown = false; });

canvas.addEventListener('mousedown', (event) => {
  if (game.mode !== 'play') return;
  if (document.pointerLockElement !== canvas) { lockPointer(); return; }
  if (event.button === 0) leftDown = true;
  else if (event.button === 2) placeQueued = true;
});
window.addEventListener('mouseup', (event) => { if (event.button === 0) leftDown = false; });
window.addEventListener('contextmenu', (event) => event.preventDefault());

document.addEventListener('mousemove', (event) => {
  if (game.mode === 'play' && document.pointerLockElement === canvas) {
    player.nudgeLook(event.movementX * 0.0023, -event.movementY * 0.0023);
  }
});

canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  player.zoom = Math.max(CAMERA.min, Math.min(CAMERA.max, player.zoom + Math.sign(event.deltaY) * 0.8));
}, { passive: false });

document.addEventListener('pointerlockchange', () => {
  // Escape leaves pointer lock before the page sees the key: treat that as a pause too.
  if (document.pointerLockElement !== canvas && game.mode === 'play') togglePause();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.mode === 'play') togglePause();
});

// ------------------------------------------------------------------ cameras and the scene

function titleCamera() {
  const vx = world.village.x;
  const vz = world.village.z;
  const a = 0.72 + game.time * 0.03;
  return {
    eye: [vx + Math.cos(a) * 46, 50, vz + Math.sin(a) * 46],
    look: [vx + 2, 47, vz - 2],
    up: [0, 1, 0],
    fov: 64,
  };
}

function resolveCamera() {
  if (game.cameraOverride) return game.cameraOverride;
  if (game.mode === 'title') return titleCamera();
  return player.camera();
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function norm(v) { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }

function buildScene(camera) {
  const sky = game.weather.sky;
  game.renderCamera = camera.eye;

  const forward = norm(sub(camera.look, camera.eye));
  let right = cross(forward, camera.up);
  if (Math.hypot(right[0], right[1], right[2]) < 1e-4) right = [1, 0, 0];
  right = norm(right);
  const up = norm(cross(right, forward));
  const built = particles.build(right, up);

  return {
    eye: camera.eye,
    look: camera.look,
    up: camera.up,
    fov: camera.fov ?? CAMERA.fov,
    fog: sky.fog,
    fogNear: 70,
    fogFar: 210,
    drawDistance: 130,
    sunDir: sky.sunDir,
    sunColor: sky.sunColor,
    skyTop: sky.skyTop,
    skyHorizon: sky.skyHorizon,
    night: sky.night,
    storm: sky.storm,
    rainbow: sky.rainbow,
    flash: game.weather.flash,
    time: game.time,
    wind: sky.wind,
    day: sky.light,
    entityMesh: entities.build(game, boxUV),
    selection: game.mode === 'play' && player.target ? [player.target.x, player.target.y, player.target.z] : null,
    particles: built.additive,
    softParticles: built.soft,
  };
}

// ------------------------------------------------------------------ the loop

function stepSimulation(dt) {
  game.time += dt;
  player.update(dt, readInput());
  placeQueued = false;
  if (game.mode !== 'play') return;
  weather.update(dt, game);
  entities.update(dt, game);
  particles.update(dt, game);
  world.update(dt);
  audio.update(dt, game);
}

function frame(now) {
  requestAnimationFrame(frame);
  const raw = Math.min((now - lastFrame) / 1000, MAX_FRAME);
  lastFrame = now;

  if (game.mode === 'play') {
    accumulator += raw;
    let steps = 0;
    while (accumulator >= STEP && steps < 8) {
      stepSimulation(STEP);
      accumulator -= STEP;
      steps += 1;
      if (game.mode !== 'play') break;
    }
    if (steps === 8) accumulator = 0;
  } else {
    accumulator = 0;
    if (game.mode === 'title') game.time += raw * 0.6;
  }

  hud.update(raw);
  renderer.draw(buildScene(resolveCamera()));
}

// ------------------------------------------------------------------ boot

refreshBest();

if (shot) {
  const staged = stageShot(shot, game);
  setMode(staged.mode ?? 'play');
  game.cameraOverride = staged.camera ?? null;
  if (staged.hud === false) hud.hide();
  hud.update(0);
  let painted = 0;
  const paint = () => {
    renderer.draw(buildScene(staged.camera ?? resolveCamera()));
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  setMode('title');
  hud.update(0);
  requestAnimationFrame(frame);
}

void VIEW;
void LIVES;

// The player: a body that walks the meadow, falls up at the shrine, mines and places blocks with the
// same rules under either gravity, and holds the run's crystals, blocks, score and lives. It also
// computes the third-person camera, including the roll that turns the view over when gravity flips.
import {
  AIR, BEACON, BLOCKS, CAMERA, CRYSTALS_TO_WIN, LIVES, PLAYER, STEP, WATER, WORLD,
} from './config.js';

const EPS = 1e-4;
const HALF = PLAYER.width / 2;
const HEIGHT = PLAYER.height;

export class Player {
  constructor(game) {
    this.game = game;
    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = -0.15;
    this.gravity = 1;
    this.roll = 0;
    this.onGround = false;
    this.target = null;
    this.progress = 0;
    this.sincePlace = 0;
    this.sinceFlip = 0;
    this.flipAnim = 0;
    this.walkPhase = 0;
    this.swing = 0;
    this.zoom = CAMERA.distance;
    this.inv = {};
    this.reset();
  }

  reset() {
    const { world } = this.game;
    this.pos.x = world.spawn.x;
    this.pos.y = world.spawn.y;
    this.pos.z = world.spawn.z;
    this.vel.x = 0; this.vel.y = 0; this.vel.z = 0;
    this.gravity = 1;
    this.roll = 0;
    this.yaw = Math.PI * 0.5;
    this.pitch = -0.18;
    this.crystals = 0;
    this.score = 0;
    this.lives = LIVES;
    this.mined = 0;
    this.placed = 0;
    this.inv = { 12: 24, 4: 16, 2: 12, 5: 8, 13: 4, 21: 6 };
    this.onGround = false;
    this.target = null;
    this.progress = 0;
    this.sinceFlip = 0;
    this.finished = false;
  }

  get eye() {
    return { x: this.pos.x, y: this.pos.y + PLAYER.eye, z: this.pos.z };
  }

  /** The unit vector the camera looks along, from yaw and pitch. */
  forward() {
    const cp = Math.cos(this.pitch);
    return { x: Math.cos(this.yaw) * cp, y: Math.sin(this.pitch), z: Math.sin(this.yaw) * cp };
  }

  nudgeLook(dx, dy) {
    this.yaw += dx;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy));
  }

  aabbOverlaps(x, y, z) {
    const minX = Math.floor(x - HALF + EPS);
    const maxX = Math.floor(x + HALF - EPS);
    const minY = Math.floor(y + EPS);
    const maxY = Math.floor(y + HEIGHT - EPS);
    const minZ = Math.floor(z - HALF + EPS);
    const maxZ = Math.floor(z + HALF - EPS);
    for (let by = minY; by <= maxY; by += 1) {
      for (let bz = minZ; bz <= maxZ; bz += 1) {
        for (let bx = minX; bx <= maxX; bx += 1) {
          if (this.game.world.solid(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  /** Move along one axis and stop against the first solid block. */
  moveAxis(axis, delta) {
    if (delta === 0) return false;
    const { world } = this.game;
    const before = this.pos[axis];
    this.pos[axis] = before + delta;
    if (!this.aabbOverlaps(this.pos.x, this.pos.y, this.pos.z)) return false;
    const step = Math.sign(delta);
    if (axis === 'y') {
      const top = this.pos.y + HEIGHT;
      const foot = this.pos.y;
      // Snap out of the block: whichever face the body came from.
      const cell = step > 0 ? Math.floor(top - EPS) : Math.floor(foot + EPS);
      this.pos.y = step > 0 ? cell - HEIGHT - EPS : cell + 1 + EPS;
      this.onGround = step === -this.gravity;
      this.vel.y = 0;
    } else {
      const edge = this.pos[axis] + step * HALF;
      const cell = Math.floor(edge);
      this.pos[axis] = step > 0 ? cell - HALF - EPS : cell + 1 + HALF + EPS;
      this.vel[axis] = 0;
    }
    // If snapping left us inside something (a corner), step back to the last good spot.
    if (this.aabbOverlaps(this.pos.x, this.pos.y, this.pos.z)) this.pos[axis] = before;
    return true;
  }

  /** Walk the world with a ray and find the block under the crosshair, plus the face it hit. */
  raycast(maxDistance = PLAYER.reach) {
    const eye = this.eye;
    const dir = this.forward();
    let x = Math.floor(eye.x);
    let y = Math.floor(eye.y);
    let z = Math.floor(eye.z);
    const stepX = Math.sign(dir.x);
    const stepY = Math.sign(dir.y);
    const stepZ = Math.sign(dir.z);
    const tDeltaX = stepX ? Math.abs(1 / dir.x) : Infinity;
    const tDeltaY = stepY ? Math.abs(1 / dir.y) : Infinity;
    const tDeltaZ = stepZ ? Math.abs(1 / dir.z) : Infinity;
    const bound = (v, s, o) => (s > 0 ? Math.floor(v) + 1 - v : v - Math.floor(v));
    let tMaxX = stepX ? bound(eye.x, stepX) * tDeltaX : Infinity;
    let tMaxY = stepY ? bound(eye.y, stepY) * tDeltaY : Infinity;
    let tMaxZ = stepZ ? bound(eye.z, stepZ) * tDeltaZ : Infinity;
    let normal = { x: 0, y: 0, z: 0 };
    let t = 0;
    for (let i = 0; i < 120; i += 1) {
      const id = this.game.world.get(x, y, z);
      const block = BLOCKS[id];
      if (id !== AIR && !block.liquid) {
        return { x, y, z, id, nx: normal.x, ny: normal.y, nz: normal.z };
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX; t = tMaxX; tMaxX += tDeltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (tMaxY < tMaxZ) {
        y += stepY; t = tMaxY; tMaxY += tDeltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ; t = tMaxZ; tMaxZ += tDeltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
      if (t > maxDistance) break;
    }
    return null;
  }

  near(point, radius = 3.2) {
    return Math.hypot(this.pos.x - point.x, this.pos.y - point.y, this.pos.z - point.z) < radius;
  }

  /** Flip gravity at whichever shrine is within reach. Returns false when there is none. */
  tryFlip() {
    const { world, audio } = this.game;
    if (this.sinceFlip <= 0 && this.near(world.shrine, 4)) {
      this.doFlip(1);
      audio.play('flip');
      return true;
    }
    if (this.sinceFlip <= 0 && this.near(world.skyShrine, 4)) {
      this.doFlip(-1);
      audio.play('flip');
      return true;
    }
    return false;
  }

  doFlip(sign) {
    this.gravity = sign === 1 ? -1 : 1;
    // A short cooldown keeps one press from flipping straight back on the next frame.
    this.sinceFlip = 0.8;
    this.flipAnim = 1;
    this.vel.y = -this.gravity * 2.5;
    this.onGround = false;
  }

  interact() {
    const { world, hud } = this.game;
    if (this.near(world.shrine, 4) || this.near(world.skyShrine, 4)) {
      if (this.tryFlip()) return;
    }
    if (this.near(world.beacon, 4.5)) {
      if (this.crystals >= CRYSTALS_TO_WIN) this.game.win();
      else hud.flash(`The beacon needs ${CRYSTALS_TO_WIN - this.crystals} more sky crystals`);
    }
  }

  update(dt, input) {
    const { world, audio } = this.game;
    this.sincePlace = Math.max(0, this.sincePlace - dt);
    this.sinceFlip = Math.max(0, this.sinceFlip - dt);
    this.flipAnim = Math.max(0, this.flipAnim - dt * 1.8);

    const targetRoll = this.gravity > 0 ? 0 : Math.PI;
    let diff = targetRoll - this.roll;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.roll += diff * Math.min(1, dt * 6);

    // Desired horizontal velocity from the keys, relative to where the camera looks.
    const f = input.forward || 0;
    const s = input.strafe || 0;
    const len = Math.hypot(f, s) || 1;
    const speed = (input.sprint ? PLAYER.sprint : PLAYER.speed) * (len > 1 ? 1 : len);
    const fx = Math.cos(this.yaw);
    const fz = Math.sin(this.yaw);
    const desiredX = ((f / len) * fx - (s / len) * fz) * speed;
    const desiredZ = ((f / len) * fz + (s / len) * fx) * speed;
    const k = 1 - Math.exp(-(this.onGround ? 16 : 5) * dt);
    this.vel.x += (desiredX - this.vel.x) * k;
    this.vel.z += (desiredZ - this.vel.z) * k;

    // The sky isle floats in thin, low-gravity air: jumps carry higher and falls drift slower there.
    const buoyant = this.gravity < 0;
    const jumpPower = buoyant ? PLAYER.jump * 1.35 : PLAYER.jump;
    const gravityPull = buoyant ? PLAYER.gravity * 0.55 : PLAYER.gravity;
    if (input.jump && this.onGround) {
      // A jump pushes against gravity: up (+y) when gravity pulls down, down (-y) at the sky shrine.
      this.vel.y = this.gravity * jumpPower;
      this.onGround = false;
      audio.play('jump');
    }
    this.vel.y -= this.gravity * gravityPull * dt;
    const terminal = buoyant ? PLAYER.terminal * 0.7 : PLAYER.terminal;
    this.vel.y = Math.max(-terminal, Math.min(terminal, this.vel.y));

    this.onGround = false;
    this.moveAxis('x', this.vel.x * dt);
    this.moveAxis('z', this.vel.z * dt);
    this.moveAxis('y', this.vel.y * dt);

    if (this.onGround && Math.hypot(this.vel.x, this.vel.z) > 0.5) {
      this.walkPhase += dt * Math.hypot(this.vel.x, this.vel.z) * 2.2;
    }

    this.target = this.raycast();
    if (input.dig && this.target) {
      const block = BLOCKS[this.target.id];
      const speedFactor = world.isSoft(this.target.id) ? 2.6 : 1;
      this.progress += dt * speedFactor / Math.max(0.2, block.hardness);
      this.swing += dt * 12;
      if (this.progress >= 1) {
        this.breakTarget();
      }
    } else {
      this.progress = 0;
      this.swing *= 0.8;
    }
    if (input.place) this.placeTarget();
    if (input.flip) this.tryFlip();

    // Out past the isles, either way: a life is gone.
    if (this.pos.y < -14 || this.pos.y > WORLD.sy + 16) this.fall();
  }

  breakTarget() {
    const { world, audio, particles } = this.game;
    const t = this.target;
    if (!t) return;
    const id = world.get(t.x, t.y, t.z);
    if (id === AIR) return;
    this.progress = 0;
    const broken = world.breakBlock(t.x, t.y, t.z, true);
    if (!broken) return;
    this.mined += 1;
    this.score += broken === 11 ? 250 : broken === 10 ? 120 : broken === 9 ? 60 : 10;
    this.inv[broken] = (this.inv[broken] || 0) + 1;
    if (broken === 11) {
      this.crystals += 1;
      audio.play('crystal');
      for (let i = 0; i < 26; i += 1) particles.sparkle(t.x + 0.5, t.y + 0.5, t.z + 0.5, 'crystal');
      this.game.hud.banner(`Sky crystal ${this.crystals} of ${CRYSTALS_TO_WIN}`, 2.2);
    } else {
      audio.play(BLOCKS[broken].hardness > 1 ? 'clink' : 'dig');
      const color = broken === 9 ? [1, 0.8, 0.3] : broken === 10 ? [0.4, 0.9, 1] : null;
      for (let i = 0; i < 7; i += 1) particles.blockBit(t.x + 0.5, t.y + 0.5, t.z + 0.5, broken, color);
    }
    this.target = this.raycast();
  }

  placeTarget() {
    const { world, audio, particles } = this.game;
    if (this.sincePlace > 0) return;
    const t = this.target;
    if (!t) return;
    const slot = this.game.hud.selectedBlock;
    const count = this.inv[slot] || 0;
    if (count <= 0) {
      this.game.hud.flash('No blocks of that kind: mine some first');
      return;
    }
    const x = t.x + t.nx;
    const y = t.y + t.ny;
    const z = t.z + t.nz;
    if (world.get(x, y, z) !== AIR && !BLOCKS[world.get(x, y, z)].liquid) return;
    // Never entomb the player.
    const px = this.pos.x; const py = this.pos.y; const pz = this.pos.z;
    const dx = Math.abs(px - (x + 0.5));
    const dz = Math.abs(pz - (z + 0.5));
    const dy = py < y + 1 && py + HEIGHT > y;
    if (dx < HALF + 0.5 && dz < HALF + 0.5 && dy) return;
    if (!world.placeBlock(x, y, z, slot)) return;
    this.inv[slot] -= 1;
    this.placed += 1;
    this.score += 5;
    this.sincePlace = 0.16;
    audio.play('place');
    for (let i = 0; i < 4; i += 1) particles.blockBit(x + 0.5, y + 0.5, z + 0.5, slot, null, 0.5);
  }

  fall() {
    const { audio, hud, particles } = this.game;
    this.lives -= 1;
    audio.play('fall');
    hud.flash('Lost to the void: a life slips away', 2.4);
    if (this.lives <= 0) {
      this.game.lose();
      return;
    }
    // Come back at the shrine that matches the way gravity is pulling now.
    const shrine = this.gravity < 0 ? this.game.world.skyShrine : this.game.world.shrine;
    const lift = this.gravity < 0 ? 2 : 1;
    this.pos = { x: shrine.x + 0.5, y: shrine.y + lift, z: shrine.z + 2.5 };
    this.vel = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < 18; i += 1) particles.sparkle(this.pos.x, this.pos.y + 0.5, this.pos.z, 'respawn');
  }

  /** Third-person camera: orbits the body, rolls with gravity, and pulls in through walls. */
  camera() {
    const dir = this.forward();
    const target = {
      x: this.pos.x,
      y: this.pos.y + PLAYER.eye * 0.9,
      z: this.pos.z,
    };
    const dist = this.zoom;
    let eye = {
      x: target.x - dir.x * dist,
      y: target.y - dir.y * dist,
      z: target.z - dir.z * dist,
    };
    // Keep the camera out of the terrain: sample back from the head toward the camera.
    let safe = 1;
    for (let i = 1; i <= 16; i += 1) {
      const t = i / 16;
      const px = target.x - dir.x * dist * t;
      const py = target.y - dir.y * dist * t;
      const pz = target.z - dir.z * dist * t;
      if (this.game.world.solid(Math.floor(px), Math.floor(py), Math.floor(pz))) {
        safe = Math.max(0.12, (i - 1) / 16);
        break;
      }
    }
    eye = {
      x: target.x - dir.x * dist * safe,
      y: target.y - dir.y * dist * safe,
      z: target.z - dir.z * dist * safe,
    };
    const roll = this.roll;
    const up = { x: Math.sin(roll) * dir.z, y: Math.cos(roll), z: -Math.sin(roll) * dir.x };
    const uLen = Math.hypot(up.x, up.y, up.z) || 1;
    up.x /= uLen; up.y /= uLen; up.z /= uLen;
    return { eye: [eye.x, eye.y, eye.z], look: [target.x, target.y, target.z], up: [up.x, up.y, up.z] };
  }

  /** Where the body is and which way it faces, for the avatar boxes. */
  avatar() {
    return {
      x: this.pos.x, y: this.pos.y, z: this.pos.z,
      yaw: this.yaw, gravity: this.gravity,
      walk: this.walkPhase, swing: this.swing,
      dig: this.progress > 0,
    };
  }
}

export { HALF, HEIGHT, STEP };

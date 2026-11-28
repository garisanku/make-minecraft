// The sky over the isles: a full day turning from gold to blue to starfield, and the sky storm that
// rolls in every three minutes with rain, lightning and meteors, then leaves a rainbow behind.
import {
  COLORS, DAY_LENGTH, RAINBOW_LENGTH, START_HOUR, STORM_EVERY, STORM_LENGTH,
} from './config.js';

const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const clamp01 = (t) => Math.max(0, Math.min(1, t));

function mixColor(a, b, t) {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

export class Weather {
  constructor() {
    this.hour = START_HOUR;
    this.light = 1;
    this.night = 0;
    this.sunDir = [0.4, 0.8, 0.3];
    this.phase = 'clear';
    this.phaseTime = 0;
    this.stormIn = STORM_EVERY;
    this.flash = 0;
    this.rainbow = 0;
    this.wind = 1;
    this.rainTimer = 0;
    this.lightningIn = 3;
    this.meteorIn = 0.8;
    this.thunder = 0;
    this.rainLevel = 0;
  }

  get storming() {
    return this.phase === 'storm';
  }

  /** The next big weather beat, as the HUD shows it. */
  get forecast() {
    if (this.phase === 'storm') return `SKY STORM ${Math.ceil(STORM_LENGTH - this.phaseTime)}s`;
    if (this.phase === 'rainbow') return `RAINBOW ${Math.ceil(RAINBOW_LENGTH - this.phaseTime)}s`;
    return `SKY STORM IN ${Math.floor(this.stormIn / 60)}:${String(Math.floor(this.stormIn % 60)).padStart(2, '0')}`;
  }

  update(dt, game) {
    this.hour = (this.hour + dt / DAY_LENGTH) % 1;
    this.phaseTime += dt;
    this.flash = Math.max(0, this.flash - dt * 4.5);

    if (this.phase === 'clear') {
      this.stormIn -= dt;
      if (this.stormIn <= 0) {
        this.phase = 'storm';
        this.phaseTime = 0;
        this.stormIn = STORM_EVERY;
        game.hud.banner('SKY STORM: the isles go dark', 3);
        game.audio.play('thunder');
      }
    } else if (this.phase === 'storm') {
      if (this.phaseTime > STORM_LENGTH) {
        this.phase = 'rainbow';
        this.phaseTime = 0;
        game.hud.banner('The storm breaks: a rainbow over the isles', 3.5);
      }
    } else if (this.phase === 'rainbow') {
      if (this.phaseTime > RAINBOW_LENGTH) {
        this.phase = 'clear';
        this.phaseTime = 0;
      }
    }

    const stormTarget = this.phase === 'storm' ? 1 : 0;
    this.rainLevel += (stormTarget - this.rainLevel) * Math.min(1, dt * 1.4);
    this.rainbow = this.phase === 'rainbow'
      ? Math.sin(clamp01(this.phaseTime / RAINBOW_LENGTH) * Math.PI) * 0.95
      : 0;

    // Sun, moonlight and the palette of the sky.
    const angle = (this.hour - 0.25) * Math.PI * 2;
    const elevation = Math.sin(angle);
    this.sunDir = normalize([Math.cos(angle), elevation, 0.32]);
    const dayT = clamp01(elevation / 0.35);
    const duskT = clamp01(1 - Math.abs(elevation) / 0.35);
    const nightT = clamp01(-elevation / 0.3);
    let skyTop = mixColor(COLORS.skyDay, [0.24, 0.36, 0.72], smooth(dayT) * 0.4);
    let skyHorizon = mixColor(COLORS.skyDay, COLORS.skyDusk, 0.55 + duskT * 0.45);
    skyTop = mixColor(skyTop, [0.4, 0.45, 0.9], duskT * 0.4);
    skyTop = mixColor(skyTop, COLORS.skyNight, smooth(nightT));
    skyHorizon = mixColor(skyHorizon, [0.9, 0.48, 0.42], duskT * 0.7);
    skyHorizon = mixColor(skyHorizon, [0.09, 0.12, 0.26], smooth(nightT));
    let fog = mixColor(COLORS.fogDay, COLORS.fogNight, smooth(nightT));
    fog = mixColor(fog, [0.75, 0.6, 0.55], duskT * 0.35);

    const storm = this.rainLevel;
    skyTop = mixColor(skyTop, [0.16, 0.19, 0.27], storm * 0.9);
    skyHorizon = mixColor(skyHorizon, [0.25, 0.28, 0.34], storm * 0.8);
    fog = mixColor(fog, [0.2, 0.23, 0.3], storm * 0.85);

    this.skyTop = skyTop;
    this.skyHorizon = skyHorizon;
    this.fog = fog;
    this.night = smooth(nightT) * (1 - storm * 0.7);
    this.light = Math.max(0.26, clamp01(0.3 + dayT * 0.8)) * (1 - storm * 0.4);
    this.sunColor = mixColor(COLORS.sun, [1, 0.68, 0.5], smooth(duskT));
    this.wind = 1 + storm * 2.4 + Math.sin(this.hour * 40) * 0.12;

    // Rain and lightning while the storm lasts, and meteors cutting through it.
    if (this.phase === 'storm') {
      this.rainTimer -= dt;
      if (this.rainTimer <= 0) {
        this.rainTimer = 0.012;
        const cam = game.renderCamera;
        if (cam) {
          for (let i = 0; i < 2; i += 1) {
            game.particles.rainDrop(
              cam[0] + (Math.random() - 0.5) * 42,
              cam[1] + 8 + Math.random() * 18,
              cam[2] + (Math.random() - 0.5) * 42,
            );
          }
        }
      }
      this.lightningIn -= dt;
      if (this.lightningIn <= 0) {
        this.lightningIn = 2.2 + Math.random() * 3.6;
        this.flash = 0.55 + Math.random() * 0.35;
        game.audio.play('thunder');
      }
      this.meteorIn -= dt;
      if (this.meteorIn <= 0) {
        this.meteorIn = 0.5 + Math.random() * 1.1;
        const cam = game.renderCamera;
        if (cam) {
          const x = cam[0] + (Math.random() - 0.5) * 46;
          const z = cam[2] + (Math.random() - 0.5) * 46;
          const y = cam[1] + 26 + Math.random() * 14;
          game.particles.meteor(x, y, z);
          game.particles.sparkle(x, y, z, 'beacon');
        }
      }
    }
  }

  /** Sky colours for the renderer, kept in one object so the shot code can pin the hour. */
  get sky() {
    return {
      skyTop: this.skyTop || COLORS.skyDay,
      skyHorizon: this.skyHorizon || COLORS.skyDay,
      fog: this.fog || COLORS.fogDay,
      storm: this.rainLevel,
      rainbow: this.rainbow,
      night: this.night,
      light: this.light,
      sunDir: this.sunDir,
      sunColor: this.sunColor || COLORS.sun,
      wind: this.wind,
    };
  }
}

function normalize(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

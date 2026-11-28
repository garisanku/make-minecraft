// All of the game's sound is synthesised here with the Web Audio API: a wind bed, the river's hush,
// birdsong by day, crickets by night, thunder for the storm, and one-shot cues for mining, placing,
// crystals, the flip, and winning or losing. No audio files, nothing sampled from another game.

export class Audio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.started = false;
    this.muted = false;
    this.birdTimer = 1.5;
    this.cricketTimer = 2;
    this.waterGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.noise = null;
  }

  /** Called from the first real user gesture: browsers will not start audio before one. */
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return true;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return false;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(this.ctx.destination);
      this.buildBeds();
      this.started = true;
      return true;
    } catch {
      this.ctx = null;
      return false;
    }
  }

  buildBeds() {
    const ctx = this.ctx;
    const seconds = 2;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i += 1) {
      last = last * 0.86 + (Math.random() * 2 - 1) * 0.14;
      data[i] = last;
    }
    this.noise = buffer;

    // Wind: filtered noise with a slow swell.
    const wind = ctx.createBufferSource();
    wind.buffer = buffer;
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 420;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.055;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();
    const swell = ctx.createOscillator();
    swell.frequency.value = 0.09;
    const swellGain = ctx.createGain();
    swellGain.gain.value = 180;
    swell.connect(swellGain).connect(this.windFilter.frequency);
    swell.start();

    // Water: a narrow band of noise, always faintly there.
    const water = ctx.createBufferSource();
    water.buffer = buffer;
    water.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 900;
    band.Q.value = 0.7;
    this.waterGain = ctx.createGain();
    this.waterGain.gain.value = 0.02;
    water.connect(band).connect(this.waterGain).connect(this.master);
    water.start();
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.value = muted ? 0 : 0.55;
  }

  /** A short tone with an envelope, the unit every cue is built from. */
  tone(freq, duration, type = 'sine', volume = 0.2, slideTo = null, delay = 0) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t + duration);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(gain).connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  noiseBurst(duration, volume, filterFreq, type = 'lowpass', delay = 0) {
    if (!this.ctx || !this.noise) return;
    const ctx = this.ctx;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + duration + 0.02);
  }

  play(name) {
    if (!this.ctx) return;
    switch (name) {
      case 'dig':
        this.noiseBurst(0.09, 0.16, 900);
        this.tone(120, 0.07, 'triangle', 0.1, 70);
        break;
      case 'clink':
        this.noiseBurst(0.08, 0.12, 2400, 'bandpass');
        this.tone(520, 0.16, 'triangle', 0.11, 340);
        break;
      case 'place':
        this.noiseBurst(0.06, 0.1, 700);
        this.tone(190, 0.09, 'square', 0.06, 140);
        break;
      case 'crystal':
        [880, 1174, 1568, 2093].forEach((f, i) => this.tone(f, 0.55, 'sine', 0.11, f, i * 0.06));
        break;
      case 'jump':
        this.tone(280, 0.12, 'sine', 0.06, 420);
        break;
      case 'flip':
        this.noiseBurst(0.6, 0.12, 500, 'bandpass');
        this.tone(300, 0.7, 'sine', 0.12, 60);
        [523, 784, 1046].forEach((f, i) => this.tone(f, 0.5, 'sine', 0.05, f, 0.12 + i * 0.08));
        break;
      case 'fall':
        this.tone(420, 0.9, 'sine', 0.16, 60);
        this.noiseBurst(0.7, 0.1, 300);
        break;
      case 'thunder':
        this.noiseBurst(1.7, 0.3, 220);
        this.noiseBurst(1.2, 0.16, 90, 'lowpass', 0.15);
        this.tone(52, 1.5, 'sine', 0.1, 38);
        break;
      case 'win':
        [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, 1.1, 'triangle', 0.1, f, i * 0.12));
        break;
      case 'lose':
        [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.9, 'sine', 0.13, f * 0.98, i * 0.2));
        break;
      case 'ui':
        this.tone(660, 0.08, 'sine', 0.07, 880);
        break;
      case 'bird':
        this.chirp();
        break;
      default:
        break;
    }
  }

  chirp() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const base = 1700 + Math.random() * 1500;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = t + i * (0.09 + Math.random() * 0.06);
      osc.type = 'sine';
      osc.frequency.setValueAtTime(base * (1 + Math.random() * 0.15), at);
      osc.frequency.exponentialRampToValueAtTime(base * 1.3, at + 0.07);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.045, at + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.09);
      osc.connect(gain).connect(this.master);
      osc.start(at);
      osc.stop(at + 0.12);
    }
  }

  cricket() {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    for (let i = 0; i < 3; i += 1) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const at = t + i * 0.055;
      osc.frequency.value = 4200 + Math.random() * 300;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.018, at + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
      osc.connect(gain).connect(this.master);
      osc.start(at);
      osc.stop(at + 0.05);
    }
  }

  /** Keep the beds breathing with the weather and the birdsong tied to the light. */
  update(dt, game) {
    if (!this.ctx || !this.started) return;
    const { weather, player } = game;
    const now = this.ctx.currentTime;
    const stormy = weather.phase === 'storm';
    const targetWind = stormy ? 0.24 : 0.055 + Math.sin(now * 0.15) * 0.015;
    if (this.windGain) this.windGain.gain.setTargetAtTime(targetWind, now, 0.8);
    if (this.windFilter) this.windFilter.frequency.setTargetAtTime(stormy ? 900 : 420, now, 0.9);
    const wf = game.world.waterfall;
    const nearWater = wf ? Math.max(0, 1 - Math.hypot(player.pos.x - wf.x, player.pos.z - wf.z) / 26) : 0.2;
    if (this.waterGain) this.waterGain.gain.setTargetAtTime(0.012 + nearWater * 0.045, now, 0.6);

    this.birdTimer -= dt;
    if (this.birdTimer <= 0) {
      this.birdTimer = (weather.night > 0.5 ? 4 + Math.random() * 6 : 1.4 + Math.random() * 3.4);
      if (weather.night < 0.55 && !stormy) this.chirp();
    }
    this.cricketTimer -= dt;
    if (this.cricketTimer <= 0) {
      this.cricketTimer = 1.2 + Math.random() * 2.6;
      if (weather.night > 0.45) this.cricket();
    }
  }
}

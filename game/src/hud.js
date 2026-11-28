// The heads-up display: crystals, score, lives, the clock and storm forecast, the hotbar, the mining
// meter and the one-line prompts and banners the world talks through. It only reads the game and
// touches the DOM; the rules stay in player.js, weather.js and world.js.
import {
  BEACON, BLOCKS, CRYSTALS_TO_WIN, HOTBAR, LIVES, PLAYER,
} from './config.js';

const SWATCH = {
  12: '#b9824c', // planks
  4: '#8b8d97', // cobble
  2: '#8a5c38', // loam
  5: '#e4cf96', // sand
  13: '#ffd98a', // lantern
  21: '#ffca6a', // glowstone
};

const $ = (id) => document.getElementById(id);

function clockText(hour) {
  const total = Math.round(((hour % 1) + 1) % 1 * 24 * 60);
  const h = Math.floor(total / 60) % 24;
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export class Hud {
  constructor(game) {
    this.game = game;
    this.selectedBlock = HOTBAR[0];
    this.bannerTimer = 0;
    this.flashTimer = 0;
    this.bannerEl = $('banner');
    this.flashEl = $('flash');
    this.promptEl = $('prompt');
    this.meterEl = $('mine-meter');
    this.fillEl = $('mine-fill');
    this.pipsEl = $('crystal-pips');
    this.hotbarEl = $('hotbar');
    this.slots = [];
    this.buildPips();
    this.buildHotbar();
    this.el = $('hud');
  }

  buildPips() {
    this.pipsEl.textContent = '';
    for (let i = 0; i < CRYSTALS_TO_WIN; i += 1) {
      const pip = document.createElement('i');
      this.pipsEl.appendChild(pip);
    }
    this.pips = [...this.pipsEl.children];
  }

  buildHotbar() {
    this.hotbarEl.textContent = '';
    this.slots = HOTBAR.map((id, index) => {
      const slot = document.createElement('div');
      slot.className = 'hotbar-slot';
      const key = document.createElement('span');
      key.className = 'key';
      key.textContent = String(index + 1);
      const swatch = document.createElement('span');
      swatch.className = 'swatch';
      swatch.style.background = SWATCH[id] || '#8b8d97';
      const name = document.createElement('span');
      name.className = 'name';
      name.textContent = BLOCKS[id].name;
      const count = document.createElement('span');
      count.className = 'count';
      count.textContent = '0';
      slot.append(key, swatch, name, count);
      slot.addEventListener('pointerdown', (event) => {
        event.stopPropagation();
        this.select(id);
      });
      this.hotbarEl.appendChild(slot);
      return { id, el: slot, count };
    });
    this.select(this.selectedBlock);
  }

  select(id) {
    if (!HOTBAR.includes(id)) return;
    this.selectedBlock = id;
    for (const slot of this.slots) slot.el.classList.toggle('selected', slot.id === id);
  }

  show() {
    this.el.classList.remove('hidden');
  }

  hide() {
    this.el.classList.add('hidden');
  }

  banner(message, seconds = 2.5) {
    this.bannerEl.textContent = message;
    this.bannerEl.classList.add('show');
    this.bannerTimer = seconds;
  }

  flash(message, seconds = 2) {
    this.flashEl.textContent = message;
    this.flashEl.classList.add('show');
    this.flashTimer = seconds;
  }

  /** Called every frame with the frame time, so messages fade even while paused. */
  update(dt) {
    const game = this.game;
    const player = game.player;
    const weather = game.weather;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerEl.classList.remove('show');
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      if (this.flashTimer <= 0) this.flashEl.classList.remove('show');
    }

    $('crystal-count').innerHTML = `${player.crystals}<span class="dim">/${CRYSTALS_TO_WIN}</span>`;
    this.pips.forEach((pip, i) => pip.classList.toggle('lit', i < player.crystals));
    $('score').textContent = String(player.score);
    $('lives').innerHTML = Array.from({ length: LIVES }, (_, i) => (
      `<span class="${i < player.lives ? '' : 'spent'}">♥</span>`
    )).join('');

    $('objective').textContent = player.crystals >= CRYSTALS_TO_WIN
      ? 'Light the village beacon'
      : `Mine ${CRYSTALS_TO_WIN} sky crystals from the inverted isle`;

    $('clock').textContent = clockText(weather.hour);
    $('forecast').textContent = weather.forecast;
    $('height').textContent = `ALT ${Math.round(player.pos.y)}`;

    for (const slot of this.slots) {
      slot.count.textContent = String(player.inv[slot.id] || 0);
    }

    const digging = player.progress > 0 && player.target;
    this.meterEl.classList.toggle('active', !!digging);
    this.fillEl.style.width = `${Math.min(100, Math.round((player.progress || 0) * 100))}%`;

    let prompt = '';
    const world = game.world;
    if (player.near(world.shrine, 4) || player.near(world.skyShrine, 4)) {
      prompt = 'E · flip gravity';
    } else if (player.near(world.beacon, 4.5)) {
      prompt = player.crystals >= CRYSTALS_TO_WIN
        ? 'E · light the beacon'
        : `The beacon needs ${CRYSTALS_TO_WIN - player.crystals} more sky crystals`;
    } else if (player.pos.y > 55) {
      prompt = 'The shrine below flips gravity back';
    }
    this.promptEl.textContent = prompt;
    this.promptEl.classList.toggle('show', prompt !== '');
  }

  /** Stats for the end screens. */
  stats() {
    const p = this.game.player;
    return {
      crystals: p.crystals,
      score: p.score,
      mined: p.mined,
      placed: p.placed,
      lives: p.lives,
    };
  }
}

export { LIVES, PLAYER, BEACON };

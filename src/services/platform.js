const { WIDTH, HEIGHT } = require('../constants');
const {
  REWARDED_AD_UNIT_ID,
  ALLOW_REWARDED_AD_SIMULATION
} = require('../config');

const DEFAULT_SHARE_IMAGE = 'assets/share/share-revenge-default.png';

const SOUND_CUES = Object.freeze({
  ui: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 420, endFrequency: 560, duration: 0.055, volume: 0.018 })
  ]),
  ui_confirm: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 520, endFrequency: 760, duration: 0.08, volume: 0.024 }),
    Object.freeze({ type: 'sine', frequency: 1040, endFrequency: 880, duration: 0.06, delay: 0.035, volume: 0.012 })
  ]),
  aim_start: Object.freeze([
    Object.freeze({ type: 'sine', frequency: 330, endFrequency: 420, duration: 0.07, volume: 0.016 })
  ]),
  aim_release: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 480, endFrequency: 260, duration: 0.075, volume: 0.025 })
  ]),
  aim_cancel: Object.freeze([
    Object.freeze({ type: 'sine', frequency: 220, endFrequency: 160, duration: 0.09, volume: 0.014 })
  ]),
  fire: Object.freeze([
    Object.freeze({ type: 'sawtooth', frequency: 145, endFrequency: 48, duration: 0.18, volume: 0.06 }),
    Object.freeze({ type: 'square', frequency: 310, endFrequency: 130, duration: 0.075, delay: 0.018, volume: 0.026 }),
    Object.freeze({ type: 'sine', frequency: 72, endFrequency: 42, duration: 0.22, delay: 0.035, volume: 0.038 })
  ]),
  bounce: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 180, endFrequency: 105, duration: 0.07, volume: 0.028 })
  ]),
  flare: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 540, endFrequency: 720, duration: 0.18, volume: 0.026 }),
    Object.freeze({ type: 'sine', frequency: 1080, endFrequency: 1320, duration: 0.26, delay: 0.04, volume: 0.012 })
  ]),
  hit: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 520, endFrequency: 250, duration: 0.1, volume: 0.045 }),
    Object.freeze({ type: 'square', frequency: 130, endFrequency: 80, duration: 0.12, volume: 0.025 })
  ]),
  critical: Object.freeze([
    Object.freeze({ type: 'square', frequency: 860, endFrequency: 430, duration: 0.12, volume: 0.058 }),
    Object.freeze({ type: 'triangle', frequency: 1260, endFrequency: 1680, duration: 0.18, delay: 0.035, volume: 0.034 }),
    Object.freeze({ type: 'sawtooth', frequency: 96, endFrequency: 42, duration: 0.28, volume: 0.043 })
  ]),
  combo: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 620, endFrequency: 880, duration: 0.1, volume: 0.038 }),
    Object.freeze({ type: 'triangle', frequency: 880, endFrequency: 1180, duration: 0.13, delay: 0.07, volume: 0.034 }),
    Object.freeze({ type: 'sine', frequency: 160, endFrequency: 96, duration: 0.16, volume: 0.022 })
  ]),
  bot_telegraph: Object.freeze([
    Object.freeze({ type: 'square', frequency: 680, endFrequency: 760, duration: 0.075, volume: 0.022 }),
    Object.freeze({ type: 'square', frequency: 820, endFrequency: 920, duration: 0.09, delay: 0.11, volume: 0.026 })
  ]),
  crater_followup: Object.freeze([
    Object.freeze({ type: 'sawtooth', frequency: 190, endFrequency: 76, duration: 0.16, volume: 0.038 }),
    Object.freeze({ type: 'triangle', frequency: 460, endFrequency: 760, duration: 0.12, delay: 0.035, volume: 0.026 }),
    Object.freeze({ type: 'sine', frequency: 930, endFrequency: 1160, duration: 0.15, delay: 0.09, volume: 0.02 })
  ]),
  ricochet_hit: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 430, endFrequency: 740, duration: 0.1, volume: 0.03 }),
    Object.freeze({ type: 'square', frequency: 980, endFrequency: 1320, duration: 0.13, delay: 0.06, volume: 0.026 }),
    Object.freeze({ type: 'sine', frequency: 180, endFrequency: 108, duration: 0.16, volume: 0.018 })
  ]),
  perfect_dodge: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 520, endFrequency: 820, duration: 0.1, volume: 0.032 }),
    Object.freeze({ type: 'triangle', frequency: 820, endFrequency: 1180, duration: 0.16, delay: 0.07, volume: 0.03 }),
    Object.freeze({ type: 'sine', frequency: 154, endFrequency: 210, duration: 0.14, volume: 0.018 })
  ]),
  finisher: Object.freeze([
    Object.freeze({ type: 'sawtooth', frequency: 108, endFrequency: 32, duration: 0.42, volume: 0.07 }),
    Object.freeze({ type: 'square', frequency: 720, endFrequency: 280, duration: 0.18, delay: 0.028, volume: 0.04 }),
    Object.freeze({ type: 'triangle', frequency: 1040, endFrequency: 1560, duration: 0.28, delay: 0.07, volume: 0.032 }),
    Object.freeze({ type: 'sine', frequency: 56, endFrequency: 28, duration: 0.5, delay: 0.04, volume: 0.048 })
  ]),
  miss: Object.freeze([
    Object.freeze({ type: 'sine', frequency: 150, endFrequency: 92, duration: 0.1, volume: 0.022 })
  ]),
  explosion: Object.freeze([
    Object.freeze({ type: 'sawtooth', frequency: 86, endFrequency: 34, duration: 0.28, volume: 0.058 }),
    Object.freeze({ type: 'triangle', frequency: 172, endFrequency: 58, duration: 0.18, delay: 0.03, volume: 0.028 })
  ]),
  victory: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 523, endFrequency: 659, duration: 0.12, volume: 0.035 }),
    Object.freeze({ type: 'triangle', frequency: 659, endFrequency: 784, duration: 0.12, delay: 0.12, volume: 0.035 }),
    Object.freeze({ type: 'triangle', frequency: 784, endFrequency: 1046, duration: 0.22, delay: 0.24, volume: 0.04 })
  ]),
  defeat: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 330, endFrequency: 220, duration: 0.17, volume: 0.029 }),
    Object.freeze({ type: 'sine', frequency: 196, endFrequency: 123, duration: 0.26, delay: 0.12, volume: 0.024 })
  ]),
  reward: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 660, endFrequency: 990, duration: 0.09, volume: 0.03 }),
    Object.freeze({ type: 'triangle', frequency: 990, endFrequency: 1320, duration: 0.12, delay: 0.08, volume: 0.028 })
  ]),
  share: Object.freeze([
    Object.freeze({ type: 'triangle', frequency: 620, endFrequency: 840, duration: 0.11, volume: 0.03 }),
    Object.freeze({ type: 'sine', frequency: 1240, endFrequency: 1480, duration: 0.16, delay: 0.08, volume: 0.016 })
  ])
});

const WEAPON_SOUND_CUES = Object.freeze({
  pistol: Object.freeze({
    fire: Object.freeze([
      Object.freeze({ type: 'sine', frequency: 340, endFrequency: 190, duration: 0.16, volume: 0.04 }),
      Object.freeze({ type: 'triangle', frequency: 660, endFrequency: 320, duration: 0.1, delay: 0.018, volume: 0.026 }),
      Object.freeze({ type: 'sine', frequency: 96, endFrequency: 54, duration: 0.22, delay: 0.03, volume: 0.028 })
    ]),
    hit: Object.freeze([
      Object.freeze({ type: 'sine', frequency: 720, endFrequency: 300, duration: 0.11, volume: 0.04 }),
      Object.freeze({ type: 'triangle', frequency: 230, endFrequency: 120, duration: 0.14, volume: 0.022 })
    ]),
    explosion: Object.freeze([
      Object.freeze({ type: 'sine', frequency: 180, endFrequency: 68, duration: 0.22, volume: 0.04 }),
      Object.freeze({ type: 'triangle', frequency: 480, endFrequency: 160, duration: 0.13, delay: 0.02, volume: 0.022 })
    ])
  }),
  rifle: Object.freeze({
    fire: Object.freeze([
      Object.freeze({ type: 'square', frequency: 260, endFrequency: 150, duration: 0.07, volume: 0.026 }),
      Object.freeze({ type: 'square', frequency: 300, endFrequency: 170, duration: 0.07, delay: 0.105, volume: 0.024 }),
      Object.freeze({ type: 'square', frequency: 340, endFrequency: 185, duration: 0.07, delay: 0.21, volume: 0.022 }),
      Object.freeze({ type: 'sine', frequency: 86, endFrequency: 46, duration: 0.28, volume: 0.028 })
    ]),
    hit: Object.freeze([
      Object.freeze({ type: 'square', frequency: 440, endFrequency: 180, duration: 0.1, volume: 0.038 }),
      Object.freeze({ type: 'triangle', frequency: 180, endFrequency: 88, duration: 0.15, volume: 0.024 })
    ]),
    explosion: Object.freeze([
      Object.freeze({ type: 'triangle', frequency: 210, endFrequency: 72, duration: 0.25, volume: 0.044 }),
      Object.freeze({ type: 'sine', frequency: 680, endFrequency: 260, duration: 0.12, delay: 0.03, volume: 0.02 })
    ])
  }),
  sniper: Object.freeze({
    fire: Object.freeze([
      Object.freeze({ type: 'square', frequency: 1480, endFrequency: 340, duration: 0.13, volume: 0.045 }),
      Object.freeze({ type: 'sine', frequency: 2140, endFrequency: 920, duration: 0.09, delay: 0.012, volume: 0.025 }),
      Object.freeze({ type: 'sawtooth', frequency: 102, endFrequency: 42, duration: 0.22, volume: 0.032 })
    ]),
    hit: Object.freeze([
      Object.freeze({ type: 'square', frequency: 1640, endFrequency: 460, duration: 0.15, volume: 0.052 }),
      Object.freeze({ type: 'triangle', frequency: 980, endFrequency: 1540, duration: 0.18, delay: 0.035, volume: 0.027 }),
      Object.freeze({ type: 'sine', frequency: 112, endFrequency: 48, duration: 0.22, volume: 0.028 })
    ]),
    explosion: Object.freeze([
      Object.freeze({ type: 'triangle', frequency: 880, endFrequency: 190, duration: 0.2, volume: 0.038 }),
      Object.freeze({ type: 'sine', frequency: 84, endFrequency: 36, duration: 0.26, volume: 0.03 })
    ])
  }),
  grenade: Object.freeze({
    fire: Object.freeze([
      Object.freeze({ type: 'triangle', frequency: 260, endFrequency: 108, duration: 0.15, volume: 0.04 }),
      Object.freeze({ type: 'square', frequency: 154, endFrequency: 70, duration: 0.25, delay: 0.025, volume: 0.036 }),
      Object.freeze({ type: 'sine', frequency: 70, endFrequency: 34, duration: 0.34, volume: 0.032 })
    ]),
    bounce: Object.freeze([
      Object.freeze({ type: 'triangle', frequency: 180, endFrequency: 84, duration: 0.1, volume: 0.038 }),
      Object.freeze({ type: 'sine', frequency: 92, endFrequency: 48, duration: 0.14, volume: 0.025 })
    ]),
    hit: Object.freeze([
      Object.freeze({ type: 'sawtooth', frequency: 140, endFrequency: 42, duration: 0.26, volume: 0.05 }),
      Object.freeze({ type: 'triangle', frequency: 320, endFrequency: 92, duration: 0.2, delay: 0.03, volume: 0.03 })
    ]),
    explosion: Object.freeze([
      Object.freeze({ type: 'sawtooth', frequency: 120, endFrequency: 32, duration: 0.34, volume: 0.06 }),
      Object.freeze({ type: 'triangle', frequency: 270, endFrequency: 74, duration: 0.23, delay: 0.025, volume: 0.032 })
    ])
  }),
  rocket: Object.freeze({
    fire: Object.freeze([
      Object.freeze({ type: 'sawtooth', frequency: 128, endFrequency: 42, duration: 0.38, volume: 0.07 }),
      Object.freeze({ type: 'square', frequency: 220, endFrequency: 86, duration: 0.24, delay: 0.025, volume: 0.034 }),
      Object.freeze({ type: 'sine', frequency: 58, endFrequency: 28, duration: 0.58, delay: 0.035, volume: 0.05 })
    ]),
    hit: Object.freeze([
      Object.freeze({ type: 'sawtooth', frequency: 104, endFrequency: 30, duration: 0.34, volume: 0.065 }),
      Object.freeze({ type: 'square', frequency: 520, endFrequency: 120, duration: 0.16, delay: 0.025, volume: 0.03 })
    ]),
    explosion: Object.freeze([
      Object.freeze({ type: 'sawtooth', frequency: 92, endFrequency: 26, duration: 0.5, volume: 0.075 }),
      Object.freeze({ type: 'triangle', frequency: 260, endFrequency: 54, duration: 0.3, delay: 0.02, volume: 0.035 }),
      Object.freeze({ type: 'sine', frequency: 48, endFrequency: 24, duration: 0.62, delay: 0.04, volume: 0.052 })
    ])
  }),
  flare: Object.freeze({
    fire: Object.freeze([
      Object.freeze({ type: 'triangle', frequency: 620, endFrequency: 980, duration: 0.22, volume: 0.032 }),
      Object.freeze({ type: 'sine', frequency: 1180, endFrequency: 1640, duration: 0.3, delay: 0.05, volume: 0.018 })
    ]),
    explosion: Object.freeze([
      Object.freeze({ type: 'triangle', frequency: 760, endFrequency: 1140, duration: 0.28, volume: 0.03 }),
      Object.freeze({ type: 'sine', frequency: 1320, endFrequency: 1760, duration: 0.32, delay: 0.04, volume: 0.018 })
    ])
  })
});

const ELEMENT_SOUND_OVERLAYS = Object.freeze({
  water: Object.freeze({
    fire: Object.freeze([Object.freeze({ type: 'sine', frequency: 780, endFrequency: 420, duration: 0.12, delay: 0.025, volume: 0.014 })]),
    hit: Object.freeze([Object.freeze({ type: 'sine', frequency: 920, endFrequency: 360, duration: 0.13, delay: 0.018, volume: 0.016 })]),
    explosion: Object.freeze([Object.freeze({ type: 'triangle', frequency: 580, endFrequency: 170, duration: 0.18, delay: 0.03, volume: 0.015 })])
  }),
  wood: Object.freeze({
    fire: Object.freeze([Object.freeze({ type: 'triangle', frequency: 420, endFrequency: 230, duration: 0.11, delay: 0.024, volume: 0.015 })]),
    hit: Object.freeze([Object.freeze({ type: 'square', frequency: 360, endFrequency: 125, duration: 0.12, delay: 0.02, volume: 0.016 })]),
    explosion: Object.freeze([Object.freeze({ type: 'triangle', frequency: 300, endFrequency: 92, duration: 0.2, delay: 0.025, volume: 0.016 })])
  }),
  metal: Object.freeze({
    fire: Object.freeze([Object.freeze({ type: 'sine', frequency: 1920, endFrequency: 1320, duration: 0.08, delay: 0.018, volume: 0.018 })]),
    hit: Object.freeze([Object.freeze({ type: 'square', frequency: 2080, endFrequency: 640, duration: 0.1, delay: 0.02, volume: 0.022 })]),
    explosion: Object.freeze([Object.freeze({ type: 'triangle', frequency: 1460, endFrequency: 360, duration: 0.14, delay: 0.02, volume: 0.018 })])
  }),
  earth: Object.freeze({
    bounce: Object.freeze([Object.freeze({ type: 'sine', frequency: 64, endFrequency: 34, duration: 0.16, delay: 0.015, volume: 0.022 })]),
    hit: Object.freeze([Object.freeze({ type: 'sawtooth', frequency: 88, endFrequency: 28, duration: 0.25, delay: 0.02, volume: 0.024 })]),
    explosion: Object.freeze([Object.freeze({ type: 'sine', frequency: 56, endFrequency: 24, duration: 0.36, delay: 0.03, volume: 0.03 })])
  }),
  fire: Object.freeze({
    fire: Object.freeze([Object.freeze({ type: 'square', frequency: 560, endFrequency: 180, duration: 0.13, delay: 0.02, volume: 0.018 })]),
    hit: Object.freeze([Object.freeze({ type: 'sawtooth', frequency: 340, endFrequency: 74, duration: 0.18, delay: 0.018, volume: 0.02 })]),
    explosion: Object.freeze([Object.freeze({ type: 'square', frequency: 420, endFrequency: 86, duration: 0.2, delay: 0.02, volume: 0.02 })])
  }),
  ice: Object.freeze({
    fire: Object.freeze([Object.freeze({ type: 'sine', frequency: 1520, endFrequency: 2240, duration: 0.12, delay: 0.018, volume: 0.018 })]),
    hit: Object.freeze([Object.freeze({ type: 'triangle', frequency: 1840, endFrequency: 2680, duration: 0.16, delay: 0.02, volume: 0.022 })]),
    explosion: Object.freeze([Object.freeze({ type: 'triangle', frequency: 1260, endFrequency: 2180, duration: 0.2, delay: 0.025, volume: 0.018 })])
  })
});

const MUSIC_PATTERNS = Object.freeze({
  lobby: Object.freeze({
    stepMs: 560,
    volume: 0.012,
    wave: 'triangle',
    notes: Object.freeze([262, 330, 392, 330, 294, 349, 392, 440]),
    bass: Object.freeze([65, 65, 73, 73, 82, 82, 73, 73]),
    accents: Object.freeze([0, 523, 0, 659, 0, 587, 0, 784])
  }),
  battle: Object.freeze({
    stepMs: 380,
    volume: 0.014,
    wave: 'triangle',
    notes: Object.freeze([220, 277, 330, 392, 247, 294, 370, 440]),
    bass: Object.freeze([55, 55, 62, 62, 49, 49, 62, 62]),
    accents: Object.freeze([0, 554, 0, 784, 0, 588, 0, 880])
  }),
  battle_clutch: Object.freeze({
    stepMs: 300,
    volume: 0.016,
    wave: 'square',
    notes: Object.freeze([294, 370, 440, 587, 330, 415, 494, 659]),
    bass: Object.freeze([49, 49, 55, 55, 62, 62, 73, 73]),
    accents: Object.freeze([0, 740, 0, 988, 0, 831, 0, 1175])
  }),
  result_win: Object.freeze({
    stepMs: 620,
    volume: 0.013,
    wave: 'triangle',
    notes: Object.freeze([392, 494, 587, 659, 784, 659, 587, 494]),
    bass: Object.freeze([98, 98, 123, 123, 147, 147, 123, 123]),
    accents: Object.freeze([0, 988, 0, 1318, 0, 1568, 0, 1318])
  }),
  result_loss: Object.freeze({
    stepMs: 680,
    volume: 0.01,
    wave: 'sine',
    notes: Object.freeze([330, 294, 247, 220, 196, 220, 247, 294]),
    bass: Object.freeze([82, 82, 73, 73, 65, 65, 73, 73]),
    accents: Object.freeze([0, 440, 0, 392, 0, 330, 0, 392])
  })
});

function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0));
}

function resolveSoundLayers(name, payload) {
  const detail = payload || {};
  const weaponProfile = WEAPON_SOUND_CUES[detail.weaponId];
  const weaponLayers = weaponProfile && weaponProfile[name];
  const baseLayers = weaponLayers || SOUND_CUES[name];
  if (!baseLayers) return null;
  const elementProfile = ELEMENT_SOUND_OVERLAYS[detail.element];
  const elementLayers = elementProfile && elementProfile[name];
  return elementLayers ? baseLayers.concat(elementLayers) : baseLayers;
}

class Platform {
  constructor() {
    this.isWechat = typeof wx !== 'undefined' && typeof wx.createCanvas === 'function';
    const root = typeof globalThis !== 'undefined' ? globalThis : {};
    this.canvas = this.isWechat ? (root.canvas || wx.createCanvas()) : document.getElementById('gameCanvas');
    this.ctx = this.canvas.getContext('2d');
    this.handlers = { start: [], move: [], end: [] };
    this.sharePayload = null;
    this.rewardedAdUnitId = root.DANDAN_WANGZHE_REWARDED_AD_UNIT_ID || REWARDED_AD_UNIT_ID || '';
    this.allowRewardedAdSimulation = Boolean(
      root.DANDAN_WANGZHE_ALLOW_REWARDED_AD_SIMULATION ||
      ALLOW_REWARDED_AD_SIMULATION
    );
    this.imageCache = {};
    this.audioContext = null;
    this.audioUnlocked = false;
    this.musicTimer = null;
    this.musicTheme = null;
    this.musicStep = 0;
    this.backdrop = { top: '#172c4b', bottom: '#5f416f' };
    this.fitMode = 'contain';
    this.initCanvas();
    this.bindInput();
    this.bindResize();
    this.enableShare();
  }

  initCanvas() {
    let screenWidth = WIDTH;
    let screenHeight = HEIGHT;
    let pixelRatio = 1;

    if (this.isWechat) {
      const info = wx.getSystemInfoSync();
      screenWidth = info.windowWidth || info.screenWidth || WIDTH;
      screenHeight = info.windowHeight || info.screenHeight || HEIGHT;
      pixelRatio = Math.min(info.pixelRatio || 1, 2);
    } else {
      screenWidth = window.innerWidth;
      screenHeight = window.innerHeight;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    }

    this.view = {
      screenWidth,
      screenHeight,
      scale: 1,
      offsetX: 0,
      offsetY: 0,
      pixelRatio
    };
    this.updateViewTransform();

    this.canvas.width = Math.floor(screenWidth * pixelRatio);
    this.canvas.height = Math.floor(screenHeight * pixelRatio);
    if (!this.isWechat) {
      this.canvas.style.width = `${screenWidth}px`;
      this.canvas.style.height = `${screenHeight}px`;
    }
  }

  updateViewTransform() {
    if (!this.view) return;
    const { screenWidth, screenHeight } = this.view;
    const scale = this.fitMode === 'cover'
      ? Math.max(screenWidth / WIDTH, screenHeight / HEIGHT)
      : Math.min(screenWidth / WIDTH, screenHeight / HEIGHT);
    this.view.scale = scale;
    this.view.offsetX = (screenWidth - WIDTH * scale) / 2;
    this.view.offsetY = (screenHeight - HEIGHT * scale) / 2;
  }

  setFitMode(mode) {
    const nextMode = mode === 'cover' ? 'cover' : 'contain';
    if (this.fitMode === nextMode) return;
    this.fitMode = nextMode;
    this.updateViewTransform();
  }

  bindInput() {
    const normalize = (clientX, clientY) => ({
      x: (clientX - this.view.offsetX) / this.view.scale,
      y: (clientY - this.view.offsetY) / this.view.scale
    });

    if (this.isWechat) {
      wx.onTouchStart((event) => {
        const touch = event.touches[0];
        this.emit('start', normalize(touch.clientX, touch.clientY));
      });
      wx.onTouchMove((event) => {
        const touch = event.touches[0];
        this.emit('move', normalize(touch.clientX, touch.clientY));
      });
      wx.onTouchEnd((event) => {
        const touch = event.changedTouches[0];
        this.emit('end', normalize(touch.clientX, touch.clientY));
      });
      return;
    }

    this.canvas.addEventListener('pointerdown', (event) => {
      this.canvas.setPointerCapture(event.pointerId);
      this.emit('start', normalize(event.clientX, event.clientY));
    });
    this.canvas.addEventListener('pointermove', (event) => {
      if (event.buttons) this.emit('move', normalize(event.clientX, event.clientY));
    });
    this.canvas.addEventListener('pointerup', (event) => {
      this.emit('end', normalize(event.clientX, event.clientY));
    });
    this.canvas.addEventListener('pointercancel', (event) => {
      this.emit('end', normalize(event.clientX, event.clientY));
    });
  }

  bindResize() {
    if (this.isWechat || typeof window === 'undefined') return;
    window.addEventListener('resize', () => this.initCanvas());
  }

  on(type, handler) {
    this.handlers[type].push(handler);
  }

  emit(type, point) {
    this.handlers[type].forEach((handler) => handler(point));
  }

  beginFrame() {
    const { pixelRatio, scale, offsetX, offsetY } = this.view;
    this.ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    this.ctx.clearRect(0, 0, this.view.screenWidth, this.view.screenHeight);
    const backdrop = this.ctx.createLinearGradient(0, 0, 0, this.view.screenHeight);
    backdrop.addColorStop(0, this.backdrop.top);
    backdrop.addColorStop(1, this.backdrop.bottom);
    this.ctx.fillStyle = backdrop;
    this.ctx.fillRect(0, 0, this.view.screenWidth, this.view.screenHeight);
    this.ctx.translate(offsetX, offsetY);
    this.ctx.scale(scale, scale);
  }

  setBackdrop(top, bottom) {
    this.backdrop = { top, bottom };
  }

  loadImage(src) {
    if (this.imageCache[src]) return this.imageCache[src];
    const image = this.isWechat
      ? wx.createImage()
      : new Image();
    image.loaded = false;
    image.failed = false;
    image.onload = () => { image.loaded = true; };
    image.onerror = () => { image.failed = true; };
    image.src = src;
    this.imageCache[src] = image;
    return image;
  }

  frame(callback) {
    if (this.isWechat) {
      if (typeof requestAnimationFrame === 'function') return requestAnimationFrame(callback);
      if (this.canvas && typeof this.canvas.requestAnimationFrame === 'function') {
        return this.canvas.requestAnimationFrame(callback);
      }
      if (typeof wx !== 'undefined' && typeof wx.requestAnimationFrame === 'function') {
        return wx.requestAnimationFrame(callback);
      }
      return setTimeout(() => callback(this.now()), 16);
    }
    return window.requestAnimationFrame(callback);
  }

  now() {
    return Date.now();
  }

  getStorage(key, fallback) {
    try {
      const value = this.isWechat ? wx.getStorageSync(key) : localStorage.getItem(key);
      if (value === '' || value === null || typeof value === 'undefined') return fallback;
      return typeof value === 'string' ? JSON.parse(value) : value;
    } catch (error) {
      return fallback;
    }
  }

  setStorage(key, value) {
    try {
      if (this.isWechat) wx.setStorageSync(key, value);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
      // Storage failure should never block a match.
    }
  }

  getLaunchQuery() {
    if (this.isWechat && wx.getLaunchOptionsSync) return wx.getLaunchOptionsSync().query || {};
    if (typeof window !== 'undefined' && window.location) {
      const query = {};
      const params = new URLSearchParams(window.location.search);
      params.forEach((value, key) => { query[key] = value; });
      return query;
    }
    return {};
  }

  onShow(callback) {
    if (!this.isWechat || typeof wx === 'undefined' || !wx.onShow) return () => {};
    const handler = (options) => callback((options && options.query) || {});
    wx.onShow(handler);
    return () => {
      if (wx.offShow) wx.offShow(handler);
    };
  }

  enableShare() {
    if (!this.isWechat) return;
    if (wx.showShareMenu) wx.showShareMenu({ withShareTicket: true, menus: ['shareAppMessage'] });
    if (wx.onShareAppMessage) {
      wx.onShareAppMessage(() => this.sharePayload || {
        title: '1 分钟决胜负，来《弹弹王者》接我一炮！',
        query: 'source=home',
        imageUrl: DEFAULT_SHARE_IMAGE
      });
    }
  }

  share(payload) {
    this.sharePayload = Object.assign({ imageUrl: DEFAULT_SHARE_IMAGE }, payload || {});
    if (this.isWechat && wx.shareAppMessage) {
      wx.shareAppMessage(this.sharePayload);
      return true;
    }
    return false;
  }

  getAudioContext() {
    if (this.isWechat) {
      if (typeof wx === 'undefined' || !wx.createWebAudioContext) return null;
      if (!this.audioContext) this.audioContext = wx.createWebAudioContext();
      const context = this.audioContext;
      if (context.state === 'suspended' && context.resume) {
        Promise.resolve(context.resume()).catch(() => {});
      }
      this.audioUnlocked = true;
      return context;
    }
    if (typeof window === 'undefined') return null;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    if (!this.audioContext) this.audioContext = new AudioContext();
    const context = this.audioContext;
    if (context.state === 'suspended' && context.resume) {
      Promise.resolve(context.resume()).catch(() => {});
    }
    this.audioUnlocked = true;
    return context;
  }

  playHaptic(name, enabled) {
    if (!enabled || !this.isWechat || typeof wx === 'undefined' || !wx.vibrateShort) return;
    const strongNames = ['critical', 'explosion', 'finisher', 'victory', 'crater_followup'];
    const lightNames = ['aim_start', 'aim_release', 'fire', 'bounce', 'hit', 'combo', 'miss', 'perfect_dodge', 'defeat'];
    if (!strongNames.includes(name) && !lightNames.includes(name)) return;
    wx.vibrateShort({ type: strongNames.includes(name) ? 'medium' : 'light' });
  }

  playTone(context, layer, startAt, intensity) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const delay = Math.max(0, Number(layer.delay) || 0);
    const duration = Math.max(0.025, Number(layer.duration) || 0.08);
    const attack = Math.min(duration * 0.45, Math.max(0.004, Number(layer.attack) || 0.008));
    const start = startAt + delay;
    const end = start + duration;
    const frequency = Math.max(24, Number(layer.frequency) || 240);
    const endFrequency = Math.max(24, Number(layer.endFrequency) || frequency * 0.62);
    const volume = Math.min(0.09, (Number(layer.volume) || 0.025) * intensity);

    oscillator.type = layer.type || 'sine';
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, end);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(end + 0.02);
  }

  playSound(name, enabled, payload) {
    const detail = payload || {};
    this.playHaptic(name, Boolean(detail.vibration));
    if (!enabled) return;
    const cue = resolveSoundLayers(name, detail);
    if (!cue) return;
    const context = this.getAudioContext();
    if (!context) return;
    const damageBoost = detail.damage ? clamp01(Number(detail.damage) / 60) * 0.35 : 0;
    const powerBoost = detail.power ? clamp01(Number(detail.power) / 100) * 0.18 : 0;
    const finisherBoost = detail.finisher ? 0.15 : 0;
    const comboBoost = detail.streak ? clamp01((Number(detail.streak) - 1) / 4) * 0.1 : 0;
    const intensity = Math.min(1.42, 1 + damageBoost + powerBoost + (detail.critical ? 0.12 : 0) + finisherBoost + comboBoost);
    const now = context.currentTime;
    cue.forEach((layer) => this.playTone(context, layer, now, intensity));
  }

  resolveMusicTheme(theme) {
    if (theme === 'battle') return 'battle';
    if (theme === 'battle_clutch') return 'battle_clutch';
    if (theme === 'result_win') return 'result_win';
    if (theme === 'result_loss') return 'result_loss';
    if (theme === 'off') return null;
    return 'lobby';
  }

  playMusic(theme, enabled) {
    const resolved = this.resolveMusicTheme(theme);
    if (!enabled || !resolved) {
      this.stopMusic();
      return;
    }
    if (!this.audioContext && !this.audioUnlocked) return;
    const context = this.getAudioContext();
    if (!context) return;
    if (this.musicTheme === resolved && this.musicTimer) return;
    this.stopMusic();
    this.musicTheme = resolved;
    this.musicStep = 0;
    const pattern = MUSIC_PATTERNS[resolved];
    const playStep = () => {
      if (!this.audioContext || this.musicTheme !== resolved) return;
      const index = this.musicStep % pattern.notes.length;
      const now = this.audioContext.currentTime;
      this.playTone(this.audioContext, {
        type: pattern.wave,
        frequency: pattern.notes[index],
        endFrequency: pattern.notes[index] * 0.995,
        duration: Math.max(0.18, pattern.stepMs / 1000 * 0.62),
        volume: pattern.volume
      }, now, 1);
      if (index % 2 === 0) {
        this.playTone(this.audioContext, {
          type: 'sine',
          frequency: pattern.bass[index],
          endFrequency: pattern.bass[index] * 0.98,
          duration: Math.max(0.26, pattern.stepMs / 1000 * 0.78),
          volume: pattern.volume * 0.72
        }, now, 1);
      }
      const accent = pattern.accents && pattern.accents[index];
      if (accent) {
        this.playTone(this.audioContext, {
          type: 'sine',
          frequency: accent,
          endFrequency: accent * 0.996,
          duration: Math.max(0.12, pattern.stepMs / 1000 * 0.3),
          delay: pattern.stepMs / 1000 * 0.36,
          volume: pattern.volume * 0.46
        }, now, 1);
      }
      this.musicStep += 1;
    };
    playStep();
    this.musicTimer = setInterval(playStep, pattern.stepMs);
  }

  stopMusic() {
    if (this.musicTimer) clearInterval(this.musicTimer);
    this.musicTimer = null;
    this.musicTheme = null;
  }

  canShowRewardedAd() {
    if (!this.isWechat || !wx.createRewardedVideoAd) return this.allowRewardedAdSimulation;
    return /^adunit-[A-Za-z0-9_-]+$/.test(String(this.rewardedAdUnitId || '').trim());
  }

  async showRewardedAd() {
    if (!this.isWechat || !wx.createRewardedVideoAd) {
      if (this.allowRewardedAdSimulation) return { rewarded: true, simulated: true };
      return { rewarded: false, reason: 'unsupported' };
    }
    const adUnitId = String(this.rewardedAdUnitId || '').trim();
    if (!/^adunit-[A-Za-z0-9_-]+$/.test(adUnitId)) {
      return { rewarded: false, reason: 'not_configured' };
    }
    const ad = wx.createRewardedVideoAd({ adUnitId });
    return new Promise((resolve) => {
      let settled = false;
      const cleanup = () => {
        if (ad.offClose) ad.offClose(onClose);
        if (ad.offError) ad.offError(onError);
      };
      const finish = (result) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(result);
      };
      const onClose = (result) => finish({
        rewarded: !result || result.isEnded === true,
        reason: result && result.isEnded === false ? 'closed_early' : undefined
      });
      const onError = () => finish({ rewarded: false, reason: 'load_failed' });
      ad.onClose(onClose);
      if (ad.onError) ad.onError(onError);
      Promise.resolve(ad.load())
        .then(() => ad.show())
        .catch(onError);
    });
  }
}

module.exports = {
  Platform,
  DEFAULT_SHARE_IMAGE,
  SOUND_CUES,
  WEAPON_SOUND_CUES,
  ELEMENT_SOUND_OVERLAYS,
  MUSIC_PATTERNS,
  resolveSoundLayers
};

const WIDTH = 1280;
const HEIGHT = 720;
const WORLD_WIDTH = 1280;
const BALLISTIC_SPEED_SCALE = 4.2;
const SHOT_ANGLE_MIN = 3;
const SHOT_ANGLE_MAX = 82;
const AIM_DEAD_ZONE = 14;
const AIM_RELEASE_MIN = 18;
const AIM_MAX_DISTANCE = 180;
const PROJECTILE_TIME_SCALE = {
  pistol: 2,
  rifle: 2.2,
  sniper: 3,
  grenade: 1.6,
  rocket: 1.8,
  flare: 1.8
};
const BATTLE_VERTICAL_OFFSET = -65;
const PLAYER_VISUAL_SCALE = 1.28;
const MOVEMENT_MODE = 'unlimited';
const MOVE_MIN_X = 55;
const MOVE_MAX_X = WORLD_WIDTH - 55;
const PLAYER_MIN_DISTANCE = 96;
const PLAYER_MOVE_SPEED = 170;
const CRATER_FOLLOW_UP_DAMAGE_MULTIPLIER = 1.12;
const FLARE_WEAPON = {
  id: 'flare',
  name: '照明弹',
  projectileStyle: 'flare',
  muzzleFx: 'flareFlash',
  explosionFx: 'illumination',
  damage: 0,
  minDamage: 0,
  blastRadius: 0,
  speed: 0.82,
  gravity: 1.05,
  muzzleOffset: 76,
  projectiles: 1,
  spread: [0],
  windFactor: 0.9,
  assistRatio: 0.82,
  obstacleDamage: 0,
  craterRadius: 0,
  craterDepth: 0,
  color: '#ffb347'
};

const COLORS = {
  ink: '#172033',
  cream: '#fff8e8',
  yellow: '#ffd23f',
  orange: '#ff7a35',
  red: '#ef476f',
  green: '#33d17a',
  blue: '#39a9ff',
  navy: '#183153',
  panel: 'rgba(20, 34, 58, 0.92)',
  panelLight: 'rgba(255, 255, 255, 0.14)'
};

// WeChat mini game runtime resolves CommonJS modules as JavaScript files only.
const weaponsConfig = require('./config/weapons');
const mapsConfig = require('./config/maps');
const difficultyConfig = require('./config/difficulty');

// Normalize ammo values (JSON uses 999999 as infinity placeholder)
const normalizeWeapon = (weapon) => ({
  ...weapon,
  ammo: weapon.ammo === 999999 ? Infinity : weapon.ammo
});

const WEAPONS = {};
for (const [key, weapon] of Object.entries(weaponsConfig.weapons)) {
  WEAPONS[key] = normalizeWeapon(weapon);
}

const WEAPON_ORDER = weaponsConfig.order;
const SOURCE_MAP_WIDTH = 1280;

function normalizeMap(map) {
  return {
    ...map,
    worldWidth: map.worldWidth || SOURCE_MAP_WIDTH,
    obstacles: (map.obstacles || []).map((item) => ({
      ...item,
      y: item.y + BATTLE_VERTICAL_OFFSET
    })),
    spawnZones: (map.spawnZones || []).map((zone) => ({
      ...zone,
      y: zone.y + BATTLE_VERTICAL_OFFSET
    }))
  };
}

const MAPS = mapsConfig.maps.map(normalizeMap);
const DIFFICULTY_MODIFIERS = difficultyConfig;

function mapGroundY(map, x) {
  if (map.id === 'rooftop') return (x > 470 && x < 720 ? 590 : 558) + BATTLE_VERTICAL_OFFSET;
  if (map.id === 'desert') return 565 + Math.sin(x / 130) * 10 + BATTLE_VERTICAL_OFFSET;
  if (map.id === 'space') return 558 + Math.sin(x / 155) * 4 + BATTLE_VERTICAL_OFFSET;
  if (map.id === 'canopy') {
    if (x < 180) return 570 + Math.sin(x / 90) * 3 + BATTLE_VERTICAL_OFFSET;
    if (x < 340) return 520 + Math.sin(x / 110) * 2 + BATTLE_VERTICAL_OFFSET;
    if (x < 455) return 592 + Math.sin(x / 80) * 2 + BATTLE_VERTICAL_OFFSET;
    if (x < 610) return 535 + Math.sin(x / 105) * 2 + BATTLE_VERTICAL_OFFSET;
    return 575 + Math.sin(x / 90) * 3 + BATTLE_VERTICAL_OFFSET;
  }
  if (map.id === 'snow') {
    if (x <= 260 || x >= WORLD_WIDTH - 260) return 560 + BATTLE_VERTICAL_OFFSET;
    return 558 + Math.sin((x - 260) / 145) * 5 + BATTLE_VERTICAL_OFFSET;
  }
  return 560 + BATTLE_VERTICAL_OFFSET;
}

function resolveMapMovement(map, x, delta) {
  const mechanic = map.mechanic || {};
  const direction = Math.sign(delta) || 1;
  let distance = Math.abs(delta);
  let effect = null;
  if (mechanic.type === 'iceSlide') {
    const zone = (mechanic.zones || []).find((item) => (
      x >= item.x && x <= item.x + item.w
    ));
    if (zone) {
      distance = Math.round(distance * (zone.multiplier || 1.5));
      effect = 'iceSlide';
    }
  }
  let nextX = x + direction * distance;
  if (mechanic.type === 'spring') {
    const zone = (mechanic.zones || []).find((item) => (
      nextX >= item.x && nextX <= item.x + item.w &&
      (x < item.x || x > item.x + item.w)
    ));
    if (zone) {
      nextX += direction * (zone.boost || 48);
      effect = 'spring';
    }
  }
  if (mechanic.type === 'vineSwing') {
    const zone = (mechanic.zones || []).find((item) => (
      nextX >= item.x && nextX <= item.x + item.w &&
      (x < item.x || x > item.x + item.w)
    ));
    if (zone) {
      nextX += direction * (zone.boost || 38);
      effect = 'vineSwing';
    }
  }
  return { nextX, cost: Math.abs(delta), effect };
}

module.exports = {
  WIDTH,
  HEIGHT,
  WORLD_WIDTH,
  BALLISTIC_SPEED_SCALE,
  SHOT_ANGLE_MIN,
  SHOT_ANGLE_MAX,
  AIM_DEAD_ZONE,
  AIM_RELEASE_MIN,
  AIM_MAX_DISTANCE,
  PROJECTILE_TIME_SCALE,
  BATTLE_VERTICAL_OFFSET,
  PLAYER_VISUAL_SCALE,
  MOVEMENT_MODE,
  MOVE_MIN_X,
  MOVE_MAX_X,
  PLAYER_MIN_DISTANCE,
  PLAYER_MOVE_SPEED,
  CRATER_FOLLOW_UP_DAMAGE_MULTIPLIER,
  FLARE_WEAPON,
  COLORS,
  WEAPONS,
  WEAPON_ORDER,
  MAPS,
  mapGroundY,
  resolveMapMovement,
  DIFFICULTY_MODIFIERS
};

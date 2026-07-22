const {
  WEAPONS,
  MAPS,
  FLARE_WEAPON,
  SHOT_ANGLE_MIN,
  SHOT_ANGLE_MAX
} = require('../constants');
const { clamp, uid } = require('../utils');

class GameService {
  constructor(platform) {
    this.platform = platform;
    this.rooms = new Map();
  }

  createRoom(ownerName, mapId, battleMode, matchFormat) {
    const resolvedMode = 'standard';
    const resolvedFormat = matchFormat === 'bo3' ? 'bo3' : 'single';
    const resolvedMapId = MAPS.some((map) => map.id === mapId) ? mapId : MAPS[0].id;
    const roomId = String(Math.floor(100000 + Math.random() * 900000));
    const room = {
      id: roomId,
      ownerName,
      guestName: null,
      ownerReady: true,
      guestReady: false,
      status: 'waiting',
      mapId: resolvedMapId,
      battleMode: resolvedMode,
      matchFormat: resolvedFormat,
      seriesScore: [0, 0],
      gameIndex: 1,
      seriesComplete: resolvedFormat === 'single',
      createdAt: Date.now()
    };
    this.rooms.set(roomId, room);
    return room;
  }

  joinRoom(roomId, guestName) {
    const room = this.rooms.get(roomId) || {
      id: roomId,
      ownerName: '微信好友',
      guestName: null,
      ownerReady: true,
      guestReady: false,
      status: 'waiting',
      createdAt: Date.now()
    };
    room.guestName = guestName;
    room.guestReady = true;
    this.rooms.set(roomId, room);
    return room;
  }

  validateShot(input) {
    const weapon = input.weaponId === 'flare' ? FLARE_WEAPON : WEAPONS[input.weaponId];
    if (!weapon) return { ok: false, reason: '武器不可用' };
    if (!Number.isFinite(input.angle) || input.angle < SHOT_ANGLE_MIN || input.angle > SHOT_ANGLE_MAX) {
      return { ok: false, reason: `角度必须在 ${SHOT_ANGLE_MIN}° 到 ${SHOT_ANGLE_MAX}° 之间` };
    }
    if (!Number.isFinite(input.power) || input.power < 20 || input.power > 100) {
      return { ok: false, reason: '力度必须在 20% 到 100% 之间' };
    }
    if (input.ammo === 0) return { ok: false, reason: '本局弹药已耗尽' };
    return {
      ok: true,
      shotId: uid('shot'),
      angle: clamp(input.angle, SHOT_ANGLE_MIN, SHOT_ANGLE_MAX),
      power: clamp(input.power, 20, 100),
      weapon
    };
  }

  settleImpact({ weaponId, impact, target, directHit, hitZone, damageMultiplier }) {
    const weapon = weaponId === 'flare' ? FLARE_WEAPON : WEAPONS[weaponId];
    const multiplier = clamp(Number.isFinite(damageMultiplier) ? damageMultiplier : 1, 1, 1.3);
    if (weaponId === 'flare') {
      return { damage: 0, baseDamage: 0, bonusDamage: 0, damageMultiplier: 1, hit: false, critical: false, distance: 0 };
    }
    const targetPoint = { x: target.x, y: target.y - 42 };
    const distance = Math.hypot(impact.x - targetPoint.x, impact.y - targetPoint.y);
    if (directHit) {
      const critical = hitZone === 'head';
      const baseDamage = Math.round(weapon.damage * (critical ? 1.35 : 1));
      const damage = Math.round(baseDamage * multiplier);
      return {
        damage,
        baseDamage,
        bonusDamage: damage - baseDamage,
        damageMultiplier: multiplier,
        hit: true,
        critical,
        distance: 0
      };
    }
    if (distance > weapon.blastRadius) {
      return { damage: 0, baseDamage: 0, bonusDamage: 0, damageMultiplier: multiplier, hit: false, critical: false, distance };
    }
    const ratio = 1 - distance / weapon.blastRadius;
    const baseDamage = Math.max(1, Math.round(weapon.minDamage + (weapon.damage - weapon.minDamage) * ratio));
    const damage = Math.round(baseDamage * multiplier);
    return {
      damage,
      baseDamage,
      bonusDamage: damage - baseDamage,
      damageMultiplier: multiplier,
      hit: true,
      critical: false,
      distance
    };
  }

  buildLeaderboard(profile) {
    return [
      { name: '天台炮神', wins: Math.max(18, profile.wins + 7), streak: 8 },
      { name: profile.nickname, wins: profile.wins, streak: profile.bestStreak, me: true },
      { name: '角度大师', wins: Math.max(6, profile.wins - 1), streak: 4 },
      { name: '榴弹小队长', wins: Math.max(3, profile.wins - 3), streak: 3 },
      { name: '一炮入魂', wins: 2, streak: 2 }
    ].sort((a, b) => b.wins - a.wins);
  }
}

module.exports = { GameService };

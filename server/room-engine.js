const crypto = require('crypto');
const {
  HEIGHT,
  WORLD_WIDTH,
  MAPS,
  WEAPONS,
  BALLISTIC_SPEED_SCALE,
  mapGroundY,
  resolveMapMovement,
  MOVEMENT_MODE,
  MOVE_MIN_X,
  MOVE_MAX_X,
  PLAYER_MIN_DISTANCE,
  PLAYER_MOVE_SPEED,
  CRATER_FOLLOW_UP_DAMAGE_MULTIPLIER,
  PLAYER_VISUAL_SCALE
} = require('../src/constants');
const { GameService } = require('../src/services/game-service');
const { clamp } = require('../src/utils');

function projectileRadius(weaponId) {
  if (weaponId === 'rocket') return 10;
  if (weaponId === 'grenade') return 8;
  return 6;
}

class RoomEngine {
  constructor(options) {
    this.rooms = new Map();
    this.service = new GameService({});
    this.now = (options && options.now) || (() => Date.now());
    this.reconnectWindow = 20000;
  }

  token() {
    return crypto.randomBytes(18).toString('hex');
  }

  roomId() {
    let id;
    do {
      const bytes = crypto.randomBytes(4);
      const num = bytes.readUInt32BE(0);
      id = num.toString(36).padStart(6, '0').slice(0, 6).toUpperCase();
    } while (this.rooms.has(id));
    return id;
  }

  resolveMap(mapId) {
    if (mapId == null || mapId === '') return MAPS[Math.floor(Math.random() * MAPS.length)];
    const selected = MAPS.find((map) => map.id === mapId);
    if (!selected) throw this.error('INVALID_MAP', '地图不存在', 400);
    return selected;
  }

  createRoom(name, mapId, battleMode, matchFormat) {
    const resolvedMode = battleMode === 'fog' ? 'fog' : 'standard';
    const resolvedFormat = matchFormat === 'bo3' ? 'bo3' : 'single';
    const selectedMap = this.resolveMap(mapId);
    const room = {
      id: this.roomId(),
      status: 'waiting',
      mapId: selectedMap.id,
      battleMode: resolvedMode,
      matchFormat: resolvedFormat,
      seriesScore: [0, 0],
      gameIndex: 1,
      seriesComplete: false,
      gameWinner: null,
      nextReady: [false, false],
      wind: Number(((Math.random() * 4) - 2).toFixed(2)),
      turn: 0,
      round: 1,
      health: [100, 100],
      positions: [115, WORLD_WIDTH - 115],
      moveRemaining: [120, 120],
      movementMode: MOVEMENT_MODE,
      lastMoveAt: [0, 0],
      ammo: [{ rocket: 1, flare: 1 }, { rocket: 1, flare: 1 }],
      obstacles: selectedMap.obstacles.map((item) => Object.assign({
        maxHp: item.maxHp || item.hp,
        destroyed: item.hp <= 0
      }, item)),
      craters: [],
      mechanicState: { lastEffect: null, sequence: 0 },
      fogEvent: { type: null, sequence: 0 },
      flightMover: null,
      flightMoveRemaining: 0,
      players: [this.createPlayer(name), null],
      lastShot: null,
      shotSeq: 0,
      winner: null,
      rewards: null,
      createdAt: this.now(),
      updatedAt: this.now()
    };
    this.rooms.set(room.id, room);
    return { room: this.publicRoom(room), session: this.session(room, 0) };
  }

  createPlayer(name) {
    return {
      id: crypto.randomUUID(),
      name: String(name || '弹弹玩家').slice(0, 16),
      token: this.token(),
      ready: false,
      lastSeen: this.now()
    };
  }

  joinRoom(id, name) {
    const room = this.requireRoom(id);
    if (room.players[1]) throw this.error('ROOM_FULL', '房间已满', 409);
    room.players[1] = this.createPlayer(name);
    room.updatedAt = this.now();
    return { room: this.publicRoom(room), session: this.session(room, 1) };
  }

  quickMatch(name, mapId) {
    const selectedMap = mapId == null || mapId === '' ? null : this.resolveMap(mapId);
    const waiting = [...this.rooms.values()].find((room) => (
      room.quickMatch &&
      (!selectedMap || room.mapId === selectedMap.id) &&
      room.status === 'waiting' &&
      room.players[0] &&
      !room.players[1]
    ));
    if (waiting) {
      waiting.players[1] = this.createPlayer(name);
      waiting.players[0].ready = true;
      waiting.players[1].ready = true;
      waiting.status = 'playing';
      waiting.updatedAt = this.now();
      return { room: this.publicRoom(waiting), session: this.session(waiting, 1) };
    }
    const created = this.createRoom(name, selectedMap && selectedMap.id);
    const room = this.rooms.get(created.room.id);
    room.quickMatch = true;
    room.players[0].ready = true;
    room.updatedAt = this.now();
    return { room: this.publicRoom(room), session: this.session(room, 0) };
  }

  reconnect(id, token) {
    const room = this.requireRoom(id);
    const index = this.authenticate(room, token, true);
    room.players[index].lastSeen = this.now();
    return { room: this.publicRoom(room), session: this.session(room, index) };
  }

  ready(id, token) {
    const room = this.requireRoom(id);
    const index = this.authenticate(room, token);
    room.players[index].ready = true;
    room.players[index].lastSeen = this.now();
    if (room.players[0] && room.players[1] && room.players.every((player) => player.ready)) {
      room.status = 'playing';
    }
    room.updatedAt = this.now();
    return this.publicRoom(room);
  }

  nextGame(id, token) {
    const room = this.requireRoom(id);
    const index = this.authenticate(room, token);
    if (room.matchFormat !== 'bo3' || room.status !== 'intermission' || room.seriesComplete) {
      throw this.error('NEXT_GAME_UNAVAILABLE', '当前没有可继续的小局', 409);
    }
    room.nextReady[index] = true;
    room.players[index].lastSeen = this.now();
    if (room.nextReady.every(Boolean)) this.resetForNextGame(room);
    room.updatedAt = this.now();
    return this.publicRoom(room);
  }

  resetForNextGame(room) {
    const map = MAPS.find((item) => item.id === room.mapId);
    room.gameIndex += 1;
    room.status = 'playing';
    room.turn = (room.gameIndex - 1) % 2;
    room.round = 1;
    room.health = [100, 100];
    room.positions = [115, WORLD_WIDTH - 115];
    room.moveRemaining = [120, 120];
    room.lastMoveAt = [0, 0];
    room.ammo = [{ rocket: 1, flare: 1 }, { rocket: 1, flare: 1 }];
    room.obstacles = map.obstacles.map((item) => Object.assign({
      maxHp: item.maxHp || item.hp,
      destroyed: item.hp <= 0
    }, item));
    room.craters = [];
    room.mechanicState = { lastEffect: null, sequence: room.mechanicState.sequence + 1 };
    room.fogEvent = { type: null, sequence: room.fogEvent.sequence + 1 };
    room.flightMover = null;
    room.flightMoveRemaining = 0;
    room.lastShot = null;
    room.shotSeq = 0;
    room.winner = null;
    room.gameWinner = null;
    room.rewards = null;
    room.nextReady = [false, false];
    room.wind = Number(((Math.random() * 2 - 1) * map.windMax).toFixed(2));
  }

  getRoom(id, token) {
    const room = this.requireRoom(id);
    const index = this.authenticate(room, token);
    room.players[index].lastSeen = this.now();
    this.resolveDisconnect(room);
    return this.publicRoom(room);
  }

  leave(id, token) {
    const room = this.requireRoom(id);
    const index = this.authenticate(room, token, true);
    if (room.status === 'playing') {
      room.status = 'finished';
      room.winner = room.players[1 - index] ? 1 - index : null;
      room.gameWinner = room.winner;
      room.seriesComplete = true;
      if (room.winner != null && room.matchFormat === 'bo3') {
        room.seriesScore[room.winner] = Math.max(2, room.seriesScore[room.winner]);
      }
      room.disconnectLoser = index;
      room.updatedAt = this.now();
      this.finalize(room);
    } else {
      room.players[index] = null;
      room.updatedAt = this.now();
      if (!room.players[0] && !room.players[1]) this.rooms.delete(room.id);
    }
    return { ok: true };
  }

  cleanup() {
    const now = this.now();
    this.rooms.forEach((room, id) => {
      const maxIdle = room.status === 'finished' ? 5 * 60 * 1000 : 30 * 60 * 1000;
      if (now - room.updatedAt > maxIdle) this.rooms.delete(id);
    });
  }

  move(id, token, input) {
    const room = this.requireRoom(id);
    const playerIndex = this.authenticate(room, token);
    if (room.status === 'playing' && (
      room.turn !== playerIndex ||
      (input && input.duringFlight)
    )) {
      throw this.error('NOT_YOUR_TURN', '只能在自己的瞄准回合移动', 409);
    }
    this.resolveDisconnect(room);
    if (room.status !== 'playing') throw this.error('NOT_PLAYING', '对局尚未开始', 409);
    if (room.health[playerIndex] <= 0) throw this.error('PLAYER_DEFEATED', '已被击败，无法移动', 409);
    if (input && input.duringFlight && room.flightMover !== playerIndex) {
      throw this.error('TARGET_LOCKED', '目标锁定中，无法移动', 409);
    }
    const delta = clamp(Math.round(Number(input.delta) || 0), -30, 30);
    if (!delta) throw this.error('INVALID_MOVE', '移动距离无效', 400);
    const now = this.now();
    const elapsed = room.lastMoveAt[playerIndex] ? now - room.lastMoveAt[playerIndex] : 1000;
    if (room.lastMoveAt[playerIndex] && elapsed < 55) {
      throw this.error('MOVE_RATE_LIMIT', '移动过快，请稍后重试', 429);
    }
    const maxDistance = Math.ceil(PLAYER_MOVE_SPEED * elapsed / 1000 + 4);
    if (Math.abs(delta) > maxDistance) {
      throw this.error('MOVE_SPEED_LIMIT', '移动速度异常', 429);
    }
    const map = MAPS.find((item) => item.id === room.mapId);
    const crater = room.craters.reduce((deepest, item) => {
      const radius = (item.radius || 0) * 0.72;
      if (!radius || Math.abs(room.positions[playerIndex] - item.x) > radius) return deepest;
      if (!deepest || (item.depth || 0) > (deepest.depth || 0)) return item;
      return deepest;
    }, null);
    const adjustedDelta = crater
      ? Math.sign(delta) * Math.max(1, Math.round(Math.abs(delta) * 0.6))
      : delta;
    const movement = resolveMapMovement(map, room.positions[playerIndex], adjustedDelta);
    const nextX = clamp(movement.nextX, MOVE_MIN_X, MOVE_MAX_X);
    const otherX = room.positions[1 - playerIndex];
    const crossesPlayer = (
      Math.abs(nextX - otherX) < PLAYER_MIN_DISTANCE ||
      (room.positions[playerIndex] < otherX && nextX > otherX) ||
      (room.positions[playerIndex] > otherX && nextX < otherX)
    );
    const blocked = room.obstacles.some((item) => (
      item.hp > 0 &&
      nextX + 30 >= item.x &&
      nextX - 30 <= item.x + item.w &&
      this.groundY(map, nextX, room.craters) >= item.y - 12
    ));
    const actual = nextX - room.positions[playerIndex];
    if (!actual || blocked || crossesPlayer) {
      throw this.error('MOVE_BLOCKED', blocked ? '前方有掩体' : crossesPlayer ? '不能穿过对手' : '已到地图边缘', 409);
    }
    room.positions[playerIndex] = nextX;
    if (this.isVoidAt(map, nextX)) {
      room.health[playerIndex] = 0;
      room.winner = 1 - playerIndex;
      this.finishGame(room);
    }
    room.lastMoveAt[playerIndex] = now;
    if (room.battleMode === 'fog') {
      room.fogEvent = {
        type: 'move',
        playerIndex,
        direction: actual > 0 ? 'right' : 'left',
        sequence: room.fogEvent.sequence + 1,
        createdAt: now
      };
    }
    if (movement.effect) {
      room.mechanicState = {
        lastEffect: movement.effect,
        playerIndex,
        x: nextX,
        sequence: room.mechanicState.sequence + 1
      };
    }
    room.updatedAt = this.now();
    return this.publicRoom(room);
  }

  shoot(id, token, input) {
    const room = this.requireRoom(id);
    const shooter = this.authenticate(room, token);
    this.resolveDisconnect(room);
    if (room.status !== 'playing') throw this.error('NOT_PLAYING', '对局尚未开始', 409);
    if (room.turn !== shooter) throw this.error('NOT_YOUR_TURN', '还没轮到你', 409);

    const weaponId = input.weaponId;
    const ammo = weaponId === 'rocket'
      ? room.ammo[shooter].rocket
      : weaponId === 'flare'
        ? room.ammo[shooter].flare
        : Infinity;
    const accepted = this.service.validateShot({
      angle: Number(input.angle),
      power: Number(input.power),
      weaponId,
      ammo
    });
    if (!accepted.ok) throw this.error('INVALID_SHOT', accepted.reason, 400);
    if (weaponId === 'rocket') room.ammo[shooter].rocket = 0;
    if (weaponId === 'flare') room.ammo[shooter].flare = 0;
    const visualElement = weaponId === 'pistol' && input.visualElement === 'ice'
      ? 'ice'
      : null;

    const simulation = this.simulate(room, shooter, accepted);
    const target = 1 - shooter;
    room.health[target] = Math.max(0, room.health[target] - simulation.damage);
    room.health[shooter] = Math.max(0, room.health[shooter] - simulation.selfDamage);
    room.flightMover = shooter;
    room.flightMoveRemaining = room.moveRemaining[shooter];
    room.shotSeq += 1;
    room.lastShot = {
      seq: room.shotSeq,
      shooter,
      angle: accepted.angle,
      power: accepted.power,
      weaponId,
      visualElement,
      damage: simulation.damage,
      selfDamage: simulation.selfDamage,
      damages: simulation.damages,
      hit: simulation.damage > 0,
      critical: simulation.critical,
      craterFollowUp: simulation.craterFollowUp,
      craterBonusDamage: simulation.craterBonusDamage,
      ricochetHit: simulation.ricochetHit,
      impacts: simulation.impacts,
      createdAt: this.now()
    };
    if (room.battleMode === 'fog') {
      room.fogEvent = {
        type: weaponId === 'flare' ? 'flare' : simulation.damage > 0 ? 'hit' : 'shot',
        playerIndex: shooter,
        sequence: room.fogEvent.sequence + 1,
        createdAt: this.now()
      };
    }

    if (room.health[target] <= 0 && room.health[shooter] <= 0) {
      room.winner = null;
    } else if (room.health[target] <= 0) {
      room.winner = shooter;
    } else if (room.health[shooter] <= 0) {
      room.winner = target;
    } else {
      room.turn = target;
      room.moveRemaining[target] = 120;
      if (room.turn === 0) room.round += 1;
      const map = MAPS.find((item) => item.id === room.mapId);
      room.wind = Number(clamp(room.wind + Math.random() * 1.4 - 0.7, -map.windMax, map.windMax).toFixed(2));
    }
    if (room.health[target] <= 0 || room.health[shooter] <= 0) this.finishGame(room);
    room.updatedAt = this.now();
    return this.publicRoom(room);
  }

  simulate(room, shooter, accepted) {
    const map = MAPS.find((item) => item.id === room.mapId);
    const weapon = accepted.weapon;
    let totalDamage = 0;
    let selfDamage = 0;
    let critical = false;
    let craterFollowUp = false;
    let craterBonusDamage = 0;
    let ricochetHit = false;
    const impacts = [];
    weapon.spread.forEach((spread) => {
      const impact = this.simulateProjectile(
        map,
        room.obstacles,
        shooter,
        accepted.angle + spread,
        accepted.power,
        weapon,
        room.wind,
        room.positions,
        room.craters
      );
      if (impact.obstacleIndex >= 0) {
        const obstacle = room.obstacles[impact.obstacleIndex];
        const obstacleDamage = Math.round(weapon.damage * (weapon.obstacleDamage == null ? 1 : weapon.obstacleDamage));
        obstacle.hp = Math.max(0, obstacle.hp - obstacleDamage);
        obstacle.destroyed = obstacle.hp <= 0;
        if (obstacle.type === 'explosiveBarrel' && obstacle.destroyed) {
          const chainDamage = this.triggerChainExplosion(room, obstacle);
          totalDamage += chainDamage[1 - shooter];
          selfDamage += chainDamage[shooter];
        }
      }
      const targetX = room.positions[1 - shooter];
      const targetY = this.groundY(map, targetX, room.craters);
      const targetCraterPressure = this.getCraterPressure(room, 1 - shooter);
      const settlement = this.service.settleImpact({
        weaponId: weapon.id,
        impact,
        target: { x: targetX, y: targetY },
        directHit: Boolean(impact.directHit),
        hitZone: impact.hitZone,
        damageMultiplier: targetCraterPressure ? CRATER_FOLLOW_UP_DAMAGE_MULTIPLIER : 1
      });
      const shooterX = room.positions[shooter];
      const shooterY = this.groundY(map, shooterX, room.craters);
      const selfSettlement = this.service.settleImpact({
        weaponId: weapon.id,
        impact,
        target: { x: shooterX, y: shooterY },
        directHit: false,
        hitZone: null
      });
      this.createCrater(room, impact, weapon);
      this.applyBlastKnockback(room, 1 - shooter, impact, weapon, settlement.damage, {
        directHit: Boolean(impact.directHit),
        critical: settlement.critical,
        sourceX: shooterX
      });
      this.applyBlastKnockback(room, shooter, impact, weapon, selfSettlement.damage, {
        directHit: false,
        sourceX: targetX
      });
      totalDamage += settlement.damage;
      selfDamage += selfSettlement.damage;
      critical = critical || settlement.critical;
      ricochetHit = ricochetHit || Boolean(impact.bounceCount && settlement.hit);
      craterFollowUp = craterFollowUp || Boolean(targetCraterPressure && settlement.bonusDamage > 0);
      craterBonusDamage += targetCraterPressure ? settlement.bonusDamage : 0;
      impacts.push({ x: Math.round(impact.x), y: Math.round(impact.y) });
    });
    const damages = shooter === 0
      ? [selfDamage, totalDamage]
      : [totalDamage, selfDamage];
    return { damage: totalDamage, selfDamage, damages, critical, craterFollowUp, craterBonusDamage, ricochetHit, impacts };
  }

  getCraterPressure(room, playerIndex) {
    const position = room.positions[playerIndex];
    const crater = room.craters.reduce((deepest, item) => {
      const radius = (item.radius || 0) * 0.72;
      if (!radius || Math.abs(position - item.x) > radius) return deepest;
      if (!deepest || (item.depth || 0) > (deepest.depth || 0)) return item;
      return deepest;
    }, null);
    if (!crater) return null;
    return { crater, movementFactor: 0.6 };
  }

  simulateProjectile(map, obstacles, shooter, angle, power, weapon, wind, positions, craters) {
    const facing = shooter === 0 ? 1 : -1;
    const startX = positions[shooter];
    const targetX = positions[1 - shooter];
    const targetY = this.groundY(map, targetX, craters);
    const radians = angle * Math.PI / 180;
    const proneGripX = 38 * PLAYER_VISUAL_SCALE;
    const proneGripY = -42 * PLAYER_VISUAL_SCALE;
    const proneBarrelLength = Math.min(42, Math.max(28, weapon.muzzleOffset * 0.34)) * PLAYER_VISUAL_SCALE;
    let x = startX + facing * (proneGripX + Math.cos(radians) * proneBarrelLength);
    let y = this.groundY(map, startX, craters) + proneGripY - Math.sin(radians) * proneBarrelLength;
    let vx = Math.cos(radians) * power * BALLISTIC_SPEED_SCALE * weapon.speed * facing;
    let vy = -Math.sin(radians) * power * BALLISTIC_SPEED_SCALE * weapon.speed;
    let bounces = weapon.bounces || 0;
    let bounceCount = 0;
    for (let step = 0; step < 1200; step += 1) {
      const dt = 1 / 120;
      vx += wind * 7.8 * (weapon.windFactor == null ? 1 : weapon.windFactor) * dt;
      vy += 172 * weapon.gravity * (map.gravityScale || 1) * dt;
      const previous = { x, y };
      x += vx * dt;
      y += vy * dt;
      const directContact = this.segmentCharacterHit(
        previous,
        { x, y },
        { x: targetX, y: targetY },
        weapon.id
      );
      if (directContact) {
        return {
          x: directContact.x,
          y: directContact.y,
          obstacleIndex: -1,
          bounceCount,
          directHit: true,
          hitZone: directContact.zone
        };
      }
      const obstacleIndex = weapon.piercesObstacles ? -1 : obstacles.findIndex((item) => (
        item.hp > 0 &&
        x >= item.x &&
        x <= item.x + item.w &&
        y >= item.y &&
        y <= item.y + item.h
      ));
      if (obstacleIndex >= 0) return { x, y, obstacleIndex };
      const ground = this.groundY(map, x, craters);
      if (!this.isVoidAt(map, x) && y >= ground && weapon.id === 'grenade' && bounces > 0) {
        y = ground - 3;
        vy = -Math.max(75, Math.abs(vy) * 0.56);
        vx *= 0.72;
        bounces -= 1;
        bounceCount += 1;
        continue;
      }
      if ((!this.isVoidAt(map, x) && y >= ground) || x < -80 || x > WORLD_WIDTH + 80 || y > HEIGHT + 80) break;
    }
    return { x, y, obstacleIndex: -1, bounceCount };
  }

  segmentCharacterHit(start, end, target, weaponId) {
    const padding = projectileRadius(weaponId);
    const bounds = {
      left: target.x - 31 * PLAYER_VISUAL_SCALE - padding,
      right: target.x + 31 * PLAYER_VISUAL_SCALE + padding,
      top: target.y - 102 * PLAYER_VISUAL_SCALE - padding,
      bottom: target.y + 18 * PLAYER_VISUAL_SCALE + padding
    };
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let near = 0;
    let far = 1;
    const axes = [
      [start.x, dx, bounds.left, bounds.right],
      [start.y, dy, bounds.top, bounds.bottom]
    ];
    for (const [origin, delta, min, max] of axes) {
      if (Math.abs(delta) < 0.0001) {
        if (origin < min || origin > max) return null;
        continue;
      }
      let t1 = (min - origin) / delta;
      let t2 = (max - origin) / delta;
      if (t1 > t2) [t1, t2] = [t2, t1];
      near = Math.max(near, t1);
      far = Math.min(far, t2);
      if (near > far) return null;
    }
    if (near < 0 || near > 1) return null;
    const y = start.y + dy * near;
    return {
      x: start.x + dx * near,
      y,
      zone: y < target.y - 58 * PLAYER_VISUAL_SCALE ? 'head' : 'body'
    };
  }

  groundY(map, x, craters) {
    const base = mapGroundY(map, x);
    return (craters || []).reduce((ground, crater) => {
      const distance = Math.abs(x - crater.x);
      if (distance >= crater.radius) return ground;
      const curve = Math.cos(distance / crater.radius * Math.PI / 2);
      return Math.max(ground, base + crater.depth * curve * curve);
    }, base);
  }

  createCrater(room, impact, weapon) {
    if (!weapon.craterRadius || !weapon.craterDepth) return;
    const map = MAPS.find((item) => item.id === room.mapId);
    const ground = this.groundY(map, impact.x, room.craters);
    if (Math.abs(impact.y - ground) > Math.max(36, weapon.blastRadius * 0.65)) return;
    const x = Math.round(impact.x);
    const radius = weapon.craterRadius;
    const depth = weapon.craterDepth;
    const crater = {
      x,
      radius,
      depth,
      rim: Math.max(8, Math.round(radius * 0.22)),
      scorch: Math.max(24, Math.round(radius * 0.68)),
      weaponId: weapon.id,
      color: weapon.color
    };
    const mergeIndex = room.craters.findIndex((item) => (
      Math.abs(item.x - x) <= Math.max(item.radius || 0, radius) * 0.46
    ));
    if (mergeIndex >= 0) {
      const previous = room.craters[mergeIndex];
      room.craters[mergeIndex] = Object.assign({}, previous, crater, {
        x: Math.round((previous.x * 0.62 + x * 0.38)),
        radius: Math.max(previous.radius || 0, radius),
        depth: Math.max(previous.depth || 0, depth),
        rim: Math.max(previous.rim || 0, crater.rim),
        scorch: Math.max(previous.scorch || 0, crater.scorch)
      });
    } else {
      room.craters.push(crater);
    }
    if (room.craters.length > 12) room.craters.shift();
  }

  applyBlastKnockback(room, playerIndex, impact, weapon, damage, options) {
    if (!damage || !weapon || weapon.id === 'flare') return null;
    const map = MAPS.find((item) => item.id === room.mapId);
    const currentX = room.positions[playerIndex];
    const currentY = this.groundY(map, currentX, room.craters);
    const settings = options || {};
    const sourceX = settings.sourceX == null ? impact.x : settings.sourceX;
    let direction = Math.sign(currentX - impact.x) || Math.sign(currentX - sourceX);
    if (!direction) direction = playerIndex === 0 ? -1 : 1;
    const blastDistance = Math.hypot(impact.x - currentX, impact.y - (currentY - 42));
    const radius = Math.max(weapon.blastRadius || 1, 1);
    const proximity = settings.directHit ? 1 : clamp(1 - blastDistance / radius, 0.18, 1);
    const weaponPush = weapon.id === 'rocket'
      ? 76
      : weapon.id === 'grenade'
        ? 58
        : weapon.id === 'sniper'
          ? 34
          : weapon.id === 'rifle'
            ? 24
            : 30;
    const damageRatio = clamp(damage / Math.max(weapon.damage || damage, 1), 0.15, 1.15);
    const criticalBoost = settings.critical ? 1.22 : 1;
    const rawDistance = (16 + weaponPush * damageRatio * proximity) * criticalBoost;
    let nextX = clamp(currentX + direction * rawDistance, MOVE_MIN_X, MOVE_MAX_X);
    const otherIndex = 1 - playerIndex;
    if (room.health[otherIndex] > 0) {
      const otherX = room.positions[otherIndex];
      if (currentX <= otherX) nextX = Math.min(nextX, otherX - PLAYER_MIN_DISTANCE);
      else nextX = Math.max(nextX, otherX + PLAYER_MIN_DISTANCE);
    }
    nextX = Math.round(nextX);
    const actual = nextX - currentX;
    if (Math.abs(actual) < 1) return null;
    room.positions[playerIndex] = nextX;
    if (this.isVoidAt(map, nextX)) {
      room.health[playerIndex] = 0;
      room.winner = 1 - playerIndex;
      this.finishGame(room);
    }
    return {
      distance: Math.abs(actual),
      direction: Math.sign(actual),
      x: nextX
    };
  }

  isVoidAt(map, x) {
    return Boolean(map && (map.voidZones || []).some((zone) => x >= zone.x && x <= zone.x + zone.w));
  }

  triggerChainExplosion(room, source) {
    const map = MAPS.find((item) => item.id === room.mapId);
    const mechanic = map.mechanic || {};
    const radius = mechanic.chainRadius || 150;
    const baseDamage = mechanic.chainDamage || 24;
    const center = { x: source.x + source.w / 2, y: source.y + source.h / 2 };
    room.obstacles.forEach((item) => {
      if (item === source || item.type !== 'explosiveBarrel' || item.hp <= 0) return;
      const distance = Math.hypot(
        item.x + item.w / 2 - center.x,
        item.y + item.h / 2 - center.y
      );
      if (distance <= radius) {
        item.hp = 0;
        item.destroyed = true;
      }
    });
    const damages = room.positions.map((x) => {
      const y = this.groundY(map, x, room.craters);
      const distance = Math.hypot(x - center.x, y - 42 - center.y);
      return distance > radius ? 0 : Math.max(6, Math.round(baseDamage * (1 - distance / radius)));
    });
    room.mechanicState = {
      lastEffect: 'chainExplosion',
      x: Math.round(center.x),
      y: Math.round(center.y),
      sequence: room.mechanicState.sequence + 1
    };
    return damages;
  }

  resolveDisconnect(room) {
    if (room.status !== 'playing') return;
    const disconnected = room.players.findIndex((player) => this.now() - player.lastSeen > this.reconnectWindow);
    if (disconnected >= 0) {
      room.status = 'finished';
      room.winner = 1 - disconnected;
      room.gameWinner = room.winner;
      room.seriesComplete = true;
      if (room.matchFormat === 'bo3') {
        room.seriesScore[room.winner] = Math.max(2, room.seriesScore[room.winner]);
      }
      room.disconnectLoser = disconnected;
      room.updatedAt = this.now();
      this.finalize(room);
    }
  }

  finalize(room) {
    if (room.rewards) return;
    room.rewards = [0, 1].map((index) => ({
      coins: room.winner === null ? 50 : room.winner === index ? 80 : 35,
      exp: room.winner === null ? 30 : room.winner === index ? 45 : 25
    }));
    if (room.matchFormat === 'bo3' && room.seriesComplete && room.winner != null) {
      room.rewards[room.winner].coins += 40;
    }
  }

  finishGame(room) {
    room.gameWinner = room.winner;
    if (room.winner != null) room.seriesScore[room.winner] += 1;
    room.seriesComplete = room.matchFormat === 'single' ||
      room.seriesScore.some((score) => score >= 2);
    room.status = room.seriesComplete ? 'finished' : 'intermission';
    room.nextReady = [false, false];
    this.finalize(room);
  }

  authenticate(room, token, allowExpired) {
    const index = room.players.findIndex((player) => player && player.token === token);
    if (index < 0) throw this.error('UNAUTHORIZED', '会话无效', 401);
    if (!allowExpired && this.now() - room.players[index].lastSeen > this.reconnectWindow && room.status === 'playing') {
      throw this.error('RECONNECT_EXPIRED', '重连已超时', 410);
    }
    return index;
  }

  requireRoom(id) {
    const room = this.rooms.get(String(id));
    if (!room) throw this.error('ROOM_NOT_FOUND', '房间不存在或已解散', 404);
    return room;
  }

  session(room, playerIndex) {
    return {
      roomId: room.id,
      playerIndex,
      playerId: room.players[playerIndex].id,
      token: room.players[playerIndex].token,
      reconnectExpiresIn: this.reconnectWindow
    };
  }

  publicRoom(room) {
    return {
      id: room.id,
      status: room.status,
      mapId: room.mapId,
      battleMode: room.battleMode || 'standard',
      matchFormat: room.matchFormat || 'single',
      seriesScore: room.seriesScore.slice(),
      gameIndex: room.gameIndex,
      seriesComplete: Boolean(room.seriesComplete),
      gameWinner: room.gameWinner,
      nextReady: room.nextReady.slice(),
      wind: room.wind,
      turn: room.turn,
      round: room.round,
      health: room.health.slice(),
      positions: room.positions.slice(),
      moveRemaining: room.moveRemaining.slice(),
      movementMode: room.movementMode,
      ammo: room.ammo.map((item) => Object.assign({}, item)),
      obstacles: room.obstacles.map((item) => Object.assign({}, item)),
      craters: room.craters.map((item) => Object.assign({}, item)),
      mechanicState: Object.assign({}, room.mechanicState),
      fogEvent: Object.assign({}, room.fogEvent || { type: null, sequence: 0 }),
      players: room.players.map((player) => player ? {
        id: player.id,
        name: player.name,
        ready: player.ready,
        connected: this.now() - player.lastSeen <= this.reconnectWindow
      } : null),
      lastShot: room.lastShot,
      winner: room.winner,
      rewards: room.rewards ? room.rewards.map((item) => Object.assign({}, item)) : null,
      disconnectLoser: room.disconnectLoser,
      updatedAt: room.updatedAt
    };
  }

  error(code, message, status) {
    const error = new Error(message);
    error.code = code;
    error.status = status;
    return error;
  }
}

module.exports = { RoomEngine };

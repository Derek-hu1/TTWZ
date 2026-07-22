const {
  WIDTH,
  HEIGHT,
  WORLD_WIDTH,
  BALLISTIC_SPEED_SCALE,
  SHOT_ANGLE_MIN,
  SHOT_ANGLE_MAX,
  PROJECTILE_TIME_SCALE,
  WEAPONS,
  WEAPON_ORDER,
  mapGroundY,
  resolveMapMovement,
  MOVEMENT_MODE,
  MOVE_MIN_X,
  MOVE_MAX_X,
  PLAYER_MIN_DISTANCE,
  PLAYER_MOVE_SPEED,
  CRATER_FOLLOW_UP_DAMAGE_MULTIPLIER,
  PLAYER_VISUAL_SCALE,
  FLARE_WEAPON,
  DIFFICULTY_MODIFIERS
} = require('./constants');
const { clamp, randomInt } = require('./utils');
const { WeaponManager } = require('./managers/weapon-manager');
const { PlayerController } = require('./managers/player-controller');
const { ProjectileManager } = require('./managers/projectile-manager');
const { FogOfWarManager } = require('./managers/fog-of-war-manager');
const { VisibilityRevealSystem } = require('./managers/visibility-reveal-system');
const { getElementEffect } = require('./config/element-effects');
const { ObjectPool } = require('./utils/object-pool');

function compactAlive(arr, releaseFn) {
  let write = 0;
  for (let read = 0; read < arr.length; read++) {
    if (arr[read].life > 0) {
      if (write !== read) {
        arr[write] = arr[read];
      }
      write++;
    } else if (releaseFn) {
      releaseFn(arr[read]);
    }
  }
  arr.length = write;
}

function createBattleStats() {
  return {
    damage: 0,
    shots: 0,
    hits: 0,
    bestHit: 0,
    hitStreak: 0,
    bestHitStreak: 0,
    weaponUsage: {}
  };
}

function ensureWeaponUsage(stats, weaponId) {
  if (!weaponId || weaponId === 'flare') return null;
  if (!stats.weaponUsage) stats.weaponUsage = {};
  if (!stats.weaponUsage[weaponId]) {
    stats.weaponUsage[weaponId] = {
      uses: 0,
      shots: 0,
      hits: 0,
      damage: 0
    };
  }
  return stats.weaponUsage[weaponId];
}

function shotChargeRatio(power) {
  return clamp(((Number(power) || 20) - 20) / 80, 0, 1);
}

const HIGHLIGHT_PRIORITY = Object.freeze({
  '爆头终结': 120,
  '残血反杀': 112,
  '贴脸反杀': 108,
  '弹坑反杀': 105,
  '终结镜头': 104,
  '一炮定胜负': 102,
  '爆头暴击': 100,
  '超远穿甲': 94,
  '超远命中': 90,
  '连环命中': 88,
  '濒死压制': 84,
  '太空超远炮': 86,
  '低重力预判': 82,
  '陷坑追击': 80,
  '反弹命中': 78,
  '油桶连爆': 76,
  '掩体击碎': 74,
  '完美闪避': 72,
  '擦边压制': 70,
  '掩体压制': 64,
  '走位躲炮': 58,
  '地形破坏': 62,
  '爆炸击退': 68,
  '照明弹侦察': 52
});

function highlightScore(label) {
  return HIGHLIGHT_PRIORITY[label] || 40;
}

function cloneWeaponUsage(stats) {
  return JSON.parse(JSON.stringify(stats.weaponUsage || {}));
}

function primaryWeaponIdForStats(stats) {
  const entries = Object.entries(stats.weaponUsage || {});
  if (entries.length === 0) return 'pistol';
  entries.sort((a, b) => {
    const scoreA = (a[1].uses || 0) * 100 + (a[1].hits || 0) * 10 + (a[1].damage || 0);
    const scoreB = (b[1].uses || 0) * 100 + (b[1].hits || 0) * 10 + (b[1].damage || 0);
    return scoreB - scoreA;
  });
  return entries[0][0];
}

class BattleManager {
  constructor(options) {
    this.service = options.service;
    this.map = options.map;
    this.worldWidth = this.map.worldWidth || WORLD_WIDTH;
    this.difficulty = options.difficulty || 'normal';
    this.mode = options.mode || 'practice';
    this.battleMode = options.battleMode === 'fog' ? 'fog' : 'standard';
    this.campaignStage = options.campaignStage || null;
    this.campaignWeaponUnlocks = options.campaignWeaponUnlocks || WEAPON_ORDER;
    this.onboardingStage = options.onboardingStage || 0;
    this.pveProgressionEnabled = Boolean(options.pveProgressionEnabled);
    this.equippedSkin = options.equippedSkin || 'default';
    this.online = options.online || null;
    this.localIndex = this.online ? this.online.localIndex : 0;
    this.onLocalShot = options.onLocalShot || null;
    this.onLocalMove = options.onLocalMove || null;
    this.onFinish = options.onFinish || (() => {});
    this.onEvent = options.onEvent || (() => {});
    this.weaponManager = options.weaponManager || new WeaponManager();
    this.projectileManager = options.projectileManager || new ProjectileManager();
    this.playerController = new PlayerController(this);
    this.visibilityRevealSystem = new VisibilityRevealSystem(
      this.battleMode === 'fog'
    );
    this.fogOfWarManager = new FogOfWarManager(this.map, this.visibilityRevealSystem, this.battleMode);
    
    const diffMods = DIFFICULTY_MODIFIERS[this.difficulty] || DIFFICULTY_MODIFIERS.normal;
    const windMaxBase = this.map.windMax * diffMods.windFactor;
    
    this.wind = this.online
      ? this.online.state.wind
      : this.onboardingStage === 1 ? 0 : (Math.random() * 2 - 1) * windMaxBase;
    this.windMaxBase = windMaxBase;
    this.turn = this.online
      ? (this.online.state.turn === this.localIndex ? 0 : 1)
      : options.startingPlayer === 1 ? 1 : 0;
    this.round = this.online ? this.online.state.round : 1;
    this.turnDuration = this.resolveTurnDuration(diffMods);
    this.turnTime = this.turnDuration;
    this.turnTimerStarted = this.onboardingStage !== 1;
    this.phase = 'aim';
    this.phaseTimer = 0;
    this.angle = 45;
    this.power = 62;
    this.weaponIndex = this.onboardingStage === 2 ? 1 : this.onboardingStage === 3 ? 3 : 0;
    this.dragging = false;
    this.aimStartPoint = null;
    this.dragPoint = null;
    this.dragDistance = 0;
    this.aimValid = false;
    this.aimStartedAt = 0;
    this.chargeTier = 'idle';
    this.cameraX = 0;
    this.cameraTargetX = 0;
    this.cameraMode = 'aim';
    this.impactFocus = null;
    this.lastShotGuide = null;
    this.currentLocalShotGuideCaptured = false;
    this.trainingAimCorrected = false;
    this.projectiles = [];
    this.explosions = [];
    this.floaters = [];
    this.obstacleParticles = [];
    this.impactParticles = [];
    this.impactMarks = [];
    this.craters = [];
    this.hitMarker = null;
    this.missMarker = null;
    this.shotCoach = null;
    this.shareEffects = [];
    this.hitStop = 0;
    this.startedAt = Date.now();
    this.activeShotTelemetry = null;
    this.finisher = null;
    this.lastStand = null;
    this.mechanicFx = [];
    this._explosionPool = new ObjectPool(() => ({}), (o) => { for (const k in o) delete o[k]; }, 8);
    this._floaterPool = new ObjectPool(() => ({}), (o) => { for (const k in o) delete o[k]; }, 8);
    this._shareEffectPool = new ObjectPool(() => ({}), (o) => { for (const k in o) delete o[k]; }, 4);
    this._particlePool = new ObjectPool(() => ({}), (o) => { for (const k in o) delete o[k]; }, 64);
    this._mechanicFxPool = new ObjectPool(() => ({}), (o) => { for (const k in o) delete o[k]; }, 8);
    this.mechanicSequence = this.online && this.online.state.mechanicState
      ? this.online.state.mechanicState.sequence
      : 0;
    this.highlights = [];
    this.shake = 0;
    this.message = this.getOnboardingMessage();
    this.networkSeq = 0;
    this.networkState = null;
    this.networkStatsSnapshot = null;
    this.applyingNetworkShot = false;
    this.movementMode = MOVEMENT_MODE;
    this.moveDirection = 0;
    this.onlineMoveTimer = 0;
    this.onlineMoveDistance = 0;
    this.botMoveTimer = 0;
    this.botMoveDirection = -1;
    this.botShotPlan = null;
    this.botTelegraph = null;
    this.dodgeState = null;
    this.tactical = {
      knifeUsed: false,
      chainsawUsed: false
    };
    this.fogEventSequence = this.online && this.online.state.fogEvent
      ? this.online.state.fogEvent.sequence
      : 0;
    this.movementCue = null;
    this.revived = false;
    this.craters = (
      this.online && this.online.state.craters ? this.online.state.craters : []
    ).map((item) => Object.assign({}, item));
    this.obstacles = (
      this.online && this.online.state.obstacles
        ? this.online.state.obstacles
        : this.map.obstacles
    ).filter(() => this.onboardingStage !== 1).map((item, index) => {
      const baseMxHp = item.maxHp || item.hp;
      const maxHp = Math.round(baseMxHp * diffMods.obstacleFactor);
      const hp = this.online && this.online.state.obstacles ? item.hp : maxHp;
      return Object.assign({}, item, {
        id: item.id || `${item.type}-${index}`,
        maxHp,
        hp,
        destroyed: hp <= 0,
        hitFlash: 0,
        hitShake: 0,
        crackLevel: Math.min(3, Math.ceil((1 - hp / maxHp) * 3))
      });
    });
    this.players = [
      {
        id: 'player',
        name: '你',
        x: this.online && this.online.state.positions ? this.online.state.positions[this.localIndex] : 115,
        y: this.groundY(115),
        health: this.online ? this.online.state.health[this.localIndex] : 100,
        displayHealth: this.online ? this.online.state.health[this.localIndex] : 100,
        hitFlash: 0,
        hitOffset: 0,
        hitVelocity: 0,
        recoil: 0,
        walkTime: 0,
        moveFxTimer: 0,
        aimAngle: 45,
        moveRemaining: Infinity,
        facing: 1,
        color: '#55d6be',
        ammo: { rocket: 1, flare: 1, rifle: 6, sniper: 4, grenade: 3 },
        deathTime: 0,
        stats: createBattleStats()
      },
      {
        id: 'opponent',
        name: this.mode === 'friend' || this.mode === 'online' ? '好友' : '训练机器人',
        x: this.online && this.online.state.positions ? this.online.state.positions[1 - this.localIndex] : this.worldWidth - 115,
        y: this.groundY(this.worldWidth - 115),
        health: this.online ? this.online.state.health[1 - this.localIndex] : 100,
        displayHealth: this.online ? this.online.state.health[1 - this.localIndex] : 100,
        hitFlash: 0,
        hitOffset: 0,
        hitVelocity: 0,
        recoil: 0,
        walkTime: 0,
        moveFxTimer: 0,
        aimAngle: 45,
        moveRemaining: Infinity,
        facing: -1,
        color: '#ff6b6b',
        ammo: { rocket: 1, flare: 1, rifle: 6, sniper: 4, grenade: 3 },
        deathTime: 0,
        stats: createBattleStats()
      }
    ];
    if (this.onboardingStage) {
      const trainingHealth = [0, 18, 68, 82][this.onboardingStage];
      this.players[1].health = trainingHealth;
      this.players[1].displayHealth = trainingHealth;
    }
    if (this.campaignStage && this.campaignStage.enemyHealth) {
      this.players[1].health = this.campaignStage.enemyHealth;
      this.players[1].displayHealth = this.campaignStage.enemyHealth;
    }
    if (this.turn === 1 && !this.online && this.onboardingStage !== 1) this.prepareBotShot();
    this.updateCamera(0, true);
  }

  resolveTurnDuration(diffMods) {
    if (this.onboardingStage || this.mode === 'tutorial') return 8;
    if (this.mode === 'campaign' || this.mode === 'practice') {
      return diffMods.turnTimeLimit || 7;
    }
    return 6;
  }

  groundY(x) {
    const base = mapGroundY(this.map, x);
    return this.craters.reduce((ground, crater) => {
      const distance = Math.abs(x - crater.x);
      if (distance >= crater.radius) return ground;
      const curve = Math.cos(distance / crater.radius * Math.PI / 2);
      return Math.max(ground, base + crater.depth * curve * curve);
    }, base);
  }

  isVoidAt(x) {
    return (this.map.voidZones || []).some((zone) => x >= zone.x && x <= zone.x + zone.w);
  }

  triggerFall(playerIndex, cause) {
    const player = this.players[playerIndex];
    if (!player || player.health <= 0) return false;
    player.health = 0;
    player.displayHealth = 0;
    player.deathTime = Date.now();
    player.y = HEIGHT + 90;
    this.stopMoving();
    this.message = playerIndex === 0 ? '坠入深渊，挑战失败！' : '对手坠桥，直接获胜！';
    this.addHighlight(cause === 'knockback' ? '击落深渊' : '坠桥终结');
    this.onEvent('fall_defeat', { playerIndex, cause: cause || 'movement' });
    this.finish(playerIndex !== 0);
    return true;
  }

  getOnboardingMessage() {
    if (this.onboardingStage === 1) return '第1局：拖动瞄准，松手发射';
    if (this.onboardingStage === 2) return '第2局：观察风向，并用左右键走位';
    if (this.onboardingStage === 3) return '第3局：用榴弹炸掩体，注意近距离自伤';
    if (this.map.id === 'space') return '低重力0.68G：炮弹滞空更久，注意提前量';
    return '拖动瞄准，松手发射';
  }

  getProjectileWeapon(weaponId) {
    return weaponId === 'flare' ? FLARE_WEAPON : this.weaponManager.get(weaponId);
  }

  isWeaponUnlocked(weaponId) {
    if (this.mode === 'campaign') return this.campaignWeaponUnlocks.includes(weaponId);
    if (this.onboardingStage === 1) return weaponId === 'pistol';
    if (this.onboardingStage === 2) return weaponId === 'pistol' || weaponId === 'rifle';
    return true;
  }

  get currentPlayer() {
    return this.players[this.turn];
  }

  get targetPlayer() {
    return this.players[1 - this.turn];
  }

  get weapon() {
    return this.weaponManager.getByIndex(this.weaponIndex);
  }

  selectWeapon(index) {
    if (this.phase !== 'aim' || this.turn !== 0) return;
    const nextIndex = (index + WEAPON_ORDER.length) % WEAPON_ORDER.length;
    if (!this.isWeaponUnlocked(WEAPON_ORDER[nextIndex])) {
      this.message = `新手第 ${this.onboardingStage} 局暂未解锁该武器`;
      return;
    }
    this.weaponIndex = nextIndex;
    if (!this.weaponManager.canUse(this.currentPlayer, this.weapon.id)) {
      const weaponName = this.weapon.name;
      const fallback = this.ensureUsableWeaponSelection();
      this.message = fallback
        ? `${weaponName}弹药已耗尽，已切换${fallback.weaponName}`
        : `${weaponName}弹药已耗尽`;
    }
  }

  ensureUsableWeaponSelection() {
    if (this.turn !== 0) return null;
    const selectedId = WEAPON_ORDER[this.weaponIndex];
    if (
      selectedId &&
      this.isWeaponUnlocked(selectedId) &&
      this.weaponManager.canUse(this.currentPlayer, selectedId)
    ) return null;
    const fallbackIndex = WEAPON_ORDER.findIndex((id) => (
      this.isWeaponUnlocked(id) && this.weaponManager.canUse(this.currentPlayer, id)
    ));
    if (fallbackIndex < 0 || fallbackIndex === this.weaponIndex) return null;
    this.weaponIndex = fallbackIndex;
    return {
      weaponId: WEAPON_ORDER[fallbackIndex],
      weaponName: this.weapon.name
    };
  }

  adjustAngle(delta) {
    if (this.phase === 'aim' && this.turn === 0) {
      this.angle = clamp(this.angle + delta, SHOT_ANGLE_MIN, SHOT_ANGLE_MAX);
      this.players[0].aimAngle = this.angle;
    }
  }

  adjustPower(delta) {
    if (this.phase === 'aim' && this.turn === 0) this.power = clamp(this.power + delta, 20, 100);
  }

  getGuaranteedTrainingShot() {
    if (this.onboardingStage !== 1) return null;
    for (let angle = 18; angle <= 72; angle += 2) {
      for (let power = 35; power <= 100; power += 2) {
        const prediction = this.predictTrajectory(angle, power, 'pistol', 0, true);
        if (prediction.impact && prediction.impact.zone) return { angle, power };
      }
    }
    return { angle: 45, power: 88 };
  }

  applyGuaranteedTrainingAim() {
    if (this.onboardingStage !== 1 || this.trainingAimCorrected) return false;
    const shot = this.getGuaranteedTrainingShot();
    if (!shot) return false;
    this.angle = shot.angle;
    this.power = shot.power;
    this.players[0].aimAngle = shot.angle;
    this.trainingAimCorrected = true;
    this.message = '校准成功：首炮必定命中';
    this.onEvent('onboarding_auto_correct', shot);
    return true;
  }

  skipTurn(message) {
    if (this.phase !== 'aim') return false;
    this.message = message || '本回合超时，已跳过';
    this.phase = 'resolve';
    this.phaseTimer = 0.35;
    this.projectiles = [];
    this.onEvent('turn_skipped', {
      playerIndex: this.turn,
      onboardingStage: this.onboardingStage
    });
    return true;
  }

  startDrag(point) {
    return this.playerController.startDrag(point);
  }

  updateDrag(point) {
    return this.playerController.updateDrag(point);
  }

  endDrag(point) {
    return this.playerController.endDrag(point);
  }

  chargeRatio() {
    return shotChargeRatio(this.power);
  }

  resetChargeFeedback() {
    this.chargeTier = 'idle';
  }

  updateChargeFeedback() {
    if (this.phase !== 'aim' || this.turn !== 0 || !this.dragging) return;
    const ratio = this.chargeRatio();
    const nextTier = ratio >= 0.94 ? 'max' : ratio >= 0.72 ? 'high' : ratio >= 0.38 ? 'mid' : 'low';
    if (nextTier === this.chargeTier) return;
    const previousTier = this.chargeTier;
    this.chargeTier = nextTier;
    if (nextTier !== 'max' || previousTier === 'max') return;
    const muzzle = this.getMuzzlePosition(this.players[0], this.angle, this.weapon);
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: 'chargeMax',
      x: muzzle.x,
      y: muzzle.y,
      life: 0.48,
      maxLife: 0.48,
      color: this.weapon.color
    }));
  }

  screenToWorldPoint(point) {
    return Object.assign({}, point, {
      screenX: point.x,
      x: point.x + this.cameraX
    });
  }

  clampCameraX(x) {
    return clamp(x, 0, Math.max(0, this.worldWidth - WIDTH));
  }

  focusCameraOn(x, immediate) {
    this.cameraTargetX = this.clampCameraX(x - WIDTH / 2);
    if (immediate) this.cameraX = this.cameraTargetX;
  }

  activeProjectile() {
    return this.projectiles.find((item) => item.alive && item.delay <= 0) ||
      this.projectiles.find((item) => item.alive);
  }

  isMovementLocked(index) {
    if (this.phase !== 'flight') return false;
    const projectile = this.activeProjectile();
    return Boolean(projectile && projectile.owner !== index);
  }

  canMovePlayer(index) {
    const player = this.players[index];
    if (!player || player.health <= 0) return false;
    if (this.phase !== 'aim') return false;
    if (this.turn === index) return true;
    return index === 0 && this.isBotDodgeWindow();
  }

  isBotDodgeWindow() {
    return Boolean(
      !this.online &&
      this.turn === 1 &&
      this.phase === 'aim' &&
      this.botTelegraph &&
      this.botTelegraph.life > 0 &&
      this.dodgeState &&
      this.dodgeState.remaining > 0
    );
  }

  isLocalMovementLocked() {
    return !this.canMovePlayer(0);
  }

  updateCamera(dt, immediate) {
    let focusX = this.currentPlayer ? this.currentPlayer.x : WIDTH / 2;
    this.cameraMode = 'aim';
    if (this.impactFocus && this.impactFocus.life > 0) {
      focusX = this.impactFocus.targetX == null ? this.impactFocus.x : this.impactFocus.targetX;
      this.cameraMode = this.impactFocus.mode || 'impact';
    } else if (this.phase === 'flight') {
      const projectile = this.activeProjectile();
      if (projectile) {
        focusX = projectile.x + Math.sign(projectile.vx || 0) * 70;
        this.cameraMode = 'flight';
      }
    } else if (this.dragging) {
      const prediction = this.predictTrajectory(this.angle, this.power, this.weapon.id, 0, true);
      const impact = prediction.impact || prediction.points[prediction.points.length - 1];
      if (impact) focusX = this.players[0].x * 0.58 + impact.x * 0.42;
      this.cameraMode = 'drag';
    }
    this.focusCameraOn(focusX, immediate);
    if (!immediate) {
      const speed = this.cameraMode === 'flight'
        ? 9
        : this.cameraMode === 'finisher'
          ? 13
          : this.cameraMode === 'impact'
            ? 11
            : 6;
      this.cameraX += (this.cameraTargetX - this.cameraX) * Math.min(1, dt * speed);
    }
  }

  requestMove(delta) {
    if (!this.canMovePlayer(0) || !Number.isFinite(delta)) {
      if (this.isMovementLocked(0)) this.message = '炮弹飞行中，无法移动';
      else if (this.botTelegraph && this.turn === 1) this.message = '紧急侧移已用尽，对手即将开火';
      return false;
    }
    const amount = clamp(Math.round(delta), -30, 30);
    if (!amount) return false;
    if (this.online && this.onLocalMove) {
      this.message = this.phase === 'flight' ? '发射方移动站位中' : '同步移动位置';
      Promise.resolve(this.onLocalMove(amount, this.phase === 'flight')).catch((error) => {
        this.message = error.message || '移动失败，请重试';
      });
      return true;
    }
    return this.movePlayer(0, amount);
  }

  getCraterPressure(playerIndex) {
    const player = this.players[playerIndex];
    if (!player || player.health <= 0) return null;
    const crater = this.craters.reduce((deepest, item) => {
      const radius = (item.radius || 0) * 0.72;
      if (!radius || Math.abs(player.x - item.x) > radius) return deepest;
      if (!deepest || (item.depth || 0) > (deepest.depth || 0)) return item;
      return deepest;
    }, null);
    if (!crater) return null;
    return {
      crater,
      movementFactor: 0.6,
      color: crater.color || '#f7a13a'
    };
  }

  movePlayer(index, delta) {
    const player = this.players[index];
    if (!player || player.health <= 0 || !Number.isFinite(delta) || !delta) return false;
    if (!this.canMovePlayer(index)) {
      if (index === 0 && this.isMovementLocked(index)) this.message = '目标锁定中，无法移动';
      return false;
    }
    const evading = index === 0 && this.isBotDodgeWindow();
    const evasionDelta = evading
      ? Math.sign(delta) * Math.min(Math.abs(delta), this.dodgeState.remaining)
      : delta;
    const pressure = this.getCraterPressure(index);
    const pressureDelta = pressure
      ? Math.sign(evasionDelta) * Math.max(1, Math.round(Math.abs(evasionDelta) * pressure.movementFactor))
      : evasionDelta;
    const movement = resolveMapMovement(this.map, player.x, pressureDelta);
    const nextX = clamp(movement.nextX, MOVE_MIN_X, MOVE_MAX_X);
    const other = this.players[1 - index];
    const crossesPlayer = other && other.health > 0 && (
      Math.abs(nextX - other.x) < PLAYER_MIN_DISTANCE ||
      (player.x < other.x && nextX > other.x) ||
      (player.x > other.x && nextX < other.x)
    );
    const blocked = this.obstacles.some((item) => (
      item.hp > 0 &&
      nextX + 30 >= item.x &&
      nextX - 30 <= item.x + item.w &&
      this.groundY(nextX) >= item.y - 12
    ));
    const actual = nextX - player.x;
    if (!actual || blocked || crossesPlayer) {
      this.message = blocked ? '前方有掩体' : crossesPlayer ? '不能穿过对手' : '已到地图边缘';
      return false;
    }
    if (this.isVoidAt(nextX)) {
      player.x = nextX;
      return this.triggerFall(index, 'movement');
    }
    player.x = nextX;
    player.y = this.groundY(nextX);
    player.walkTime = 0.32;
    if (this.battleMode === 'fog' && index === 1) {
      this.movementCue = {
        direction: actual > 0 ? 'right' : 'left',
        life: 0.8
      };
    }
    this.updatePlayerFacings();
    this.spawnMovementFx(player, movement.effect);
    if (evading) {
      const firstDodge = !this.dodgeState.used;
      this.dodgeState.remaining = Math.max(0, this.dodgeState.remaining - Math.abs(actual));
      this.dodgeState.used = true;
      if (firstDodge) {
        this.onEvent('bot_dodge', {
          distance: Math.round(Math.abs(actual)),
          remaining: Math.ceil(this.dodgeState.remaining),
          weaponId: this.botTelegraph.weaponId
        });
      }
      this.message = this.dodgeState.remaining > 0
        ? `紧急侧移：还可移动 ${Math.ceil(this.dodgeState.remaining)} 点`
        : '紧急侧移完成，对手即将开火';
      if (this.dodgeState.remaining <= 0) this.stopMoving();
    } else if (pressure) {
      this.message = index === 0 ? '陷入弹坑，移动受限 60%' : '对手困在弹坑，移动受限';
      this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
        type: 'craterPressure',
        x: player.x,
        y: player.y,
        life: 0.62,
        maxLife: 0.62,
        color: pressure.color
      }));
    } else if (movement.effect === 'spring' && index === 0) {
      this.message = '弹簧跳台加速位移！';
      this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), { type: 'spring', x: player.x, y: player.y, life: 0.55 }));
    } else if (movement.effect === 'iceSlide' && index === 0) {
      this.message = '冰面滑行，移动距离提升！';
      this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), { type: 'iceSlide', x: player.x, y: player.y, life: 0.55 }));
    } else if (movement.effect === 'vineSwing' && index === 0) {
      this.message = '藤蔓跃迁，快速抢占高低差！';
      this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), { type: 'vineSwing', x: player.x, y: player.y, life: 0.55, color: '#75d64b' }));
    } else if (index === 0) {
      this.message = `移动 ${Math.round(Math.abs(actual))} 点`;
    }
    return true;
  }

  setMoveDirection(direction) {
    this.moveDirection = this.canMovePlayer(0) ? Math.sign(direction || 0) : 0;
    if (this.moveDirection) this.requestMove(this.moveDirection * 6);
  }

  stopMoving() {
    this.moveDirection = 0;
  }

  updateMovement(dt) {
    if (!this.moveDirection || !this.canMovePlayer(0)) {
      if (!this.canMovePlayer(0)) this.moveDirection = 0;
      return;
    }
    const aimingSlowdown = this.dragging ? 0.7 : 1;
    const closeRangeSlowdown = Math.abs(this.players[0].x - this.players[1].x) < 160 ? 0.65 : 1;
    const delta = this.moveDirection * PLAYER_MOVE_SPEED * aimingSlowdown * closeRangeSlowdown * dt;
    if (this.online) {
      this.onlineMoveTimer -= dt;
      this.onlineMoveDistance += Math.abs(delta);
      if (this.onlineMoveTimer <= 0) {
        this.onlineMoveTimer = 0.08;
        const distance = clamp(this.onlineMoveDistance, 1, 30);
        this.onlineMoveDistance = 0;
        this.requestMove(this.moveDirection * distance);
      }
      return;
    }
    this.movePlayer(0, delta);
  }

  updateBotMovement(dt) {
    if (this.online || this.botTelegraph || !this.canMovePlayer(1) || this.onboardingStage === 1) return;
    this.botMoveTimer -= dt;
    if (this.botMoveTimer <= 0) {
      this.botMoveTimer = 0.32;
      const hostile = this.projectiles.find((item) => item.alive && item.owner === 0);
      if (hostile) {
        this.botMoveDirection = this.players[1].x < hostile.x ? -1 : 1;
      } else if (Math.random() > 0.45) {
        this.botMoveDirection *= -1;
      }
    }
    const closeRangeSlowdown = Math.abs(this.players[0].x - this.players[1].x) < 160 ? 0.65 : 1;
    const moved = this.movePlayer(1, this.botMoveDirection * PLAYER_MOVE_SPEED * 0.72 * closeRangeSlowdown * dt);
    if (!moved) this.botMoveDirection *= -1;
  }

  updatePlayerFacings() {
    const leftIsPlayer = this.players[0].x <= this.players[1].x;
    this.players[0].facing = leftIsPlayer ? 1 : -1;
    this.players[1].facing = leftIsPlayer ? -1 : 1;
  }

  spawnMovementFx(player, mechanicEffect) {
    if (player.moveFxTimer > 0) return;
    player.moveFxTimer = 0.09;
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: mechanicEffect === 'iceSlide' ? 'moveIce' : 'moveDust',
      x: player.x - player.facing * 18,
      y: player.y + 12,
      life: 0.28,
      color: mechanicEffect === 'iceSlide' ? '#bdf8ff' : '#d9c49c'
    }));
    if (this.mechanicFx.length > 28) this._mechanicFxPool.release(this.mechanicFx.shift());
  }

  getMuzzlePosition(player, angle, weapon) {
    const radians = angle * Math.PI / 180;
    const proneGripX = 38 * PLAYER_VISUAL_SCALE;
    const proneGripY = -42 * PLAYER_VISUAL_SCALE;
    const proneBarrelLength = Math.min(42, Math.max(28, weapon.muzzleOffset * 0.34)) * PLAYER_VISUAL_SCALE;
    return {
      x: player.x + player.facing * (proneGripX + Math.cos(radians) * proneBarrelLength),
      y: player.y + proneGripY - Math.sin(radians) * proneBarrelLength
    };
  }

  resolveProjectileElement(weaponId, requestedElement) {
    const weapon = this.getProjectileWeapon(weaponId);
    if (weaponId === 'pistol' && requestedElement === 'ice') return 'ice';
    return weapon.element || null;
  }

  fire(angle, power, weaponId, visualElement) {
    if (this.phase !== 'aim') return false;
    const shooter = this.currentPlayer;
    const selectedId = weaponId || (this.turn === 0 ? this.weapon.id : this.botWeaponId);
    if (this.turn === 0 && !this.isWeaponUnlocked(selectedId)) {
      this.message = '完成当前新手训练后解锁';
      return false;
    }
    const ammo = shooter.ammo[selectedId] != null ? shooter.ammo[selectedId] : Infinity;
    const accepted = this.service.validateShot({
      angle: angle || this.angle,
      power: power || this.power,
      weaponId: selectedId,
      ammo
    });
    if (!accepted.ok) {
      this.message = accepted.reason;
      return false;
    }
    const projectileElement = this.resolveProjectileElement(selectedId, visualElement);

    if (this.online && this.turn === 0 && !this.applyingNetworkShot) {
      this.phase = 'waiting';
      this.message = '等待服务端校验弹道';
      const shotPayload = {
        angle: accepted.angle,
        power: accepted.power,
        weaponId: selectedId
      };
      if (projectileElement === 'ice') shotPayload.visualElement = 'ice';
      Promise.resolve(this.onLocalShot && this.onLocalShot(shotPayload)).catch((error) => {
        this.phase = 'aim';
        this.message = error.message || '网络异常，请重试';
      });
      return true;
    }

    this.launchAcceptedShot(accepted, selectedId, projectileElement);
    return true;
  }

  launchAcceptedShot(accepted, selectedId, visualElement) {
    const shooter = this.currentPlayer;
    shooter.aimAngle = accepted.angle;
    if (this.turn === 0) this.shotCoach = null;
    const chargeRatio = shotChargeRatio(accepted.power);
    shooter.recoil = 1.08 + chargeRatio * 0.62;
    this.weaponManager.consume(shooter, selectedId);
    shooter.stats.shots += accepted.weapon.projectiles;
    const weaponUsage = ensureWeaponUsage(shooter.stats, selectedId);
    if (weaponUsage) {
      weaponUsage.uses += 1;
      weaponUsage.shots += accepted.weapon.projectiles;
    }
    this.phase = 'flight';
    this.phaseTimer = 0;
    this.activeShotTelemetry = {
      shotId: accepted.shotId,
      weaponId: selectedId,
      owner: this.turn,
      startedAt: Date.now(),
      hit: false,
      damage: 0,
      critical: false,
      coverBlocked: false,
      dodgeAttempt: this.turn === 1 && this.dodgeState && this.dodgeState.used
        ? {
          distance: Math.round(this.dodgeState.max - this.dodgeState.remaining),
          threshold: this.dodgeState.perfectThreshold,
          committed: this.dodgeState.max - this.dodgeState.remaining >= this.dodgeState.perfectThreshold,
          weaponId: selectedId
        }
        : null
    };
    if (this.turn === 0 && selectedId !== 'flare') this.currentLocalShotGuideCaptured = false;
    this.players[1 - this.turn].moveRemaining = 120;
    this.message = this.turn === 0
      ? '发射！目标锁定，炮弹飞行中对手不可移动'
      : '对手发射！你已被锁定，等待落点';

    accepted.weapon.spread.forEach((spread, index) => {
      const shotAngle = (accepted.angle + spread) * Math.PI / 180;
      const baseSpeed = accepted.power * BALLISTIC_SPEED_SCALE * accepted.weapon.speed;
      const muzzle = this.getMuzzlePosition(shooter, accepted.angle, accepted.weapon);
      this.projectiles.push(this.projectileManager.create({
        id: `${accepted.shotId}_${index}`,
        weaponId: selectedId,
        owner: this.turn,
        element: visualElement || accepted.weapon.element || null,
        shooter: {
          x: muzzle.x,
          y: muzzle.y,
          facing: shooter.facing
        },
        angle: shotAngle,
        speed: baseSpeed,
        gravity: 172 * accepted.weapon.gravity * (this.map.gravityScale || 1),
        delay: index * 0.13,
        bounces: accepted.weapon.bounces
      }));
    });
    const muzzle = this.getMuzzlePosition(shooter, accepted.angle, accepted.weapon);
    this.visibilityRevealSystem.revealMuzzle(this.turn, muzzle.x, muzzle.y);
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: 'muzzle',
      style: accepted.weapon.muzzleFx,
      x: muzzle.x,
      y: muzzle.y,
      life: 0.24 + chargeRatio * 0.08,
      maxLife: 0.24 + chargeRatio * 0.08,
      color: accepted.weapon.color
    }));
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: 'launchShock',
      x: muzzle.x,
      y: muzzle.y,
      life: 0.34,
      maxLife: 0.34,
      color: accepted.weapon.color,
      power: chargeRatio,
      facing: shooter.facing
    }));
    this.shake = Math.max(
      this.shake,
      2.6 + chargeRatio * 4 + Math.min(3.2, (accepted.weapon.blastRadius || 24) / 34)
    );
    this.onEvent('fire', {
      weaponId: selectedId,
      element: visualElement || accepted.weapon.element || null,
      power: accepted.power,
      projectiles: accepted.weapon.projectiles
    });
  }

  fireFlare() {
    if (!this.fogOfWarManager.enabled || this.phase !== 'aim' || this.turn !== 0) return false;
    const shooter = this.players[0];
    if (!shooter.ammo.flare) {
      this.message = '本局照明弹已使用';
      return false;
    }
    const fired = this.fire(this.angle, this.power, 'flare');
    if (fired) this.message = '照明弹发射：落点将照亮大范围区域';
    return fired;
  }

  tacticalAvailability(actionId) {
    const action = actionId === 'chainsaw'
      ? {
        id: 'chainsaw',
        usedKey: 'chainsawUsed',
        maxRange: 190,
        obstacleRange: 200,
        playerDamage: 26,
        obstacleDamage: 86,
        color: '#ff9f43',
        effect: 'chainsawSpin',
        label: '电锯强拆'
      }
      : {
        id: 'knife',
        usedKey: 'knifeUsed',
        maxRange: 180,
        playerDamage: 16,
        color: '#61e4ff',
        effect: 'knifeSlash',
        label: '疾跑斩'
      };
    if (this.phase !== 'aim' || this.turn !== 0) return { action, available: false, reason: '等待自己的瞄准回合' };
    if (this.online) return { action, available: false, reason: '好友与线上对战保持炮战公平' };
    if (this.onboardingStage) return { action, available: false, reason: '完成新手训练后开放' };
    if (action.id === 'chainsaw' && this.mode !== 'campaign') {
      return { action, available: false, reason: '电锯仅在闯关与活动战开放' };
    }
    if (this.tactical[action.usedKey]) return { action, available: false, reason: '本局已使用' };

    const shooter = this.players[0];
    const target = this.players[1];
    const targetDistance = Math.abs(target.x - shooter.x);
    if (target.health > 0 && targetDistance <= action.maxRange) {
      return { action, available: true, target, targetDistance };
    }
    if (action.id === 'chainsaw') {
      const obstacle = this.findChainsawObstacle(shooter, action.obstacleRange);
      if (obstacle) return { action, available: true, obstacle, targetDistance: Math.abs(obstacle.x + obstacle.w / 2 - shooter.x) };
    }
    return {
      action,
      available: false,
      reason: action.id === 'chainsaw' ? '靠近敌人或掩体 190 距离内' : '靠近敌人 180 距离内'
    };
  }

  findChainsawObstacle(shooter, maxRange) {
    return this.obstacles
      .filter((item) => !item.destroyed && item.hp > 0)
      .filter((item) => Math.abs(item.x + item.w / 2 - shooter.x) <= maxRange)
      .sort((a, b) => (
        Math.abs(a.x + a.w / 2 - shooter.x) - Math.abs(b.x + b.w / 2 - shooter.x)
      ))[0] || null;
  }

  canUseTacticalAction(actionId) {
    return this.tacticalAvailability(actionId).available;
  }

  useDashSlash() {
    return this.useTacticalAction('knife');
  }

  useChainsawRush() {
    return this.useTacticalAction('chainsaw');
  }

  useTacticalAction(actionId) {
    const availability = this.tacticalAvailability(actionId);
    if (!availability.available) {
      this.message = availability.reason;
      return false;
    }
    const { action, target, obstacle } = availability;
    const shooter = this.players[0];
    const anchorX = target ? target.x : obstacle.x + obstacle.w / 2;
    const direction = Math.sign(anchorX - shooter.x) || shooter.facing || 1;
    const startX = shooter.x;
    const stopDistance = target ? 76 : Math.max(42, obstacle.w / 2 + 22);
    shooter.x = clamp(Math.round(anchorX - direction * stopDistance), MOVE_MIN_X, MOVE_MAX_X);
    shooter.y = this.groundY(shooter.x);
    shooter.facing = direction;
    shooter.walkTime = 0.56;
    shooter.recoil = 0.78;
    shooter.hitVelocity += direction * 90;
    this.tactical[action.usedKey] = true;

    const impact = {
      x: target ? target.x : obstacle.x + obstacle.w / 2,
      y: target ? target.y - 48 : obstacle.y + obstacle.h / 2
    };
    const maxLife = action.id === 'chainsaw' ? 0.72 : 0.5;
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: 'dashTrail',
      startX,
      x: shooter.x,
      y: shooter.y - 26,
      direction,
      color: action.color,
      life: 0.38,
      maxLife: 0.38
    }));
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: action.effect,
      x: impact.x,
      y: impact.y,
      direction,
      color: action.color,
      life: maxLife,
      maxLife
    }));
    this.impactFocus = { x: impact.x, y: impact.y, life: 0.62, mode: 'impact' };
    this.shake = Math.max(this.shake, action.id === 'chainsaw' ? 10 : 6);

    if (target) {
      const damage = action.playerDamage;
      target.health = Math.max(0, target.health - damage);
      target.hitFlash = 0.45;
      target.hitVelocity = direction * (action.id === 'chainsaw' ? 260 : 175);
      target.walkTime = 0.3;
      shooter.stats.damage += damage;
      shooter.stats.hits += 1;
      shooter.stats.bestHit = Math.max(shooter.stats.bestHit, damage);
      shooter.stats.hitStreak = (shooter.stats.hitStreak || 0) + 1;
      shooter.stats.bestHitStreak = Math.max(shooter.stats.bestHitStreak || 0, shooter.stats.hitStreak);
      this.floaters.push(Object.assign(this._floaterPool.acquire(), {
        x: target.x,
        y: target.y - 76,
        text: `-${damage}`,
        life: 1.05,
        critical: action.id === 'chainsaw',
        color: action.color
      }));
      this.hitMarker = {
        x: target.x,
        y: target.y - 46,
        life: 0.72,
        maxLife: 0.72,
        critical: action.id === 'chainsaw'
      };
      this.addHighlight(action.id === 'chainsaw' ? '电锯贴脸' : '疾跑突袭');
      if (target.health <= 0) this.createTacticalFinisher(target, action, impact);
    } else if (obstacle) {
      const previousHp = obstacle.hp;
      obstacle.hp = Math.max(0, obstacle.hp - action.obstacleDamage);
      obstacle.destroyed = obstacle.hp <= 0;
      obstacle.hitFlash = 0.28;
      obstacle.hitShake = 8;
      obstacle.crackLevel = Math.min(3, Math.ceil((1 - obstacle.hp / obstacle.maxHp) * 3));
      this.spawnObstacleDebris(obstacle, impact, previousHp - obstacle.hp);
      this.floaters.push(Object.assign(this._floaterPool.acquire(), {
        x: impact.x,
        y: obstacle.y - 24,
        text: obstacle.destroyed ? '强拆破坏!' : `掩体 -${previousHp - obstacle.hp}`,
        life: 1.05,
        critical: obstacle.destroyed,
        color: action.color
      }));
      if (obstacle.destroyed) {
        this.addHighlight('电锯强拆');
        this.onEvent('cover_break', { weaponId: 'chainsaw', obstacleType: obstacle.type, damage: previousHp - obstacle.hp });
        if (obstacle.type === 'explosiveBarrel') this.triggerChainExplosion(obstacle, 0);
      }
    }
    this.onEvent('tactical_action', {
      actionId,
      damage: target ? action.playerDamage : 0,
      obstacleDamage: obstacle ? action.obstacleDamage : 0,
      campaignOnly: action.id === 'chainsaw'
    });
    this.message = target
      ? `${action.label}命中，结束本回合`
      : '电锯强拆成功，弹道已打开';
    this.phase = 'resolve';
    this.phaseTimer = this.finisher ? Math.max(0.9, this.finisher.life + 0.06) : 0.72;
    return true;
  }

  createTacticalFinisher(target, action, impact) {
    if (!target.deathTime) target.deathTime = Date.now();
    this.impactFocus = {
      x: impact.x,
      y: impact.y,
      targetX: target.x,
      targetY: target.y - 52,
      life: 1.1,
      mode: 'finisher'
    };
    this.finisher = {
      text: action.id === 'chainsaw' ? '电锯终结' : '刀锋终结',
      subtitle: action.id === 'chainsaw' ? '强拆贴脸，直接带走' : '疾跑切入，完成收割',
      damage: action.playerDamage,
      weaponId: action.id,
      critical: action.id === 'chainsaw',
      x: target.x,
      y: target.y - 54,
      life: 1.32,
      maxLife: 1.32,
      color: action.color
    };
    this.addHighlight('近战终结');
    this.onEvent('finisher', { weaponId: action.id, damage: action.playerDamage, tactical: true });
  }

  update(dt) {
    dt = Math.min(dt, 0.035);
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - dt);
      this.updateCamera(dt);
      return;
    }
    this.shake = Math.max(0, this.shake - dt * 20);
    this.updateEffects(dt);
    this.updateBotTelegraph(dt);
    this.visibilityRevealSystem.update(dt);
    this.updateMovement(dt);
    this.updateBotMovement(dt);
    this.players.forEach((player) => {
      player.displayHealth += (player.health - player.displayHealth) * Math.min(1, dt * 9);
      player.hitFlash = Math.max(0, player.hitFlash - dt);
      player.hitVelocity += (-player.hitOffset * 42 - player.hitVelocity * 11) * dt;
      player.hitOffset += player.hitVelocity * dt;
      player.recoil = Math.max(0, (player.recoil || 0) - dt * 8.5);
      player.walkTime = Math.max(0, player.walkTime - dt);
      player.moveFxTimer = Math.max(0, player.moveFxTimer - dt);
    });
    this.obstacles.forEach((obstacle) => {
      obstacle.hitFlash = Math.max(0, (obstacle.hitFlash || 0) - dt);
      obstacle.hitShake = Math.max(0, (obstacle.hitShake || 0) - dt * 18);
    });

    if (this.phase === 'aim') {
      if (this.turnTimerStarted) this.turnTime -= dt;
      if (
        this.turn === 1 &&
        !this.online &&
        this.turnTime < this.turnDuration - 1.1
      ) {
        if (this.onboardingStage === 1) this.skipTurn('新手保护：机器人本回合不攻击');
        else this.botAct();
      }
      if (this.turnTime <= 0) {
        if (this.turn === 0) this.skipTurn('本回合超时，已跳过');
        else if (!this.online) this.botAct(true);
      }
      this.updateCamera(dt);
      return;
    }

    if (this.phase === 'flight') {
      this.updateProjectiles(dt);
      if (!this.projectiles.some((item) => item.alive || item.delay > 0)) {
        this.finishShotTelemetry();
        this.phase = 'resolve';
        const finisherHold = this.finisher
          ? Math.max(0.35, (this.finisher.life || this.finisher.maxLife || 1.2) + 0.06)
          : 0.35;
        this.phaseTimer = finisherHold;
      }
      this.updateCamera(dt);
      return;
    }

    if (this.phase === 'resolve') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.advanceTurn();
      this.updateCamera(dt);
    }
  }

  updateBotTelegraph(dt) {
    if (!this.botTelegraph) return;
    if (this.phase !== 'aim' || this.turn !== 1) {
      this.botTelegraph = null;
      this.dodgeState = null;
      return;
    }
    this.botTelegraph.life = Math.max(0, this.botTelegraph.life - dt);
  }

  finishShotTelemetry() {
    const telemetry = this.activeShotTelemetry;
    if (!telemetry) return;
    const durationMs = Math.max(0, Date.now() - telemetry.startedAt);
    if (
      telemetry.owner === 1 &&
      telemetry.dodgeAttempt &&
      telemetry.dodgeAttempt.committed &&
      !telemetry.hit &&
      !telemetry.coverBlocked
    ) {
      this.triggerPerfectDodge(telemetry);
    }
    if (telemetry.owner === 0) {
      this.onEvent('shot_flight', {
        weaponId: telemetry.weaponId,
        durationMs
      });
      this.onEvent('shot_result', {
        weaponId: telemetry.weaponId,
        hit: telemetry.hit ? 1 : 0,
        damage: telemetry.damage,
        critical: telemetry.critical ? 1 : 0,
        durationMs
      });
    }
    this.activeShotTelemetry = null;
  }

  triggerPerfectDodge(telemetry) {
    const player = this.players[0];
    if (!player || player.health <= 0) return;
    const weapon = this.getProjectileWeapon(telemetry.weaponId);
    this.floaters.push(Object.assign(this._floaterPool.acquire(), {
      x: player.x,
      y: player.y - 132,
      text: '完美闪避!',
      life: 1.02,
      critical: true,
      color: '#9ff2d0'
    }));
    this.shareEffects.push(Object.assign(this._shareEffectPool.acquire(), {
      type: 'dodgeSurge',
      x: player.x,
      y: player.y - 74,
      life: 0.9,
      maxLife: 0.9,
      color: '#9ff2d0'
    }));
    this.addHighlight('完美闪避');
    this.message = `完美闪避！躲开${weapon.name}火力`;
    this.onEvent('perfect_dodge', {
      weaponId: telemetry.weaponId,
      distance: telemetry.dodgeAttempt.distance
    });
  }

  updateProjectiles(dt) {
    this.projectiles.forEach((projectile) => {
      if (!projectile.alive) return;
      projectile.realAge = (projectile.realAge || 0) + dt;
      const flightCap = projectile.weaponId === 'grenade' ? 2 : 1.5;
      const configuredScale = PROJECTILE_TIME_SCALE[projectile.weaponId] || 1;
      const timeScale = projectile.realAge >= flightCap - 0.16
        ? Math.max(configuredScale, 12)
        : configuredScale;
      if (projectile.delay > 0) {
        projectile.delay -= dt * timeScale;
        return;
      }
      const simulationDt = dt * timeScale;
      projectile.age = (projectile.age || 0) + simulationDt;
      const steps = Math.max(1, Math.ceil(simulationDt / (1 / 120)));
      const stepTime = simulationDt / steps;
      for (let step = 0; step < steps && projectile.alive; step += 1) {
        const weapon = this.getProjectileWeapon(projectile.weaponId);
        const previous = this.projectileManager.step(projectile, stepTime, this.wind, weapon.windFactor);
        this.visibilityRevealSystem.recordTrail(previous, projectile);

        const target = this.players[1 - projectile.owner];
        const directContact = this.segmentCharacterHit(previous, projectile, target);
        const obstacle = weapon.piercesObstacles ? null : this.obstacles.find((item) => (
          item.hp > 0 &&
          projectile.x >= item.x &&
          projectile.x <= item.x + item.w &&
          projectile.y >= item.y &&
          projectile.y <= item.y + item.h
        ));
        const hitGround = !this.isVoidAt(projectile.x) && projectile.y >= this.groundY(projectile.x);
        const out = projectile.x < -80 || projectile.x > this.worldWidth + 80 || projectile.y > HEIGHT + 80;
        if (hitGround && projectile.weaponId === 'grenade' && projectile.bounces > 0) {
          projectile.y = this.groundY(projectile.x) - 3;
          projectile.vy = -Math.max(75, Math.abs(projectile.vy) * 0.56);
          projectile.vx *= 0.72;
          projectile.bounces -= 1;
          projectile.bounceCount = (projectile.bounceCount || 0) + 1;
          this.recordProjectileTrail(projectile);
          this.spawnImpactParticles(
            { x: projectile.x, y: this.groundY(projectile.x) },
            weapon,
            { bounce: true, element: projectile.element || weapon.element, surface: 'ground' }
          );
          this.onEvent('bounce', {
            weaponId: projectile.weaponId,
            element: projectile.element || weapon.element || null
          });
          continue;
        }
        if (directContact || obstacle || hitGround || out) {
          projectile.alive = false;
          if (directContact) {
            projectile.x = directContact.x;
            projectile.y = directContact.y;
          }
          this.recordProjectileTrail(projectile);
          if (!out) this.captureLastShotGuide(projectile);
          if (!out) this.impact(projectile, target, Boolean(directContact), obstacle, directContact && directContact.zone);
        } else {
          this.recordProjectileTrail(projectile);
        }
      }
    });
  }

  recordProjectileTrail(projectile) {
    const previous = projectile.trail[projectile.trail.length - 1];
    if (previous && Math.hypot(projectile.x - previous.x, projectile.y - previous.y) < 2.2) return;
    projectile.trail.push({
      x: projectile.x,
      y: projectile.y,
      speed: Math.hypot(projectile.vx || 0, projectile.vy || 0)
    });
    if (projectile.guideTrail && projectile.guideTrail.length < 180) {
      projectile.guideTrail.push({ x: projectile.x, y: projectile.y });
    }
    if (projectile.trail.length > 34) {
      projectile.trail.splice(0, projectile.trail.length - 34);
    }
  }

  captureLastShotGuide(projectile) {
    if (
      projectile.owner !== 0 ||
      projectile.weaponId === 'flare' ||
      this.currentLocalShotGuideCaptured
    ) return;
    const source = projectile.guideTrail && projectile.guideTrail.length > 1
      ? projectile.guideTrail
      : projectile.trail || [];
    const points = source
      .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
      .map((point) => ({ x: point.x, y: point.y }));
    if (points.length < 2) return;
    const shooter = this.players[projectile.owner];
    this.lastShotGuide = {
      weaponId: projectile.weaponId,
      points,
      originOffset: shooter
        ? {
            x: points[0].x - shooter.x,
            y: points[0].y - shooter.y
          }
        : null,
      round: this.round
    };
    this.currentLocalShotGuideCaptured = true;
  }

  predictTrajectory(angle, power, weaponId, owner, isDragging) {
    const weapon = this.weaponManager.get(weaponId);
    const shooterIndex = owner == null ? 0 : owner;
    const shooter = this.players[shooterIndex];
    const target = this.players[1 - shooterIndex];
    const radians = angle * Math.PI / 180;
    const speed = power * BALLISTIC_SPEED_SCALE * weapon.speed;
    const muzzle = this.getMuzzlePosition(shooter, angle, weapon);
    const state = {
      weaponId,
      x: muzzle.x,
      y: muzzle.y,
      vx: Math.cos(radians) * speed * shooter.facing,
      vy: -Math.sin(radians) * speed,
      bounces: weapon.bounces || 0
    };
    const points = [{ x: state.x, y: state.y }];
    const bouncePoints = [];
    const piercedObstacleIds = [];
    let impact = null;
    let impactType = null;
    let impactObstacleId = null;
    const dt = 1 / 120;
    const assistRatio = this.onboardingStage > 0 ? 1 : (weapon.assistRatio || 0.7);
    const maxSteps = Math.round(980 * assistRatio);
    for (let step = 0; step < maxSteps; step += 1) {
      const previous = { x: state.x, y: state.y };
      state.vx += this.wind * 7.8 * (weapon.windFactor == null ? 1 : weapon.windFactor) * dt;
      state.vy += 172 * weapon.gravity * (this.map.gravityScale || 1) * dt;
      state.x += state.vx * dt;
      state.y += state.vy * dt;
      if (step % 6 === 0) points.push({ x: state.x, y: state.y });
      const targetHit = this.segmentCharacterHit(previous, state, target);
      const obstacle = this.obstacles.find((item) => (
        item.hp > 0 &&
        state.x >= item.x &&
        state.x <= item.x + item.w &&
        state.y >= item.y &&
        state.y <= item.y + item.h
      ));
      if (weapon.piercesObstacles && obstacle && !piercedObstacleIds.includes(obstacle.id)) {
        piercedObstacleIds.push(obstacle.id);
      }
      const obstacleHit = !weapon.piercesObstacles && Boolean(obstacle);
      const groundHit = !this.isVoidAt(state.x) && state.y >= this.groundY(state.x);
      const out = state.x < -80 || state.x > this.worldWidth + 80 || state.y > HEIGHT + 80;
      if (groundHit && weapon.id === 'grenade' && state.bounces > 0) {
        bouncePoints.push({ x: state.x, y: this.groundY(state.x) });
        state.y = this.groundY(state.x) - 3;
        state.vy = -Math.max(75, Math.abs(state.vy) * 0.56);
        state.vx *= 0.72;
        state.bounces -= 1;
        continue;
      }
      if (targetHit || obstacleHit || groundHit || out) {
        impact = targetHit || { x: state.x, y: state.y };
        impactType = targetHit ? 'target' : obstacleHit ? 'obstacle' : groundHit ? 'ground' : 'out';
        impactObstacleId = obstacleHit && obstacle ? obstacle.id : null;
        points.push({ x: impact.x, y: impact.y });
        break;
      }
    }
    return { points, bouncePoints, piercedObstacleIds, impact, impactType, impactObstacleId };
  }

  segmentCharacterHit(start, end, target) {
    const padding = this.projectileManager.radius(end.weaponId);
    const left = target.x - 31 * PLAYER_VISUAL_SCALE - padding;
    const right = target.x + 31 * PLAYER_VISUAL_SCALE + padding;
    const top = target.y - 102 * PLAYER_VISUAL_SCALE - padding;
    const bottom = target.y + 18 * PLAYER_VISUAL_SCALE + padding;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let near = 0;
    let far = 1;
    const axes = [
      [start.x, dx, left, right],
      [start.y, dy, top, bottom]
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

  buildShotCoach(projectile, shooter, target, impact, weapon, obstacle, nearMiss) {
    if (!projectile || projectile.owner !== 0 || !shooter || !target) return null;
    if (obstacle) {
      return {
        title: '掩体挡住',
        detail: weapon && weapon.piercesObstacles ? '保持角度，稍微加力穿过去' : '抬高 3° 或换穿甲炮',
        progress: '先破掩体',
        life: 2.8,
        maxLife: 2.8,
        color: '#ffd23f'
      };
    }
    const direction = Math.sign(target.x - shooter.x) || shooter.facing || 1;
    const signedMiss = (impact.x - target.x) * direction;
    const distance = Math.abs(signedMiss);
    if (nearMiss || distance <= (weapon.blastRadius || 0) + 54) {
      return {
        title: '差一点命中',
        detail: '保持力度，只微调 2°',
        progress: '下一炮可压制',
        life: 2.8,
        maxLife: 2.8,
        color: weapon.color || '#ffd23f'
      };
    }
    const step = distance > 180 ? 10 : distance > 95 ? 7 : 4;
    if (signedMiss < 0) {
      return {
        title: '落点偏短',
        detail: `力度 +${step}，角度先别大改`,
        progress: `差 ${Math.round(distance)} 距离`,
        life: 2.8,
        maxLife: 2.8,
        color: '#42c8ff'
      };
    }
    return {
      title: '落点偏远',
      detail: `力度 -${step}，保持当前角度`,
      progress: `多 ${Math.round(distance)} 距离`,
      life: 2.8,
      maxLife: 2.8,
      color: '#ff9f43'
    };
  }

  impact(projectile, target, directHit, obstacle, hitZone) {
    const impact = { x: projectile.x, y: projectile.y };
    const shooter = this.players[projectile.owner];
    const weapon = this.getProjectileWeapon(projectile.weaponId);
    const element = projectile.element || weapon.element || null;
    const ground = this.groundY(impact.x);
    const surface = directHit
      ? 'character'
      : obstacle
        ? 'obstacle'
        : Math.abs(impact.y - ground) < 40
          ? 'ground'
          : 'air';
    if (!this.impactFocus || this.impactFocus.mode !== 'finisher') {
      this.impactFocus = { x: impact.x, y: impact.y, life: 0.92, mode: 'impact' };
    }
    if (Math.abs(impact.x - shooter.x) > 520) this.addHighlight('超远命中');
    if (obstacle) this.addHighlight('掩体压制');
    if (projectile.weaponId === 'flare') {
      const radius = (this.map.mechanic && this.map.mechanic.flareLightRadius) || 235;
      this.visibilityRevealSystem.addImpactLight(impact.x, impact.y, {
        radius,
        duration: 3,
        type: 'flare'
      });
      this.explosions.push(Object.assign(this._explosionPool.acquire(), {
        x: impact.x,
        y: impact.y,
        radius: 52,
        life: 0.7,
        color: FLARE_WEAPON.color,
        style: 'illumination'
      }));
      this.spawnImpactParticles(impact, FLARE_WEAPON, { flare: true });
      this.message = '照明区域已展开，观察敌人轮廓';
      this.addHighlight('照明弹侦察');
      this.onEvent('flare', {
        x: impact.x,
        y: impact.y,
        weaponId: 'flare',
        element: FLARE_WEAPON.element || null
      });
      return;
    }
    const targetCraterPressure = this.getCraterPressure(1 - projectile.owner);
    const settlement = this.service.settleImpact({
      weaponId: projectile.weaponId,
      impact,
      target,
      directHit,
      hitZone,
      damageMultiplier: targetCraterPressure ? CRATER_FOLLOW_UP_DAMAGE_MULTIPLIER : 1
    });
    const selfSettlement = this.service.settleImpact({
      weaponId: projectile.weaponId,
      impact,
      target: shooter,
      directHit: false,
      hitZone: null
    });
    let obstacleDamage = 0;
    let obstacleDestroyed = false;
    if (this.activeShotTelemetry && this.activeShotTelemetry.owner === projectile.owner) {
      this.activeShotTelemetry.hit = this.activeShotTelemetry.hit || settlement.hit;
      this.activeShotTelemetry.damage += settlement.hit ? settlement.damage : 0;
      this.activeShotTelemetry.critical = this.activeShotTelemetry.critical || settlement.critical;
      this.activeShotTelemetry.coverBlocked = this.activeShotTelemetry.coverBlocked || Boolean(obstacle);
    }
    if (obstacle) {
      const previousHp = obstacle.hp;
      obstacleDamage = Math.round(weapon.damage * (weapon.obstacleDamage == null ? 1 : weapon.obstacleDamage));
      obstacle.hp = Math.max(0, obstacle.hp - obstacleDamage);
      obstacle.maxHp = obstacle.maxHp || previousHp;
      obstacle.destroyed = obstacle.hp <= 0;
      obstacle.hitFlash = 0.24;
      obstacle.hitShake = Math.min(7, 2 + obstacleDamage / 10);
      obstacle.crackLevel = Math.min(3, Math.ceil((1 - obstacle.hp / obstacle.maxHp) * 3));
      this.spawnObstacleDebris(obstacle, impact, previousHp - obstacle.hp);
      obstacleDestroyed = obstacle.destroyed;
      if (obstacleDestroyed) {
        this.addHighlight('掩体击碎');
        this.onEvent('cover_break', {
          weaponId: projectile.weaponId,
          element,
          obstacleType: obstacle.type,
          damage: obstacleDamage
        });
      }
      if (obstacle.type === 'explosiveBarrel' && obstacle.destroyed) {
        this.triggerChainExplosion(obstacle, projectile.owner);
      }
    }
    if (settlement.hit) {
      if (projectile.owner === 0) this.shotCoach = null;
      this.visibilityRevealSystem.revealPlayer(1 - projectile.owner, 1);
      const targetHealthBefore = target.health;
      target.health = Math.max(0, target.health - settlement.damage);
      target.hitFlash = settlement.critical ? 0.52 : 0.38;
      target.hitVelocity = (projectile.owner === 0 ? 1 : -1) * (settlement.critical ? 230 : 185);
      const targetKnockback = this.applyBlastKnockback(1 - projectile.owner, impact, weapon, settlement.damage, {
        directHit,
        critical: settlement.critical,
        sourceX: shooter.x
      });
      shooter.stats.damage += settlement.damage;
      shooter.stats.hits += 1;
      shooter.stats.bestHit = Math.max(shooter.stats.bestHit, settlement.damage);
      shooter.stats.hitStreak = (shooter.stats.hitStreak || 0) + 1;
      shooter.stats.bestHitStreak = Math.max(shooter.stats.bestHitStreak || 0, shooter.stats.hitStreak);
      const weaponUsage = ensureWeaponUsage(shooter.stats, projectile.weaponId);
      if (weaponUsage) {
        weaponUsage.hits += 1;
        weaponUsage.damage += settlement.damage;
      }
      this.floaters.push(Object.assign(this._floaterPool.acquire(), {
        x: target.x,
        y: target.y - 70,
        text: `${settlement.critical ? '暴击! ' : '-'}${settlement.damage}`,
        life: 1.1,
        critical: settlement.critical
      }));
      if (targetKnockback && targetKnockback.distance >= 24) {
        this.floaters.push(Object.assign(this._floaterPool.acquire(), {
          x: target.x,
          y: target.y - 105,
          text: `击退 ${Math.round(targetKnockback.distance)}`,
          life: 0.82,
          critical: targetKnockback.distance >= 48,
          color: weapon.color
        }));
        if (targetKnockback.distance >= 38) this.addHighlight('爆炸击退');
      }
      if (shooter.stats.hitStreak >= 2) {
        this.addHighlight('连环命中');
        const comboDirection = Math.sign(target.x - shooter.x) || shooter.facing || 1;
        const comboX = target.x - comboDirection * 74;
        this.floaters.push(Object.assign(this._floaterPool.acquire(), {
          x: comboX,
          y: target.y - 142,
          text: `${shooter.stats.hitStreak}连击!`,
          life: 0.95,
          critical: true,
          color: '#9ff2d0'
        }));
        this.shareEffects.push(Object.assign(this._shareEffectPool.acquire(), {
          type: 'comboSurge',
          x: comboX,
          y: target.y - 96,
          life: 0.88,
          maxLife: 0.88,
          streak: shooter.stats.hitStreak,
          color: shooter.stats.hitStreak >= 3 ? '#ffe066' : '#9ff2d0'
        }));
        this.onEvent('combo', {
          streak: shooter.stats.hitStreak,
          damage: settlement.damage,
          critical: settlement.critical,
          weaponId: projectile.weaponId,
          element
        });
      }
      if (targetCraterPressure && settlement.bonusDamage > 0) {
        this.floaters.push(Object.assign(this._floaterPool.acquire(), {
          x: target.x,
          y: target.y - 116,
          text: `陷坑追击 +${settlement.bonusDamage}`,
          life: 0.92,
          critical: true,
          color: '#ffd166'
        }));
        this.shareEffects.push(Object.assign(this._shareEffectPool.acquire(), {
          type: 'craterSurge',
          x: target.x,
          y: target.y - 72,
          life: 0.86,
          maxLife: 0.86,
          color: targetCraterPressure.color || '#f7a13a'
        }));
        this.addHighlight('陷坑追击');
        this.onEvent('crater_followup', {
          weaponId: projectile.weaponId,
          element,
          bonusDamage: settlement.bonusDamage,
          damageMultiplier: settlement.damageMultiplier
        });
      }
      if ((projectile.bounceCount || 0) > 0) {
        this.floaters.push(Object.assign(this._floaterPool.acquire(), {
          x: target.x,
          y: target.y - 156,
          text: '反弹命中!',
          life: 0.92,
          critical: true,
          color: '#b6f5ff'
        }));
        this.shareEffects.push(Object.assign(this._shareEffectPool.acquire(), {
          type: 'ricochetSurge',
          x: target.x,
          y: target.y - 88,
          life: 0.82,
          maxLife: 0.82,
          color: '#b6f5ff'
        }));
        this.addHighlight('反弹命中');
        this.onEvent('ricochet_hit', {
          weaponId: projectile.weaponId,
          element,
          bounces: projectile.bounceCount
        });
      }
      this.message = settlement.critical ? '爆头暴击！' : '漂亮命中！';
      if (targetCraterPressure && settlement.bonusDamage > 0) {
        this.message = `陷坑追击！额外 ${settlement.bonusDamage} 伤害`;
      }
      if (settlement.critical) this.addHighlight(target.health <= 0 ? '爆头终结' : '爆头暴击');
      if (settlement.damage >= 45) this.addHighlight('一炮定胜负');
      this.hitMarker = {
        x: target.x,
        y: target.y - 45,
        life: settlement.critical ? 0.86 : 0.7,
        maxLife: settlement.critical ? 0.86 : 0.7,
        critical: settlement.critical
      };
      if (settlement.critical) {
        this.shareEffects.push(Object.assign(this._shareEffectPool.acquire(), {
          type: 'criticalBurst',
          x: target.x,
          y: target.y - 45,
          life: 0.95,
          maxLife: 0.95,
          color: '#ffe066'
        }));
      }
      this.hitStop = settlement.critical ? 0.16 : 0.075;
      this.shake = settlement.critical ? 15 : Math.max(this.shake, 8);
      this.onEvent(settlement.critical ? 'critical' : 'hit', {
        critical: settlement.critical,
        damage: settlement.damage,
        weaponId: projectile.weaponId,
        element
      });
      if (target.health > 0 && target.health <= 25 && targetHealthBefore > 25) {
        this.triggerLastStandPressure(target, weapon, settlement);
      }
      if (target.health <= 0) {
        // 记录死亡时间戳用于倒地动画
        if (!target.deathTime) target.deathTime = Date.now();
        this.floaters.forEach((item) => this._floaterPool.release(item));
        this.floaters.length = 0;
        this.shareEffects.forEach((item) => this._shareEffectPool.release(item));
        this.shareEffects.length = 0;
        this.hitMarker = null;
        this.missMarker = null;
        this.impactFocus = {
          x: impact.x,
          y: impact.y,
          targetX: target.x,
          targetY: target.y - 52,
          life: 1.1,
          mode: 'finisher'
        };
        this.finisher = {
          text: settlement.critical ? '爆头终结' : '致胜一击',
          subtitle: settlement.critical ? '爆头收割，直接带走' : `${weapon.name} 终结对局`,
          damage: settlement.damage,
          weaponId: projectile.weaponId,
          critical: settlement.critical,
          x: target.x,
          y: target.y - 54,
          life: 1.42,
          maxLife: 1.42,
          color: settlement.critical ? '#ffe066' : weapon.color
        };
        this.addHighlight('终结镜头');
        this.hitStop = Math.max(this.hitStop, settlement.critical ? 0.24 : 0.2);
        this.shake = Math.max(this.shake, settlement.critical ? 18 : 15);
        this.shareEffects.push(Object.assign(this._shareEffectPool.acquire(), {
          type: 'revengeFinish',
          x: target.x,
          y: target.y - 72,
          life: 1.25,
          maxLife: 1.25,
          color: weapon.color
        }));
        this.onEvent('finisher', {
          weaponId: projectile.weaponId,
          element,
          damage: settlement.damage,
          critical: settlement.critical,
          finisher: true
        });
        if (shooter.health <= 30) this.addHighlight('残血反杀');
        if (Math.abs(shooter.x - target.x) < 180) this.addHighlight('贴脸反杀');
      }
      if (weapon.piercesObstacles && directHit) this.addHighlight('超远穿甲');
      if (this.map.id === 'space') {
        this.addHighlight(weapon.piercesObstacles ? '太空超远炮' : '低重力预判');
      }
    }
    if (selfSettlement.hit) {
      shooter.health = Math.max(0, shooter.health - selfSettlement.damage);
      shooter.hitFlash = 0.42;
      shooter.hitVelocity = projectile.owner === 0 ? -145 : 145;
      this.applyBlastKnockback(projectile.owner, impact, weapon, selfSettlement.damage, {
        directHit: false,
        sourceX: target.x
      });
      this.floaters.push(Object.assign(this._floaterPool.acquire(), {
        x: shooter.x,
        y: shooter.y - 72,
        text: `自伤 -${selfSettlement.damage}`,
        life: 1.2,
        critical: false,
        selfDamage: true
      }));
      this.onEvent('hit', {
        selfDamage: true,
        damage: selfSettlement.damage,
        weaponId: projectile.weaponId,
        element
      });
    }
    if (settlement.hit && selfSettlement.hit) this.message = '爆炸波及双方！';
    else if (selfSettlement.hit) this.message = `距离太近，自伤 ${selfSettlement.damage}`;
    else if (!settlement.hit) {
      shooter.stats.hitStreak = 0;
      const nearMiss = !obstacle && settlement.distance <= (weapon.blastRadius || 0) + 54;
      const coach = this.buildShotCoach(projectile, shooter, target, impact, weapon, obstacle, nearMiss);
      if (obstacle) {
        this.shotCoach = obstacleDestroyed ? null : coach;
        this.message = obstacleDestroyed
          ? obstacle.type === 'explosiveBarrel' ? '油桶引爆，掩体被清空！' : '掩体击碎，弹道已打开！'
          : `掩体受损 ${obstacle.hp}/${obstacle.maxHp}`;
      } else {
        if (coach) this.shotCoach = coach;
        this.message = coach ? `${coach.title}：${coach.detail}` : '擦肩而过！';
      }
      if (!obstacle) {
        this.missMarker = {
          x: impact.x,
          y: impact.y,
          life: nearMiss ? 0.72 : 0.52,
          maxLife: nearMiss ? 0.72 : 0.52,
          near: nearMiss,
          color: weapon.color
        };
      }
      this.floaters.push(Object.assign(this._floaterPool.acquire(), {
        x: impact.x,
        y: impact.y - 36,
        text: obstacle
          ? obstacleDestroyed ? obstacle.type === 'explosiveBarrel' ? '油桶引爆!' : '掩体破碎!'
            : `掩体 -${obstacleDamage}`
          : nearMiss ? '擦边压制' : 'MISS',
        life: nearMiss ? 0.9 : 0.7,
        miss: !obstacle,
        critical: Boolean(obstacle && obstacleDestroyed),
        color: obstacle ? weapon.color : nearMiss ? weapon.color : '#dbeafe'
      }));
      if (nearMiss) {
        this.addHighlight('擦边压制');
        this.shake = Math.max(this.shake, 4.5);
      }
      if (!obstacle && projectile.owner === 1 && target.walkTime > 0) this.addHighlight('走位躲炮');
      if (!obstacle) {
        this.onEvent('miss', {
          weaponId: projectile.weaponId,
          element
        });
      }
    }
    const craterCreated = obstacle ? false : this.createCrater(impact, weapon, element);
    const impactMarkCreated = surface === 'ground'
      ? this.createGroundImpactMark(impact, weapon, { element, craterCreated })
      : false;
    if (impactMarkCreated && !craterCreated) {
      const mark = this.impactMarks[this.impactMarks.length - 1];
      this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
        type: 'groundImpactBurst',
        x: impact.x,
        y: ground,
        radius: mark ? mark.radius : 24,
        color: weapon.color,
        life: 0.42,
        maxLife: 0.42
      }));
    }
    if (craterCreated) {
      this.addHighlight('地形破坏');
      for (let index = this.floaters.length - 1; index >= 0; index -= 1) {
        const floater = this.floaters[index];
        if (
          floater.miss &&
          floater.text === 'MISS' &&
          Math.abs(floater.x - impact.x) < 4 &&
          Math.abs(floater.y - (impact.y - 36)) < 4
        ) {
          this._floaterPool.release(this.floaters.splice(index, 1)[0]);
          break;
        }
      }
      if (!directHit) {
        this.floaters.push(Object.assign(this._floaterPool.acquire(), {
          x: impact.x,
          y: impact.y - 58,
          text: '地形破坏',
          life: 1.02,
          critical: true,
          color: weapon.id === 'rocket' ? '#ffd166' : '#e8b774'
        }));
      }
      this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
        type: 'craterImpact',
        x: impact.x,
        y: ground,
        radius: weapon.craterRadius,
        depth: weapon.craterDepth,
        color: weapon.color,
        life: weapon.id === 'rocket' ? 0.62 : 0.52,
        maxLife: weapon.id === 'rocket' ? 0.62 : 0.52
      }));
      this.shake = Math.max(this.shake, Math.min(14, 6 + weapon.craterDepth / 4));
    }
    if (craterCreated && target.health <= 0) this.addHighlight('弹坑反杀');
    const elementFx = getElementEffect(element);
    const explosionDuration = elementFx ? elementFx.explosionDuration : 0.55;
    this.explosions.push(Object.assign(this._explosionPool.acquire(), {
      x: impact.x,
      y: impact.y,
      radius: elementFx ? elementFx.explosionRadius : weapon.blastRadius,
      life: explosionDuration,
      maxLife: explosionDuration,
      color: weapon.color,
      style: weapon.explosionFx,
      element,
      surface,
      weaponId: projectile.weaponId
    }));
    this.spawnImpactParticles(impact, weapon, {
      directHit,
      obstacle: Boolean(obstacle),
      craterCreated,
      element,
      surface
    });
    this.shake = Math.max(
      this.shake,
      elementFx ? elementFx.screenShake : 0,
      Math.min(11, weapon.blastRadius / 11)
    );
    this.onEvent('explosion', {
      weaponId: projectile.weaponId,
      element,
      directHit,
      craterCreated
    });
    this.visibilityRevealSystem.addImpactLight(impact.x, impact.y, {
      radius: (this.map.mechanic && this.map.mechanic.impactLightRadius) || 135,
      duration: 2,
      type: 'impact'
    });
  }

  updateEffects(dt) {
    for (let i = 0; i < this.explosions.length; i++) this.explosions[i].life -= dt;
    compactAlive(this.explosions, (o) => this._explosionPool.release(o));

    for (let i = 0; i < this.shareEffects.length; i++) this.shareEffects[i].life -= dt;
    compactAlive(this.shareEffects, (o) => this._shareEffectPool.release(o));

    for (let i = 0; i < this.floaters.length; i++) {
      this.floaters[i].life -= dt;
      this.floaters[i].y -= dt * 35;
    }
    compactAlive(this.floaters, (o) => this._floaterPool.release(o));

    for (let i = 0; i < this.obstacleParticles.length; i++) {
      const item = this.obstacleParticles[i];
      item.life -= dt;
      item.vy += 220 * dt;
      item.x += item.vx * dt;
      item.y += item.vy * dt;
      item.rotation += item.spin * dt;
    }
    compactAlive(this.obstacleParticles, (o) => this._particlePool.release(o));

    for (let i = 0; i < this.impactParticles.length; i++) {
      const item = this.impactParticles[i];
      item.life -= dt;
      item.x += (item.vx || 0) * dt;
      item.y += (item.vy || 0) * dt;
      item.vy = (item.vy || 0) + (item.gravity || 0) * dt;
      item.rotation = (item.rotation || 0) + (item.spin || 0) * dt;
      item.size += (item.growth || 0) * dt;
    }
    compactAlive(this.impactParticles, (o) => this._particlePool.release(o));

    for (let i = 0; i < this.impactMarks.length; i++) this.impactMarks[i].life -= dt;
    compactAlive(this.impactMarks);

    for (let i = 0; i < this.craters.length; i++) {
      const crater = this.craters[i];
      if (crater.flashLife > 0) crater.flashLife = Math.max(0, crater.flashLife - dt);
    }

    for (let i = 0; i < this.mechanicFx.length; i++) this.mechanicFx[i].life -= dt;
    compactAlive(this.mechanicFx, (o) => this._mechanicFxPool.release(o));

    if (this.hitMarker) {
      this.hitMarker.life -= dt;
      if (this.hitMarker.life <= 0) this.hitMarker = null;
    }
    if (this.missMarker) {
      this.missMarker.life -= dt;
      if (this.missMarker.life <= 0) this.missMarker = null;
    }
    if (this.shotCoach) {
      this.shotCoach.life -= dt;
      if (this.shotCoach.life <= 0) this.shotCoach = null;
    }
    if (this.impactFocus) {
      this.impactFocus.life -= dt;
      if (this.impactFocus.life <= 0) this.impactFocus = null;
    }
    if (this.finisher) {
      this.finisher.life -= dt;
      if (this.finisher.life <= 0) this.finisher = null;
    }
    if (this.lastStand) {
      this.lastStand.life -= dt;
      if (this.lastStand.life <= 0) this.lastStand = null;
    }
    if (this.movementCue) {
      this.movementCue.life -= dt;
      if (this.movementCue.life <= 0) this.movementCue = null;
    }
  }

  createCrater(impact, weapon, element) {
    if (!weapon.craterRadius || !weapon.craterDepth) return false;
    const ground = this.groundY(impact.x);
    if (Math.abs(impact.y - ground) > Math.max(36, weapon.blastRadius * 0.65)) return false;
    const x = Math.round(impact.x);
    const radius = weapon.craterRadius;
    const depth = weapon.craterDepth;
    const flashLife = weapon.id === 'rocket' ? 1.15 : 0.95;
    const crater = {
      x,
      radius,
      depth,
      rim: Math.max(8, Math.round(radius * 0.22)),
      scorch: Math.max(24, Math.round(radius * 0.68)),
      weaponId: weapon.id,
      element: element || weapon.element || null,
      color: weapon.color,
      flashLife,
      maxFlashLife: flashLife
    };
    const mergeIndex = this.craters.findIndex((item) => (
      Math.abs(item.x - x) <= Math.max(item.radius || 0, radius) * 0.46
    ));
    if (mergeIndex >= 0) {
      const previous = this.craters[mergeIndex];
      this.craters[mergeIndex] = Object.assign({}, previous, crater, {
        x: Math.round((previous.x * 0.62 + x * 0.38)),
        radius: Math.max(previous.radius || 0, radius),
        depth: Math.max(previous.depth || 0, depth),
        rim: Math.max(previous.rim || 0, crater.rim),
        scorch: Math.max(previous.scorch || 0, crater.scorch)
      });
    } else {
      this.craters.push(crater);
    }
    if (this.craters.length > 12) this.craters.shift();
    this.players.forEach((player) => {
      player.y = this.groundY(player.x);
      if (Math.abs(player.x - impact.x) < weapon.craterRadius) player.walkTime = 0.42;
    });
    return true;
  }

  createGroundImpactMark(impact, weapon, options) {
    const settings = options || {};
    const baseRadius = weapon.id === 'rocket'
      ? 58
      : weapon.id === 'grenade'
        ? 44
        : weapon.id === 'sniper'
          ? 38
          : weapon.id === 'rifle'
            ? 32
            : 28;
    const radius = Math.max(baseRadius, Math.min(64, (weapon.blastRadius || 0) * 0.48));
    // 普通弹着点贯穿一场战斗，既让玩家看清修正轨迹，也让残局截图更有战损感。
    const maxLife = settings.craterCreated ? 2.2 : 45;
    const mark = {
      x: Math.round(impact.x),
      radius,
      depth: Math.max(7, Math.round(radius * (settings.craterCreated ? 0.22 : 0.2))),
      weaponId: weapon.id,
      element: settings.element || weapon.element || null,
      color: weapon.color,
      craterCreated: Boolean(settings.craterCreated),
      seed: Math.abs(Math.round(impact.x * 13 + radius * 7)) % 997,
      life: maxLife,
      maxLife
    };
    const mergeIndex = this.impactMarks.findIndex((item) => (
      Math.abs(item.x - mark.x) <= Math.max(item.radius || 0, radius) * 0.5
    ));
    if (mergeIndex >= 0) {
      const previous = this.impactMarks[mergeIndex];
      this.impactMarks.splice(mergeIndex, 1);
      mark.radius = Math.min(72, Math.max(previous.radius || 0, radius) * 1.12);
      mark.depth = Math.min(18, Math.max(previous.depth || 0, mark.depth) + 2);
      mark.stack = Math.min(3, (previous.stack || 1) + 1);
    }
    this.impactMarks.push(mark);
    if (this.impactMarks.length > 10) this.impactMarks.shift();
    return true;
  }

  applyBlastKnockback(playerIndex, impact, weapon, damage, options) {
    if (!damage || !weapon || weapon.id === 'flare') return null;
    const player = this.players[playerIndex];
    if (!player) return null;
    const settings = options || {};
    const sourceX = settings.sourceX == null ? impact.x : settings.sourceX;
    let direction = Math.sign(player.x - impact.x) || Math.sign(player.x - sourceX);
    if (!direction) direction = playerIndex === 0 ? -1 : 1;
    const targetPointY = player.y - 42;
    const blastDistance = Math.hypot(impact.x - player.x, impact.y - targetPointY);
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
    let nextX = clamp(player.x + direction * rawDistance, MOVE_MIN_X, MOVE_MAX_X);
    const other = this.players[1 - playerIndex];
    if (other && other.health > 0) {
      if (player.x <= other.x) nextX = Math.min(nextX, other.x - PLAYER_MIN_DISTANCE);
      else nextX = Math.max(nextX, other.x + PLAYER_MIN_DISTANCE);
    }
    nextX = Math.round(nextX);
    const actual = nextX - player.x;
    if (Math.abs(actual) < 1) return null;
    player.x = nextX;
    if (this.isVoidAt(player.x)) {
      this.triggerFall(playerIndex, 'knockback');
      return { distance: Math.abs(actual), direction: Math.sign(actual), x: player.x, fell: true };
    }
    player.y = this.groundY(player.x);
    player.walkTime = Math.max(player.walkTime || 0, 0.48);
    player.recoil = Math.max(player.recoil || 0, 0.46 + Math.min(0.55, Math.abs(actual) / 120));
    player.hitVelocity += Math.sign(actual) * (110 + Math.min(120, Math.abs(actual) * 2));
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: 'knockbackSkid',
      x: player.x - Math.sign(actual) * 18,
      y: player.y + 10,
      direction: Math.sign(actual),
      distance: Math.abs(actual),
      color: weapon.color,
      life: 0.44,
      maxLife: 0.44
    }));
    return {
      distance: Math.abs(actual),
      direction: Math.sign(actual),
      x: player.x
    };
  }

  triggerLastStandPressure(target, weapon, settlement) {
    for (let index = this.floaters.length - 1; index >= 0; index -= 1) {
      const floater = this.floaters[index];
      if (
        String(floater.text || '').startsWith('击退') &&
        Math.abs(floater.x - target.x) < 4
      ) {
        this._floaterPool.release(this.floaters.splice(index, 1)[0]);
      }
    }
    this.lastStand = {
      x: target.x,
      y: target.y - 58,
      health: target.health,
      life: 1.18,
      maxLife: 1.18,
      color: weapon.color
    };
    this.addHighlight('濒死压制');
    this.floaters.push(Object.assign(this._floaterPool.acquire(), {
      x: target.x,
      y: target.y - 132,
      text: `濒死 ${target.health}`,
      life: 0.95,
      critical: true,
      color: '#ff8a35'
    }));
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: 'lastStandPulse',
      x: target.x,
      y: target.y - 52,
      color: weapon.color,
      power: clamp((settlement.damage || 1) / Math.max(weapon.damage || 1, 1), 0.25, 1.25),
      life: 0.72,
      maxLife: 0.72
    }));
    this.hitStop = Math.max(this.hitStop, 0.11);
    this.shake = Math.max(this.shake, 9);
  }

  spawnImpactParticles(impact, weapon, options) {
    const settings = options || {};
    const style = weapon.explosionFx || weapon.projectileStyle || 'pop';
    const elementFx = getElementEffect(settings.element || weapon.element);
    const element = elementFx ? elementFx.id : null;
    const blastRadius = settings.bounce
      ? 28
      : Math.max(elementFx ? elementFx.explosionRadius : (weapon.blastRadius || 34), 34);
    const ground = this.groundY(impact.x);
    const groundLike = settings.surface
      ? settings.surface === 'ground'
      : settings.bounce ||
        settings.craterCreated ||
        Math.abs(impact.y - ground) < Math.max(38, blastRadius * 0.72);
    const colors = elementFx
      ? elementFx.particleColors
      : style === 'thunder'
      ? ['#fff4a3', '#ff7a35', '#ff4d6d', '#7c2536']
      : style === 'freezeBurst'
        ? ['#ffffff', '#dffbff', '#72ddf7', '#2b9fd3']
        : style === 'toxicSplash'
          ? ['#f0ffad', '#baff55', '#58d23f', '#1f7f38']
          : style === 'lightningStrike'
            ? ['#ffffff', '#d9fbff', '#72ddf7', '#315eeb']
            : style === 'gravityBurst'
              ? ['#ffffff', '#ffe066', '#4fd7ff', '#3764ff']
      : style === 'crater'
        ? ['#ffd28a', '#b86b32', '#6b4b2d', '#2e2d2d']
        : style === 'pierce'
          ? ['#eaffff', '#72ddf7', '#315e7a']
          : style === 'illumination'
            ? ['#fff8bd', '#ffd166', '#ff8a35']
            : ['#ffffff', weapon.color, '#ffb15a'];
    const baseCount = elementFx && !settings.bounce
      ? elementFx.particleCount
      : settings.bounce
      ? 6
      : style === 'thunder'
        ? 34
        : style === 'lightningStrike'
          ? 30
          : style === 'gravityBurst'
            ? 28
            : style === 'freezeBurst'
              ? 24
              : style === 'toxicSplash'
                ? 24
        : style === 'crater'
          ? 28
          : style === 'burst'
            ? 22
            : 16;

    this.impactParticles.push(Object.assign(this._particlePool.acquire(), {
      type: 'shockwave',
      x: impact.x,
      y: groundLike ? ground - 5 : impact.y,
      radius: blastRadius * (settings.bounce ? 0.55 : 0.72),
      size: 0,
      growth: blastRadius * (settings.bounce ? 2.2 : 3.4),
      color: weapon.color,
      life: settings.bounce ? 0.34 : 0.48,
      maxLife: settings.bounce ? 0.34 : 0.48,
      ground: groundLike,
      element
    }));

    if (groundLike && !settings.bounce) {
      this.impactParticles.push(Object.assign(this._particlePool.acquire(), {
        type: 'scorch',
        x: impact.x,
        y: ground + 3,
        radius: blastRadius * 0.62,
        size: blastRadius * 0.32,
        growth: blastRadius * 0.38,
        color: elementFx ? elementFx.shadow : '#1f1a17',
        life: elementFx ? elementFx.groundMarkDuration : 0.9,
        maxLife: elementFx ? elementFx.groundMarkDuration : 0.9,
        element
      }));
    }

    if (groundLike && !settings.bounce) {
      const terrainColors = element === 'earth'
        ? ['#f0c37a', '#b9783d', '#6b4b2d', '#3c3028']
        : ['#ffd28a', '#b86b32', '#6b4b2d', '#27221f'];
      const chipCount = settings.craterCreated
        ? weapon.id === 'rocket' ? 18 : 12
        : weapon.id === 'sniper' ? 7 : 5;
      for (let index = 0; index < chipCount; index += 1) {
        const sideBias = index % 2 === 0 ? -0.18 : 0.18;
        const angle = -Math.PI + sideBias + Math.random() * Math.PI;
        const speed = settings.craterCreated
          ? 150 + Math.random() * (weapon.id === 'rocket' ? 260 : 190)
          : 92 + Math.random() * (weapon.id === 'sniper' ? 155 : 110);
        this.impactParticles.push(Object.assign(this._particlePool.acquire(), {
          type: index % 3 === 0 ? 'terrainDust' : 'terrainChip',
          x: impact.x + (Math.random() - 0.5) * 16,
          y: ground - 4 + (Math.random() - 0.5) * 8,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 70,
          gravity: 620,
          size: settings.craterCreated
            ? 4 + Math.random() * (weapon.id === 'rocket' ? 9 : 7)
            : 2.4 + Math.random() * (weapon.id === 'sniper' ? 5 : 3.6),
          growth: index % 3 === 0 ? 16 + Math.random() * 18 : 0,
          rotation: Math.random() * Math.PI,
          spin: (Math.random() - 0.5) * 13,
          color: terrainColors[index % terrainColors.length],
          life: 0.58 + Math.random() * 0.44,
          maxLife: 0.94,
          groundImpact: true
        }));
      }
    }

    for (let index = 0; index < baseCount; index += 1) {
      const angle = groundLike ? -Math.PI + Math.random() * Math.PI : Math.random() * Math.PI * 2;
      const speed = (settings.bounce ? 45 : 85) + Math.random() * (style === 'thunder' || style === 'lightningStrike' ? 260 : 170);
      const type = elementFx
        ? 'element'
        : style === 'toxicSplash'
        ? (index % 2 === 0 ? 'dust' : 'spark')
        : style === 'freezeBurst'
          ? (index % 3 === 0 ? 'spark' : 'shard')
          : style === 'gravityBurst'
            ? (index % 3 === 0 ? 'spark' : 'dust')
            : index % 4 === 0 ? 'spark' : index % 3 === 0 ? 'shard' : 'dust';
      this.impactParticles.push(Object.assign(this._particlePool.acquire(), {
        type,
        x: impact.x + (Math.random() - 0.5) * 10,
        y: impact.y + (Math.random() - 0.5) * 8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (groundLike ? 45 : 0),
        gravity: (element === 'fire' || element === 'metal' || type === 'spark' || style === 'lightningStrike') ? 330 : 460,
        size: elementFx
          ? 3 + Math.random() * (element === 'earth' ? 7 : 5)
          : type === 'spark'
          ? 2.2 + Math.random() * 3
          : 4 + Math.random() * (style === 'crater' || style === 'toxicSplash' ? 9 : 6),
        growth: !elementFx && type === 'dust' ? 18 + Math.random() * (style === 'toxicSplash' ? 28 : 20) : 0,
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 11,
        color: colors[index % colors.length],
        life: !elementFx && type === 'dust' ? 0.58 + Math.random() * 0.42 : 0.32 + Math.random() * 0.34,
        maxLife: !elementFx && type === 'dust' ? 0.9 : 0.56,
        element,
        shape: elementFx ? elementFx.particleShape : null
      }));
    }

    while (this.impactParticles.length > 220) {
      this._particlePool.release(this.impactParticles.shift());
    }
  }

  triggerChainExplosion(source, owner) {
    const mechanic = this.map.mechanic || {};
    const radius = mechanic.chainRadius || 150;
    const damage = mechanic.chainDamage || 24;
    const center = { x: source.x + source.w / 2, y: source.y + source.h / 2 };
    this.obstacles.forEach((item) => {
      if (item === source || item.type !== 'explosiveBarrel' || item.hp <= 0) return;
      const distance = Math.hypot(
        item.x + item.w / 2 - center.x,
        item.y + item.h / 2 - center.y
      );
      if (distance <= radius) {
        item.hp = 0;
        item.destroyed = true;
        item.hitFlash = 0.3;
        this.spawnObstacleDebris(item, center, item.maxHp);
      }
    });
    this.players.forEach((player) => {
      const distance = Math.hypot(player.x - center.x, player.y - 42 - center.y);
      if (distance > radius) return;
      const dealt = Math.max(6, Math.round(damage * (1 - distance / radius)));
      player.health = Math.max(0, player.health - dealt);
      player.hitFlash = 0.4;
      this.floaters.push({
        x: player.x,
        y: player.y - 72,
        text: `连爆 -${dealt}`,
        life: 1.2,
        critical: false,
        selfDamage: player === this.players[owner]
      });
    });
    this.explosions.push({
      x: center.x,
      y: center.y,
      radius,
      life: 0.7,
      color: '#ff7a35',
      style: 'chain'
    });
    this.spawnImpactParticles(center, {
      blastRadius: radius,
      explosionFx: 'thunder',
      projectileStyle: 'rocketShell',
      color: '#ff7a35'
    }, { obstacle: true });
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), { type: 'chain', x: center.x, y: center.y, life: 0.8 }));
    this.shake = 13;
    this.message = '油桶连环爆炸！';
    this.addHighlight('油桶连爆');
  }

  addHighlight(label) {
    if (!label || this.highlights.includes(label)) return;
    this.highlights.push(label);
    this.highlights.sort((a, b) => highlightScore(b) - highlightScore(a));
    if (this.highlights.length > 5) this.highlights.length = 5;
  }

  spawnObstacleDebris(obstacle, impact, damage) {
    const colors = obstacle.type === 'ice'
      ? ['#e8fbff', '#8ddce8', '#58b8cf']
      : obstacle.type === 'metalCrate'
        ? ['#b7d0dc', '#547487', '#f4c95d']
        : ['#d99a55', '#8f572e', '#f3c47d'];
    const count = obstacle.destroyed ? 12 : Math.min(7, 3 + Math.ceil(damage / 10));
    for (let index = 0; index < count; index += 1) {
      const angle = -Math.PI + Math.random() * Math.PI;
      const speed = 45 + Math.random() * (obstacle.destroyed ? 150 : 90);
      this.obstacleParticles.push(Object.assign(this._particlePool.acquire(), {
        x: impact.x,
        y: impact.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 30,
        size: 3 + Math.random() * (obstacle.destroyed ? 7 : 4),
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 9,
        color: colors[index % colors.length],
        life: 0.45 + Math.random() * 0.45
      }));
    }
  }

  advanceTurn() {
    if (this.online && this.networkState) {
      const state = this.networkState;
      if (this.networkStatsSnapshot && state.lastShot && state.lastShot.shooter === this.localIndex) {
        const stats = this.players[0].stats;
        stats.damage = this.networkStatsSnapshot.damage + state.lastShot.damage;
        stats.hits = this.networkStatsSnapshot.hits + (state.lastShot.hit ? 1 : 0);
        stats.bestHit = Math.max(this.networkStatsSnapshot.bestHit, state.lastShot.damage);
        stats.hitStreak = state.lastShot.hit ? (this.networkStatsSnapshot.hitStreak || 0) + 1 : 0;
        stats.bestHitStreak = Math.max(
          this.networkStatsSnapshot.bestHitStreak || 0,
          stats.hitStreak
        );
      }
      this.players[0].health = state.health[this.localIndex];
      this.players[1].health = state.health[1 - this.localIndex];
      this.applyNetworkPositions(state);
      if (state.obstacles) this.applyObstacleState(state.obstacles);
      if (state.craters) this.applyCraterState(state.craters);
      this.wind = state.wind;
      this.round = state.round;
      this.turn = state.turn === this.localIndex ? 0 : 1;
      this.networkState = null;
      this.networkStatsSnapshot = null;
      this.projectiles = [];
      if (state.status === 'finished' || state.status === 'intermission') {
        this.finish(state.winner === this.localIndex);
        return;
      }
      this.turnTime = this.turnDuration;
      this.phase = 'aim';
      const fallback = this.ensureUsableWeaponSelection();
      this.message = this.turn === 0
        ? fallback ? `弹药已耗尽，已切换${fallback.weaponName}` : '服务端已结算，轮到你了'
        : '等待好友发射';
      return;
    }
    if (this.players.some((player) => player.health <= 0)) {
      this.finish();
      return;
    }
    this.turn = 1 - this.turn;
     if (this.turn === 0) this.round += 1;
    this.turnTime = this.turnDuration;
    this.turnTimerStarted = !(this.onboardingStage === 1 && this.turn === 0);
    this.phase = 'aim';
    this.projectiles = [];
    this.botShotPlan = null;
    this.botTelegraph = null;
    this.dodgeState = null;
    this.wind = this.onboardingStage === 1
      ? 0
      : clamp(this.wind + (Math.random() * 1.4 - 0.7), -this.windMaxBase, this.windMaxBase);
    const fallback = this.ensureUsableWeaponSelection();
    this.message = this.turn === 0
      ? fallback ? `弹药已耗尽，已切换${fallback.weaponName}` : this.getOnboardingMessage()
      : '对手正在计算弹道';
    if (this.turn === 1 && !this.online && this.onboardingStage !== 1) this.prepareBotShot();
  }

  finish(authoritativeWon) {
    this.phase = 'finished';
    const player = this.players[0];
    const opponent = this.players[1];
    const won = typeof authoritativeWon === 'boolean' ? authoritativeWon : player.health > opponent.health;
    this.onEvent(won ? 'victory' : 'defeat', { finished: true });
    this.onFinish({
      won,
      playerHealth: player.health,
      opponentHealth: opponent.health,
      damage: player.stats.damage,
      shots: player.stats.shots,
      hits: player.stats.hits,
      bestHit: player.stats.bestHit,
      hitStreak: player.stats.bestHitStreak || 0,
      weaponUsage: cloneWeaponUsage(player.stats),
      primaryWeaponId: primaryWeaponIdForStats(player.stats),
      rounds: this.round,
      mapName: this.map.name,
      highlight: this.highlights[0] || (player.stats.bestHit >= 45 ? '一炮定胜负' : '精准炮击'),
      highlights: this.highlights.slice(),
      mode: this.mode,
      onboardingStage: this.onboardingStage,
      pveProgressionEnabled: this.pveProgressionEnabled,
      battleMode: this.battleMode,
      campaignStageId: this.campaignStage ? this.campaignStage.id : null,
      campaignTargetRounds: this.campaignStage ? this.campaignStage.targetRounds : null
    });
  }

  reviveCampaign() {
    if (this.mode !== 'campaign' || this.revived || this.players[0].health > 0) return false;
    this.revived = true;
    this.players[0].health = 50;
    this.players[0].displayHealth = 50;
    this.players[0].hitFlash = 0;
    this.players[0].hitOffset = 0;
    this.players[0].hitVelocity = 0;
    this.turn = 0;
    this.turnTime = this.turnDuration;
    this.phase = 'aim';
    this.phaseTimer = 0;
    this.projectiles = [];
    this.message = '复活成功：保留战场状态，从你的回合继续';
    return true;
  }

  prepareBotShot() {
    if (this.online || this.phase !== 'aim' || this.turn !== 1 || this.onboardingStage === 1) return null;
    const selected = this.chooseBotShot();
    const weapon = this.getProjectileWeapon(selected.weaponId);
    const dodgeDistance = this.difficulty === 'hard' ? 42 : this.difficulty === 'easy' ? 58 : 50;
    this.botShotPlan = selected;
    this.botWeaponId = selected.weaponId;
    this.players[1].aimAngle = selected.angle;
    this.botTelegraph = {
      weaponId: selected.weaponId,
      angle: selected.angle,
      power: selected.power,
      targetX: this.players[0].x,
      targetY: this.players[0].y - 52,
      life: 1.1,
      maxLife: 1.1
    };
    this.dodgeState = {
      remaining: dodgeDistance,
      max: dodgeDistance,
      perfectThreshold: Math.max(18, Math.ceil(dodgeDistance * 0.4)),
      used: false
    };
    this.message = `危险预警：${weapon.name}锁定，立即侧移！`;
    this.onEvent('bot_telegraph', {
      weaponId: selected.weaponId,
      difficulty: this.difficulty,
      dodgeDistance
    });
    return selected;
  }

  botAct(force) {
    if (this.phase !== 'aim' || this.turn !== 1) return;
    const diffMods = DIFFICULTY_MODIFIERS[this.difficulty] || DIFFICULTY_MODIFIERS.normal;
    const accuracy = this.onboardingStage ? Math.max(18, diffMods.botAccuracy) : diffMods.botAccuracy;
    const selected = this.botShotPlan || this.chooseBotShot();
    const jitter = force ? accuracy * 0.4 : (Math.random() * 2 - 1) * accuracy;
    this.botWeaponId = selected.weaponId;
    this.players[1].aimAngle = selected.angle;
    this.botShotPlan = null;
    this.botTelegraph = null;
    this.stopMoving();
    const dodgeAttempt = this.dodgeState && this.dodgeState.used
      ? {
        distance: Math.round(this.dodgeState.max - this.dodgeState.remaining),
        threshold: this.dodgeState.perfectThreshold
      }
      : null;
    const fired = this.fire(
      clamp(selected.angle + jitter * 0.35, SHOT_ANGLE_MIN, SHOT_ANGLE_MAX),
      clamp(selected.power + jitter, 20, 100),
      selected.weaponId
    );
    if (dodgeAttempt) {
      this.onEvent('bot_dodge_commit', {
        weaponId: selected.weaponId,
        distance: dodgeAttempt.distance,
        threshold: dodgeAttempt.threshold,
        committed: dodgeAttempt.distance >= dodgeAttempt.threshold ? 1 : 0
      });
    }
    this.dodgeState = null;
    return fired;
  }

  applyNetworkShot(state) {
    const shot = state.lastShot;
    if (!shot || shot.seq <= this.networkSeq || this.phase === 'flight') return false;
    this.networkSeq = shot.seq;
    this.networkState = state;
    this.networkStatsSnapshot = Object.assign({}, this.players[0].stats);
    this.turn = shot.shooter === this.localIndex ? 0 : 1;
    this.applyNetworkPositions(state);
    this.phase = 'aim';
    this.applyingNetworkShot = true;
    const fired = this.fire(shot.angle, shot.power, shot.weaponId, shot.visualElement);
    this.applyingNetworkShot = false;
    return fired;
  }

  applyNetworkState(state) {
    if (!this.online) return;
    this.applyMechanicState(state.mechanicState);
    this.applyFogEvent(state.fogEvent);
    if (state.lastShot && state.lastShot.seq > this.networkSeq) {
      this.applyNetworkShot(state);
      return;
    }
    if (this.phase === 'flight') {
      this.networkState = state;
      this.applyNetworkPositions(state);
      if (state.craters) this.applyCraterState(state.craters);
      return;
    }
    this.players[0].health = state.health[this.localIndex];
    this.players[1].health = state.health[1 - this.localIndex];
    this.applyNetworkPositions(state);
    if (state.obstacles) this.applyObstacleState(state.obstacles);
    if (state.craters) this.applyCraterState(state.craters);
    this.wind = state.wind;
    this.round = state.round;
    this.turn = state.turn === this.localIndex ? 0 : 1;
    if (
      (state.status === 'finished' || state.status === 'intermission') &&
      this.phase !== 'finished'
    ) {
      this.finish(state.winner === this.localIndex);
    }
  }

  applyFogEvent(fogEvent) {
    if (!this.fogOfWarManager.enabled || !fogEvent || fogEvent.sequence <= this.fogEventSequence) return;
    this.fogEventSequence = fogEvent.sequence;
    if (fogEvent.type !== 'move') return;
    const remoteIndex = fogEvent.playerIndex === this.localIndex ? 0 : 1;
    if (remoteIndex !== 1) return;
    this.movementCue = {
      direction: fogEvent.direction,
      life: 0.8
    };
  }

  chooseBotShot() {
    const shooter = this.players[1];
    const target = this.players[0];
    const weaponPool = this.onboardingStage === 1
      ? ['pistol']
      : this.onboardingStage === 2
        ? ['pistol', 'rifle']
        : ['pistol', 'rifle', 'grenade', 'sniper'].filter((id) => this.weaponManager.canUse(shooter, id));
    if (shooter.ammo.rocket > 0 && target.health < 55 && Math.random() > 0.5) weaponPool.push('rocket');
    const weaponId = weaponPool[randomInt(0, weaponPool.length - 1)];
    const weapon = this.weaponManager.get(weaponId);
    let best = { score: Infinity, angle: 45, power: 65, weaponId };

    for (let angle = 18; angle <= 72; angle += 3) {
      for (let power = 35; power <= 100; power += 4) {
        const rad = angle * Math.PI / 180;
        const muzzle = this.getMuzzlePosition(shooter, angle, weapon);
        let x = muzzle.x;
        let y = muzzle.y;
        let vx = -Math.cos(rad) * power * BALLISTIC_SPEED_SCALE * weapon.speed;
        let vy = -Math.sin(rad) * power * BALLISTIC_SPEED_SCALE * weapon.speed;
        for (let step = 0; step < 360; step += 1) {
          const dt = 1 / 120;
          vx += this.wind * 7.8 * (weapon.windFactor == null ? 1 : weapon.windFactor) * dt;
          vy += 172 * weapon.gravity * (this.map.gravityScale || 1) * dt;
          x += vx * dt;
          y += vy * dt;
          if ((!this.isVoidAt(x) && y >= this.groundY(x)) || x < 0 || x > this.worldWidth || y > HEIGHT + 80) break;
        }
        const score = Math.hypot(x - target.x, y - (target.y - 25));
        if (score < best.score) best = { score, angle, power, weaponId };
      }
    }
    return best;
  }

  applyNetworkPositions(state) {
    if (!state.positions) return;
    const positions = [
      state.positions[this.localIndex],
      state.positions[1 - this.localIndex]
    ];
    positions.forEach((x, index) => {
      const player = this.players[index];
      if (player.x !== x) player.walkTime = 0.32;
      player.x = x;
      player.y = this.groundY(x);
      player.moveRemaining = Infinity;
    });
    this.updatePlayerFacings();
  }

  applyObstacleState(obstacles) {
    const current = new Map(this.obstacles.map((item) => [item.id, item]));
    this.obstacles = obstacles.map((item, index) => {
      const id = item.id || `${item.type}-${index}`;
      const previous = current.get(id) || {};
      const maxHp = item.maxHp || previous.maxHp || item.hp;
      return Object.assign({}, previous, item, {
        id,
        maxHp,
        destroyed: item.hp <= 0,
        crackLevel: Math.min(3, Math.ceil((1 - item.hp / maxHp) * 3))
      });
    });
  }

  applyCraterState(craters) {
    this.craters = craters.map((item) => Object.assign({}, item));
    this.players.forEach((player) => {
      player.y = this.groundY(player.x);
    });
  }

  applyMechanicState(mechanicState) {
    if (!mechanicState || mechanicState.sequence <= this.mechanicSequence) return;
    this.mechanicSequence = mechanicState.sequence;
    if (mechanicState.lastEffect === 'chainExplosion') {
      this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
        type: 'chain',
        x: mechanicState.x,
        y: mechanicState.y,
        life: 0.8
      }));
      this.addHighlight('油桶连爆');
      return;
    }
    const localPlayer = mechanicState.playerIndex === this.localIndex ? this.players[0] : this.players[1];
    this.mechanicFx.push(Object.assign(this._mechanicFxPool.acquire(), {
      type: mechanicState.lastEffect === 'spring'
        ? 'spring'
        : mechanicState.lastEffect === 'vineSwing'
          ? 'vineSwing'
          : 'ice',
      x: mechanicState.x,
      y: localPlayer ? localPlayer.y : 550,
      life: 0.7
    }));
  }
}

module.exports = { BattleManager, Battle: BattleManager };

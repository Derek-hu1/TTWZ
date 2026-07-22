const { Platform } = require('./services/platform');
const { StorageService } = require('./services/storage');
const { GameService } = require('./services/game-service');
const { AnalyticsService } = require('./services/analytics');
const { OnlineRoomService } = require('./services/online-room');
const { BattleManager } = require('./managers/battle-manager');
const { WeaponManager } = require('./managers/weapon-manager');
const { RewardManager } = require('./managers/reward-manager');
const { RoomManager } = require('./managers/room-manager');
const { CampaignManager } = require('./managers/campaign-manager');
const { HomeScene } = require('./scenes/home-scene');
const { BattleScene } = require('./scenes/battle-scene');
const { WIDTH, HEIGHT, COLORS, WEAPONS, WEAPON_ORDER, MAPS, FLARE_WEAPON } = require('./constants');
const { clamp, roundedRect, drawText } = require('./utils');
const { drawCharacter, CHARACTERS, drawCharacterPreview } = require('./renderers/character-renderer');
const {
  drawElementTrail,
  drawElementProjectile,
  drawElementExplosion,
  drawElementParticle,
  drawElementGroundMark
} = require('./renderers/element-vfx-renderer');
const { ELEMENT_EFFECTS, ELEMENT_ORDER, getElementEffect } = require('./config/element-effects');
const {
  ELEMENT_CHARACTERS,
  BASE_CHARACTER_ORDER,
  getElementCharacter,
  getCharacterForSkin,
  getCharacterForWeapon
} = require('./config/element-characters');
const { CATALOG_ITEMS } = require('./config/catalog');

const RESULT_ACTION_LAYOUT = Object.freeze({
  rematch: Object.freeze({ x: 135, y: 520, w: 300, h: 72 }),
  share: Object.freeze({ x: 490, y: 520, w: 300, h: 72 }),
  ad: Object.freeze({ x: 845, y: 520, w: 300, h: 72 }),
  home: Object.freeze({ x: 500, y: 630, w: 280, h: 52 })
});

function getBattleWeaponLevels(mode, onlineState, profile) {
  const pveProgressionEnabled = !onlineState &&
    ['tutorial', 'campaign', 'practice', 'match'].includes(mode);
  return pveProgressionEnabled ? (profile.weaponLevels || {}) : {};
}

function getBattleCharacterForPlayer(player, profile) {
  const equippedSkin = player && player.id === 'player'
    ? ((profile && profile.equippedSkin) || 'default')
    : 'default';
  return getCharacterForSkin(equippedSkin);
}

function getSkinTryFireSpec(skinId) {
  const character = getCharacterForSkin(skinId);
  const weapon = WEAPONS[character.weaponId] || WEAPONS.pistol;
  return {
    skinId,
    character,
    weapon,
    weaponId: weapon.id,
    element: character.element || weapon.element
  };
}

class FireArenaGame {
  constructor() {
    this.platform = new Platform();
    this.storage = new StorageService(this.platform);
    this.service = new GameService(this.platform);
    this.analytics = new AnalyticsService(this.platform);
    this.onlineRooms = new OnlineRoomService(this.platform);
    this.weaponManager = new WeaponManager();
    this.rewardManager = new RewardManager(this.storage);
    this.campaignManager = new CampaignManager(this.storage);
    this.roomManager = new RoomManager({
      onlineRooms: this.onlineRooms,
      localService: this.service,
      nickname: this.storage.profile.nickname
    });
    this.homeScene = new HomeScene(this);
    this.battleScene = new BattleScene(this);
    this.ctx = this.platform.ctx;
    this.maps = MAPS;
    this.screen = 'loading';
    this.buttons = [];
    this.loading = 0;
    this.lastTime = this.platform.now();
    const savedMapId = this.platform.getStorage('fireArenaSelectedMap', 'rooftop');
    this.selectedMap = Math.max(0, MAPS.findIndex((map) => map.id === savedMapId));
    this.mapSelectPurpose = 'quick';
    this.friendBattleMode = 'standard';
    this.friendMatchFormat = 'single';
    this.selectedCampaignStage = 1;
    const launchQuery = this.platform.getLaunchQuery();
    this.previewMap = MAPS.some((map) => map.id === launchQuery.previewMap)
      ? launchQuery.previewMap
      : null;
    if (this.previewMap) this.selectedMap = MAPS.findIndex((map) => map.id === this.previewMap);
    this.difficulty = 'normal';
    this.room = null;
    this.shareContext = null;
    this.battle = null;
    this.result = null;
    this.toast = '';
    this.toastTime = 0;
    this.matchingTime = 0;
    this.rewardDoubled = false;
    this.seriesWaiting = false;
    this.heldMoveButton = null;
    this.onlinePollTimer = 0;
    this.onlinePolling = false;
    this.shopPreview = null;
    this.assets = {};
    this.weaponSpriteCache = {};
    this.bgCache = null;
    this.bgCacheMapId = null;
    this.bgCacheHasAsset = false;
    this.launchRoomJoining = null;
    this.loadVisualAssets();
    this.initWeaponCache();
    this.bindInput();
    this.handleLaunchQuery();
    this.platform.onShow((query) => this.handleLaunchQuery(query));
    this.analytics.track('game_enter', { source: this.platform.getLaunchQuery().source || 'direct' });
  }

  loadVisualAssets() {
    this.assets.elementCharacters = {};
    Object.values(ELEMENT_CHARACTERS).forEach((character) => {
      this.assets.elementCharacters[character.id] = this.platform.loadImage(character.asset);
    });
    this.assets.characterSpark = this.assets.elementCharacters.fire;
    this.assets.characterFrost = this.assets.elementCharacters.water;
    this.assets.vsLogo = this.platform.loadImage('assets/ui/vs-logo.png');
    this.assets.skinPreviews = {
      neonSpark: this.assets.elementCharacters.fire,
      frostRival: this.assets.elementCharacters.ice
    };
    this.assets.projectileSprites = {};
    this.assets.impactSprites = {};
    Object.values(ELEMENT_EFFECTS).forEach((effect) => {
      this.assets.projectileSprites[effect.id] = this.platform.loadImage(effect.projectileAsset);
      this.assets.impactSprites[effect.id] = this.platform.loadImage(effect.impactAsset);
    });
    this.assets.weaponShowcases = {};
    WEAPON_ORDER.forEach((weaponId) => {
      this.assets.weaponShowcases[weaponId] = this.platform.loadImage(
        `assets/weapons/weapon-${weaponId}-showcase.png`
      );
    });
    this.assets.mapBackgrounds = {};
    MAPS.forEach((map) => {
      if (map.backgroundAsset) {
        this.assets.mapBackgrounds[map.id] = this.platform.loadImage(map.backgroundAsset);
      }
    });
  }

  drawLobbyCharacter(assetKey, x, y, width, height, options) {
    const settings = options || {};
    const image = this.assets && this.assets[assetKey];
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = settings.shadow || 'rgba(48,216,255,0.35)';
    ctx.shadowBlur = settings.shadowBlur || 18;
    if (image && image.loaded && !image.failed) {
      this.drawContainedImage(ctx, image, x, y, width, height, Boolean(settings.flip));
    } else {
      const characterId = assetKey === 'characterFrost' ? 'frost' : 'spark';
      drawCharacter(
        ctx,
        characterId,
        x + width / 2,
        y + height,
        width * 0.72,
        height * 0.92,
        { flip: Boolean(settings.flip), expression: 'normal' }
      );
    }
    ctx.restore();
  }

  drawContainedImage(ctx, image, x, y, width, height, flip) {
    if (!image) return false;
    const sourceWidth = image.naturalWidth || image.width || width;
    const sourceHeight = image.naturalHeight || image.height || height;
    const scale = Math.min(width / sourceWidth, height / sourceHeight);
    const drawWidth = sourceWidth * scale;
    const drawHeight = sourceHeight * scale;
    const drawX = x + (width - drawWidth) / 2;
    const drawY = y + height - drawHeight;
    ctx.save();
    if (flip) {
      ctx.translate(drawX + drawWidth, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(image, 0, drawY, drawWidth, drawHeight);
    } else {
      ctx.drawImage(image, drawX, drawY, drawWidth, drawHeight);
    }
    ctx.restore();
    return true;
  }

  initWeaponCache() {
    WEAPON_ORDER.forEach((weaponId) => {
      const sprite = this.platform.isWechat
        ? wx.createCanvas()
        : document.createElement('canvas');
      sprite.width = 120;
      sprite.height = 60;
      const ctx = sprite.getContext('2d');
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 120, 60);
      ctx.save();
      ctx.translate(60, 30);
      this.drawWeaponCore(ctx, weaponId, 0, 0, 0.75);
      ctx.restore();
      this.weaponSpriteCache[weaponId] = sprite;
    });
  }

  bindInput() {
    this.platform.on('start', (point) => {
      if (this.screen === 'battle' && this.battleScene.start(point)) return;
      this.pressButton(point);
    });
    this.platform.on('move', (point) => {
      if (this.screen === 'battle') this.battleScene.move(point);
    });
    this.platform.on('end', (point) => {
      if (this.battle) this.battle.stopMoving();
      this.heldMoveButton = null;
      if (this.screen === 'battle') this.battleScene.end(point);
    });
  }

  decodeShareValue(value, fallback) {
    let text = String(value || '');
    try {
      text = decodeURIComponent(text);
    } catch (error) {
      // Keep the original text if the platform already decoded it.
    }
    text = text.replace(/[^\u4e00-\u9fa5A-Za-z0-9+%\s_-]/g, '').trim();
    return text ? text.slice(0, 18) : fallback;
  }

  buildShareContext(query) {
    if (!query || query.source !== 'result_revenge') return null;
    return {
      source: query.source,
      roomId: String(query.roomId || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 18),
      moment: this.decodeShareValue(query.moment, '好友战绩'),
      goal: this.decodeShareValue(query.goal, '复仇挑战')
    };
  }

  trackShareJoin(roomId) {
    if (!this.shareContext) return;
    this.analytics.track('share_room_join', {
      roomId,
      source: this.shareContext.source,
      moment: this.shareContext.moment,
      goal: this.shareContext.goal
    });
  }

  async handleLaunchQuery(launchQuery) {
    const query = launchQuery || this.platform.getLaunchQuery();
    if (query.roomId) {
      const roomId = String(query.roomId).replace(/[^A-Za-z0-9]/g, '').slice(0, 18);
      if (!roomId || this.launchRoomJoining === roomId || (this.room && this.room.id === roomId)) return;
      this.launchRoomJoining = roomId;
      this.shareContext = this.buildShareContext(query);
      try {
        const result = await this.roomManager.join(roomId);
        if (result.online) {
          this.room = this.wrapOnlineRoom(result.room);
          this.trackShareJoin(this.room.id);
          if (this.room.battleMode === 'fog' || (this.room.state && this.room.state.battleMode === 'fog')) {
            this.analytics.track('fog_invite_join', { roomId: this.room.id, source: query.source || 'direct' });
          }
          this.setScreen('room');
          return;
        }
        this.room = result.room;
        this.trackShareJoin(this.room.id);
        if (this.room.battleMode === 'fog' || (this.room.state && this.room.state.battleMode === 'fog')) {
          this.analytics.track('fog_invite_join', { roomId: this.room.id, source: query.source || 'direct' });
        }
        this.setScreen('room');
      } catch (error) {
        this.showToast(error.message || '好友房间加入失败');
      } finally {
        if (this.launchRoomJoining === roomId) this.launchRoomJoining = null;
      }
    }
  }

  showToast(message) {
    this.toast = message;
    this.toastTime = 2.2;
  }

  handleRetentionFooterAction() {
    const summary = this.storage.getRetentionSummary();
    if (summary.newbiePlan.canClaim) {
      const claimed = this.storage.claimNewbiePlanReward();
      if (claimed) {
        this.analytics.track('retention_reward_claim', {
          type: 'newbie',
          day: claimed.day,
          reward: claimed.reward
        });
        this.showToast(`领取新兵奖励 ${claimed.reward} 金币`);
      }
      return;
    }
    if (summary.dailyTasks.claimableCount > 0) {
      this.analytics.track('retention_reward_open', { type: 'daily_claimable' });
      this.setScreen('tasks');
      return;
    }
    const action = summary.newbiePlan.type;
    this.analytics.track('retention_action_click', {
      type: action,
      day: summary.newbiePlan.day
    });
    if (action === 'invite') {
      this.openMapSelect('invite');
      return;
    }
    if (action === 'ad') {
      this.showToast(this.platform.canShowRewardedAd()
        ? '完成一局后可在结算页观看奖励视频'
        : '继续对战即可领取成长奖励');
      return;
    }
    this.beginQuickMatch();
  }

  claimAvailableGrowthReward() {
    const reward = this.storage.getAvailableGrowthRewards()[0];
    if (!reward) {
      this.showToast('继续对战升级，可解锁下一份成长补给');
      return;
    }
    const claimed = this.storage.claimGrowthReward(reward.id);
    if (!claimed) return;
    this.analytics.track('retention_reward_claim', {
      type: 'growth',
      rewardId: claimed.id,
      reward: claimed.coins
    });
    this.showToast(`领取${claimed.title}：${claimed.coins}金币`);
  }

  claimResultMilestones(reward) {
    if (!reward) return [];
    const claims = [];
    if (reward.newbiePlan && reward.newbiePlan.canClaim) {
      const claimed = this.storage.claimNewbiePlanReward();
      if (claimed) {
        reward.coins += claimed.reward;
        claims.push({ type: 'newbie', title: `新兵第${claimed.day}天`, coins: claimed.reward });
        this.analytics.track('retention_reward_claim', {
          type: 'newbie',
          day: claimed.day,
          reward: claimed.reward,
          surface: 'result'
        });
      }
    }
    const growth = this.storage.getAvailableGrowthRewards()[0];
    if (growth) {
      const claimed = this.storage.claimGrowthReward(growth.id);
      if (claimed) {
        reward.coins += claimed.coins;
        claims.push({ type: 'growth', title: claimed.title, coins: claimed.coins });
        this.analytics.track('retention_reward_claim', {
          type: 'growth',
          rewardId: claimed.id,
          reward: claimed.coins,
          surface: 'result'
        });
      }
    }
    if (claims.length) {
      reward.resultBonusClaims = claims;
      this.platform.playSound('reward', this.storage.profile.sound, {
        vibration: this.storage.profile.vibration
      });
    }
    return claims;
  }

  canOfferDoubleReward() {
    if (!this.result || this.rewardDoubled) return false;
    if (this.result.onboardingStage === 1 || this.result.mode === 'tutorial') return false;
    if (this.result.series && !this.result.series.complete) return false;
    return this.platform.canShowRewardedAd() && this.storage.getRewardedAdStatus().available;
  }

  audioThemeForScreen() {
    if (this.screen === 'battle') {
      const battle = this.battle;
      const clutch = battle && (
        battle.finisher ||
        battle.lastStand ||
        (battle.players || []).some((player) => player.health > 0 && player.health <= 25)
      );
      return clutch ? 'battle_clutch' : 'battle';
    }
    if (this.screen === 'matching') return 'battle';
    if (this.screen === 'result') return this.result && this.result.won ? 'result_win' : 'result_loss';
    if (this.screen === 'loading') return 'off';
    return 'lobby';
  }

  updateAudioTheme() {
    if (!this.platform.playMusic) return;
    this.platform.playMusic(this.audioThemeForScreen(), this.storage.profile.music);
  }

  toggleSetting(key) {
    if (!['sound', 'music', 'vibration'].includes(key)) return;
    this.storage.profile[key] = !this.storage.profile[key];
    this.storage.save();
    if (key === 'sound' && this.storage.profile.sound) {
      this.platform.playSound('ui_confirm', true, { vibration: this.storage.profile.vibration });
    }
    if (key === 'music') {
      if (this.storage.profile.music && this.platform.getAudioContext) this.platform.getAudioContext();
      this.updateAudioTheme();
      if (!this.storage.profile.music && this.platform.stopMusic) this.platform.stopMusic();
    }
    this.analytics.track('settings_toggle', {
      key,
      enabled: this.storage.profile[key] ? 1 : 0
    });
  }

  addButton(id, label, x, y, w, h, action, options) {
    this.buttons.push({ id, label, x, y, w, h, action, options: options || {} });
  }

  pressButton(point) {
    for (let i = this.buttons.length - 1; i >= 0; i -= 1) {
      const button = this.buttons[i];
      if (
        point.x >= button.x &&
        point.x <= button.x + button.w &&
        point.y >= button.y &&
        point.y <= button.y + button.h &&
        !button.options.disabled
      ) {
        if (button.options.holdMove && this.battle) {
          this.heldMoveButton = button.id;
          this.battle.setMoveDirection(button.options.holdMove);
        } else {
          this.platform.playSound(button.options.sound || (button.options.primary ? 'ui_confirm' : 'ui'), this.storage.profile.sound, {
            vibration: this.storage.profile.vibration
          });
          if (!this.storage.profile.sound && this.storage.profile.music && this.platform.getAudioContext) {
            this.platform.getAudioContext();
          }
          button.action();
        }
        return button;
      }
    }
    return null;
  }

  setScreen(screen) {
    if (this.battle) this.battle.stopMoving();
    this.heldMoveButton = null;
    this.screen = screen;
    this.buttons = [];
    this.updateAudioTheme();
  }

  startBattle(mode, onlineState) {
    this.result = null;
    this.rewardDoubled = false;
    this.seriesWaiting = false;
    if (onlineState) {
      const mapIndex = MAPS.findIndex((item) => item.id === onlineState.mapId);
      if (mapIndex >= 0) this.selectedMap = mapIndex;
    }
    const campaignStage = mode === 'campaign'
      ? this.campaignManager.getStage(this.selectedCampaignStage)
      : null;
    if (campaignStage) {
      const mapIndex = MAPS.findIndex((item) => item.id === campaignStage.mapId);
      if (mapIndex >= 0) this.selectedMap = mapIndex;
      this.difficulty = campaignStage.difficulty;
    }
    const battleMode = onlineState
      ? onlineState.battleMode || 'standard'
      : campaignStage
        ? campaignStage.battleMode || 'standard'
        : this.friendBattleMode;
    const completedTraining = this.storage.profile.onboardingBattles || 0;
    const onboardingStage = mode === 'preview' || mode === 'campaign' || onlineState || completedTraining >= 3
      ? 0
      : completedTraining + 1;
    const battleWeaponLevels = getBattleWeaponLevels(mode, onlineState, this.storage.profile);
    const pveProgressionEnabled = Object.keys(battleWeaponLevels).length > 0;
    this.weaponManager.setWeaponLevels(battleWeaponLevels);
    this.battle = new BattleManager({
      service: this.service,
      weaponManager: this.weaponManager,
      map: MAPS[this.selectedMap],
      difficulty: this.difficulty,
      mode,
      battleMode,
      campaignStage,
      campaignWeaponUnlocks: this.storage.profile.campaignWeaponUnlocks,
      onboardingStage,
      pveProgressionEnabled,
      startingPlayer: (
        mode === 'friend' &&
        this.room &&
        this.room.matchFormat === 'bo3'
      ) ? ((this.room.gameIndex || 1) - 1) % 2 : 0,
      equippedSkin: this.storage.profile.equippedSkin || 'default',
      online: onlineState ? {
        state: onlineState,
        localIndex: this.onlineRooms.session.playerIndex
      } : null,
      onLocalShot: onlineState ? (input) => this.submitOnlineShot(input) : null,
      onLocalMove: onlineState ? (delta, duringFlight) => this.submitOnlineMove(delta, duringFlight) : null,
      onEvent: (name, payload) => {
        this.platform.playSound(name, this.storage.profile.sound, Object.assign({
          vibration: this.storage.profile.vibration
        }, payload || {}));
        if (['aim_start', 'aim_release', 'aim_cancel', 'fire', 'hit', 'critical', 'combo', 'cover_break', 'crater_followup', 'ricochet_hit', 'bot_telegraph', 'bot_dodge', 'bot_dodge_commit', 'perfect_dodge'].includes(name)) {
          this.analytics.track(`battle_${name}`, Object.assign({
            mode,
            onboardingStage
          }, payload || {}));
        }
        if (battleMode === 'fog' && ['fire', 'hit', 'flare'].includes(name)) {
          this.analytics.track('fog_reveal_source', {
            source: name,
            weaponId: payload && payload.weaponId
          });
        }
      },
      onFinish: (result) => {
        this.result = result;
        if (result.mode === 'campaign') {
          this.result.stage = campaignStage;
          this.result.reward = this.campaignManager.settle(result, campaignStage);
          this.analytics.track('campaign_stage_finish', {
            stageId: campaignStage.id,
            won: result.won ? 1 : 0,
            stars: this.result.reward.stars
          });
          this.claimResultMilestones(this.result.reward);
          this.setScreen('result');
          return;
        }
        const onlineReward = (
          result.mode === 'online' &&
          this.room &&
          this.room.state &&
          this.room.state.rewards
        ) ? this.room.state.rewards[this.onlineRooms.session.playerIndex] : null;
        this.result.reward = this.rewardManager.settle(result, onlineReward);
        this.claimResultMilestones(this.result.reward);
        const challengeRoomId = this.shareContext && this.shareContext.source === 'result_revenge'
          ? this.shareContext.roomId
          : '';
        const challengeBonus = challengeRoomId
          ? this.storage.claimShareChallengeEntryBonus(challengeRoomId)
          : null;
        if (challengeBonus) {
          this.result.reward.coins += challengeBonus.coins;
          this.result.reward.shareChallengeBonus = challengeBonus.coins;
          this.analytics.track('share_challenge_complete', {
            roomId: challengeBonus.roomId,
            coins: challengeBonus.coins,
            won: result.won ? 1 : 0
          });
          this.platform.playSound('reward', this.storage.profile.sound, {
            vibration: this.storage.profile.vibration
          });
        }
        const onlineSeries = this.room && this.room.state &&
          this.room.state.matchFormat === 'bo3'
          ? this.room.state
          : null;
        if (onlineSeries) {
          const localIndex = this.onlineRooms.session.playerIndex;
          this.result.series = {
            matchFormat: 'bo3',
            score: [
              onlineSeries.seriesScore[localIndex],
              onlineSeries.seriesScore[1 - localIndex]
            ],
            gameIndex: onlineSeries.gameIndex,
            complete: Boolean(onlineSeries.seriesComplete)
          };
        } else if (mode === 'friend' && this.room && this.room.matchFormat === 'bo3') {
          const winnerIndex = result.won ? 0 : 1;
          this.room.seriesScore[winnerIndex] += 1;
          this.room.seriesComplete = this.room.seriesScore.some((score) => score >= 2);
          this.result.series = {
            matchFormat: 'bo3',
            score: this.room.seriesScore.slice(),
            gameIndex: this.room.gameIndex || 1,
            complete: this.room.seriesComplete
          };
          if (this.room.seriesComplete && result.won) {
            this.storage.profile.coins += 40;
            this.storage.save();
            this.result.reward.coins += 40;
            this.result.reward.seriesBonus = 40;
          }
        }
        this.analytics.track('battle_finish', {
          mode: result.mode,
          won: result.won ? 1 : 0,
          damage: result.damage,
          rounds: result.rounds
        });
        if (this.canOfferDoubleReward()) {
          this.analytics.track('rewarded_ad_offer', {
            placement: 'result_double_coin',
            reward: this.result.reward.coins
          });
        }
        this.setScreen('result');
      }
    });
    this.battleScene.enter();
    this.analytics.track('battle_start', { mode, map: MAPS[this.selectedMap].id, difficulty: this.difficulty });
    this.setScreen('battle');
  }

  openMapSelect(purpose) {
    this.mapSelectPurpose = purpose || 'quick';
    this.analytics.track('map_select_open', { purpose: this.mapSelectPurpose });
    this.setScreen('mapSelect');
  }

  selectMap(index) {
    this.selectedMap = clamp(index, 0, MAPS.length - 1);
    const map = MAPS[this.selectedMap];
    this.platform.setStorage('fireArenaSelectedMap', map.id);
    this.analytics.track('map_select', { map: map.id, purpose: this.mapSelectPurpose });
  }

  confirmMapSelection() {
    const map = MAPS[this.selectedMap];
    this.analytics.track('map_match_start', { map: map.id, purpose: this.mapSelectPurpose });
    if (this.mapSelectPurpose === 'invite') return this.createRoom();
    if (this.mapSelectPurpose === 'practice') return this.setScreen('mode');
    return this.beginQuickMatch();
  }

  setFriendMatchFormat(format) {
    this.friendMatchFormat = format === 'bo3' ? 'bo3' : 'single';
    this.analytics.track('friend_match_format_select', {
      matchFormat: this.friendMatchFormat
    });
  }

  chooseFriendMode(mode) {
    this.friendBattleMode = mode === 'fog' ? 'fog' : 'standard';
    if (this.friendBattleMode === 'fog') {
      this.selectedMap = MAPS.findIndex((map) => map.id === 'fogbase');
      this.analytics.track('fog_room_create', { step: 'mode_select' });
      this.createRoom();
      return;
    }
    this.openMapSelect('invite');
  }

  startCampaignStage(stageId) {
    const stage = this.campaignManager.getStage(stageId);
    if (!this.campaignManager.isUnlocked(stage.id)) {
      this.showToast('请先通关前置关卡');
      return;
    }
    this.selectedCampaignStage = stage.id;
    this.analytics.track('campaign_stage_start', {
      stageId: stage.id,
      chapterId: stage.chapterId
    });
    this.startBattle('campaign');
  }

  async createRoom() {
    const mapId = this.friendBattleMode === 'fog' ? 'fogbase' : MAPS[this.selectedMap].id;
    if (this.platform.isWechat && !this.roomManager.onlineEnabled) {
      this.showToast('好友对战服务未配置，暂时无法创建可分享房间');
      return;
    }
    try {
      const result = await this.roomManager.create(
        mapId,
        this.friendBattleMode,
        this.friendMatchFormat
      );
      if (result.online) {
        this.room = this.wrapOnlineRoom(result.room);
        this.analytics.track('room_create', {
          roomId: this.room.id,
          online: 1,
          map: mapId,
          matchFormat: this.friendMatchFormat
        });
        this.setScreen('room');
        return;
      }
      this.room = result.room;
    } catch (error) {
      this.showToast(`${error.message || '线上服务不可用'}，已创建本地演示房`);
      this.room = this.service.createRoom(
        this.storage.profile.nickname,
        mapId,
        this.friendBattleMode,
        this.friendMatchFormat
      );
    }
    this.analytics.track('room_create', {
      roomId: this.room.id,
      online: 0,
      map: mapId,
      matchFormat: this.friendMatchFormat
    });
    this.setScreen('room');
  }

  async beginQuickMatch() {
    this.matchingTime = 0;
    const mapId = MAPS[this.selectedMap].id;
    if (this.roomManager.onlineEnabled) {
      try {
        const result = await this.roomManager.quickMatch(mapId);
        this.room = this.wrapOnlineRoom(result.room);
        this.analytics.track('quick_match_start', { online: 1, map: mapId });
        if (result.room.status === 'playing') {
          this.startBattle('online', result.room);
          return;
        }
        this.setScreen('matching');
        return;
      } catch (error) {
        this.showToast('真人匹配暂不可用，正在安排机器人');
      }
    }
    this.analytics.track('quick_match_start', { online: 0, map: mapId });
    this.setScreen('matching');
  }

  wrapOnlineRoom(state) {
    return {
      id: state.id,
      ownerName: state.players[0] ? state.players[0].name : '房主',
      guestName: state.players[1] ? state.players[1].name : null,
      ownerReady: Boolean(state.players[0] && state.players[0].ready),
      guestReady: Boolean(state.players[1] && state.players[1].ready),
      status: state.status,
      battleMode: state.battleMode || 'standard',
      matchFormat: state.matchFormat || 'single',
      seriesScore: state.seriesScore || [0, 0],
      gameIndex: state.gameIndex || 1,
      seriesComplete: Boolean(state.seriesComplete),
      online: true,
      state
    };
  }

  async readyOnlineRoom() {
    try {
      const state = await this.roomManager.ready();
      this.room = this.wrapOnlineRoom(state);
      if (state.status === 'playing') this.startBattle('online', state);
      else this.showToast('已准备，等待好友');
    } catch (error) {
      this.showToast(error.message || '准备失败，请重试');
    }
  }

  async submitOnlineShot(input) {
    try {
      const state = await this.roomManager.shoot(input);
      this.room = this.wrapOnlineRoom(state);
      if (this.battle) this.battle.applyNetworkShot(state);
    } catch (error) {
      if (this.battle) {
        this.battle.phase = 'aim';
        this.battle.message = error.message || '服务端拒绝了本次发射';
      }
      throw error;
    }
  }

  async submitOnlineMove(delta, duringFlight) {
    const state = await this.roomManager.move(delta, duringFlight);
    this.room = this.wrapOnlineRoom(state);
    if (this.battle) this.battle.applyNetworkState(state);
    return state;
  }

  async pollOnlineRoom() {
    if (this.onlinePolling || !this.onlineRooms.enabled || !this.room || !this.room.online) return;
    this.onlinePolling = true;
    try {
      const hadGuest = Boolean(this.room.guestName);
      const state = await this.roomManager.poll();
      this.room = this.wrapOnlineRoom(state);
      if (
        !hadGuest &&
        state.players[1] &&
        this.onlineRooms.session &&
        this.onlineRooms.session.playerIndex === 0
      ) {
        const confirmed = this.storage.confirmInviteJoin(state.id);
        if (confirmed) {
          this.analytics.track('invite_join_confirmed', {
            roomId: state.id,
            source: confirmed.source
          });
          this.showToast('好友已进房，邀请奖励进度已更新');
        }
      }
      if (
        (this.screen === 'room' ||
          this.screen === 'matching' ||
          (this.screen === 'result' && this.seriesWaiting)) &&
        state.status === 'playing'
      ) {
        this.seriesWaiting = false;
        this.startBattle('online', state);
      } else if (this.screen === 'battle' && this.battle && this.battle.online) {
        this.battle.applyNetworkState(state);
      }
    } catch (error) {
      if (this.screen === 'battle' && this.battle) this.battle.message = '网络波动，正在重连';
    } finally {
      this.onlinePolling = false;
    }
  }

  async leaveOnlineRoom() {
    const wasOnline = this.room && this.room.online;
    if (this.battle && this.battle.onboardingStage) {
      this.analytics.track('onboarding_abandon', {
        stage: this.battle.onboardingStage,
        shots: this.battle.players[0].stats.shots
      });
    }
    this.setScreen('home');
    if (wasOnline) {
      try {
        await this.roomManager.leave();
      } catch (error) {
        // The server will expire an abandoned session even if the leave request fails.
      }
    }
    this.room = null;
    this.battle = null;
    this.invalidateBgCache();
  }

  async inviteFriend() {
    if (!this.room) await this.createRoom();
    if (!this.room) return;
    if (!this.room.online) {
      this.showToast('当前是本地演示房，不能邀请好友；请先配置线上房间服务');
      return;
    }
    this.storage.registerPendingInvite(this.room.id, 'invite');
    const shared = this.platform.share({
      title: this.room.battleMode === 'fog' || (this.room.state && this.room.state.battleMode === 'fog')
        ? '我藏在浓雾里，敢来盲狙吗？'
        : '我在《弹弹王者》等你，进房完成对战双方都有奖励！',
      query: `roomId=${this.room.id}&source=invite`
    });
    this.platform.playSound('share', this.storage.profile.sound, {
      vibration: this.storage.profile.vibration
    });
    this.analytics.track('invite_share', {
      roomId: this.room.id,
      source: 'invite',
      shared: shared ? 1 : 0
    });
    this.analytics.track('friend_invite', { roomId: this.room.id, shared: shared ? 1 : 0 });
    if (this.room.battleMode === 'fog' || (this.room.state && this.room.state.battleMode === 'fog')) {
      this.analytics.track('fog_invite_share', { roomId: this.room.id, shared: shared ? 1 : 0 });
    }
    this.showToast(shared ? '邀请已发出，等好友接招！' : `本地调试：房间号 ${this.room.id}`);
  }

  async reviveCampaign() {
    if (!this.result || this.result.mode !== 'campaign' || !this.battle) return;
    const adResult = await this.platform.showRewardedAd();
    if (!adResult.rewarded) {
      this.showToast('完整观看后才能原地复活');
      return;
    }
    if (!this.battle.reviveCampaign()) {
      this.showToast('本关复活机会已使用');
      return;
    }
    this.result = null;
    this.analytics.track('campaign_revive_ad', {
      stageId: this.selectedCampaignStage
    });
    this.setScreen('battle');
  }

  async doubleReward() {
    if (!this.canOfferDoubleReward()) {
      const status = this.storage.getRewardedAdStatus();
      this.showToast(status.available ? '奖励视频暂不可用' : '今日金币翻倍次数已用完');
      return;
    }
    this.analytics.track('rewarded_ad_start', {
      placement: 'result_double_coin',
      reward: this.result.reward.coins
    });
    const adResult = await this.platform.showRewardedAd();
    if (!adResult.rewarded) {
      this.analytics.track('rewarded_ad_failed', {
        placement: 'result_double_coin',
        reason: adResult.reason || 'unknown'
      });
      this.showToast('完整观看后才能领取双倍奖励');
      return;
    }
    const extra = this.result.reward.coins;
    this.storage.profile.coins += extra;
    this.storage.recordRewardedAd();
    this.storage.save();
    this.rewardDoubled = true;
    this.analytics.track('rewarded_ad_complete', { placement: 'result_double_coin', reward: extra });
    this.platform.playSound('reward', this.storage.profile.sound, {
      vibration: this.storage.profile.vibration
    });
    this.showToast(`额外获得 ${extra} 金币`);
  }

  async createShareChallenge(source) {
    const map = MAPS[this.selectedMap] || MAPS[0];
    let room;
    try {
      const result = await this.roomManager.create(map.id, 'standard', 'single');
      room = result.online ? this.wrapOnlineRoom(result.room) : result.room;
    } catch (error) {
      room = this.service.createRoom(this.storage.profile.nickname, map.id, 'standard', 'single');
    }
    this.room = room;
    this.storage.registerPendingInvite(room.id, source);
    return room;
  }

  resultMoments(result) {
    const labels = Array.isArray(result && result.highlights) && result.highlights.length
      ? result.highlights
      : [result && result.highlight].filter(Boolean);
    const unique = Array.from(new Set(labels.filter(Boolean)));
    return unique.length ? unique.slice(0, 3) : ['精准炮击'];
  }

  buildResultShareTitle(result) {
    const moments = this.resultMoments(result);
    const primary = moments[0] || '精准炮击';
    const rounds = Math.max(1, Number(result && result.rounds) || 1);
    const winCopy = {
      '爆头终结': '爆头终结！这一炮值得发群里，来挑战！',
      '残血反杀': '残血反杀！我这局翻盘了，来复仇！',
      '贴脸反杀': '贴脸反杀！1分钟炮战太刺激，来一局！',
      '弹坑反杀': '弹坑反杀！地形都被我打穿了，来挑战！',
      '一炮定胜负': '一炮定胜负！来《弹弹王者》接我一炮！',
      '超远穿甲': '超远穿甲！这角度你敢来复刻吗？',
      '超远命中': '超远命中！我用角度拿下胜利，来挑战！',
      '连环命中': '连环命中！这手感停不下来，来挑战！',
      '擦边压制': '擦边压制！差一点就爆头，来复仇！'
    };
    if (result && result.won && winCopy[primary]) return winCopy[primary];
    if (result && result.won) return `${primary}！我用 ${rounds} 回合拿下炮战胜利，来挑战！`;
    return `${primary}，差一点翻盘！来和我再战一局`;
  }

  nextResultGoal(result) {
    const safe = result || {};
    const accuracy = safe.shots ? Math.round(safe.hits / safe.shots * 100) : 0;
    const hitStreak = Math.max(0, Number(safe.hitStreak) || 0);
    const bestHit = Math.max(0, Number(safe.bestHit) || 0);
    if (!safe.won) {
      return {
        title: '复仇翻盘',
        body: '下一局先抢首炮命中，把好友拉回来复仇',
        progress: '再战一局',
        accent: '#ff9f43'
      };
    }
    if (hitStreak < 2) {
      return {
        title: '连续命中 2 次',
        body: '连击能做出更强名场面，结算更适合分享',
        progress: `本局最高 ${hitStreak}/2`,
        accent: '#42c8ff'
      };
    }
    if (bestHit < 45) {
      return {
        title: '打出 45+ 重炮',
        body: '冲一炮定胜负，下一张分享卡更有传播点',
        progress: `最佳一击 ${bestHit}/45`,
        accent: COLORS.yellow
      };
    }
    if (safe.shots >= 3 && accuracy < 70) {
      return {
        title: '命中率冲 70%',
        body: '命中率越高，复仇局越容易形成压制感',
        progress: `本局 ${accuracy}%`,
        accent: '#9ff2d0'
      };
    }
    return {
      title: '拉好友复仇',
      body: `带着${this.resultMoments(safe)[0]}发到群里，拉一个真实对手`,
      progress: '分享挑战',
      accent: COLORS.orange
    };
  }

  resultActionCopy(result, goal) {
    const title = goal && goal.title ? goal.title : '';
    if (!result || !result.won) {
      return { rematch: '立即复仇', share: '拉好友复仇' };
    }
    if (title.includes('连续命中')) {
      return { rematch: '再战冲连击', share: '晒手感' };
    }
    if (title.includes('45+')) {
      return { rematch: '再战冲45+', share: '发群挑战' };
    }
    if (title.includes('70%')) {
      return { rematch: '再战冲准度', share: '邀人复仇' };
    }
    if (title.includes('拉好友')) {
      return { rematch: '再来一局', share: '拉好友复仇' };
    }
    return { rematch: '再来一局', share: '分享战绩' };
  }

  buildResultShareQuery(room, result) {
    const moments = this.resultMoments(result);
    const goal = this.nextResultGoal(result);
    const params = [
      ['roomId', room.id],
      ['source', 'result_revenge'],
      ['moment', moments[0] || '精准炮击'],
      ['goal', goal.title || '复仇挑战']
    ];
    return params
      .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`)
      .join('&');
  }

  async shareResult() {
    if (!this.result) return;
    const title = this.buildResultShareTitle(this.result);
    const room = await this.createShareChallenge('result_revenge');
    const query = this.buildResultShareQuery(room, this.result);
    const moment = this.resultMoments(this.result)[0] || '精准炮击';
    const goal = this.nextResultGoal(this.result);
    const shared = this.platform.share({
      title,
      query
    });
    this.platform.playSound('share', this.storage.profile.sound, {
      vibration: this.storage.profile.vibration
    });
    this.analytics.track('result_share', {
      won: this.result.won ? 1 : 0,
      shared: shared ? 1 : 0,
      roomId: room.id,
      moment,
      goal: goal.title
    });
    this.analytics.track('result_revenge_share', {
      won: this.result.won ? 1 : 0,
      shared: shared ? 1 : 0,
      roomId: room.id,
      moment,
      goal: goal.title
    });
    this.showToast(shared ? '战绩已分享' : '微信环境中可生成分享卡片');
  }

  async startNextSeriesGame() {
    if (!this.result || !this.result.series || this.result.series.complete || !this.room) return;
    this.analytics.track('series_next_ready', {
      roomId: this.room.id,
      gameIndex: this.result.series.gameIndex
    });
    if (!this.room.online) {
      this.room.gameIndex = (this.room.gameIndex || 1) + 1;
      this.seriesWaiting = false;
      this.startBattle('friend');
      return;
    }
    try {
      const state = await this.roomManager.nextGame();
      this.room = this.wrapOnlineRoom(state);
      if (state.status === 'playing') {
        this.seriesWaiting = false;
        this.startBattle('online', state);
      } else {
        this.seriesWaiting = true;
        this.showToast('已准备，等待好友进入下一局');
      }
    } catch (error) {
      this.showToast(error.message || '下一局准备失败，请重试');
    }
  }

  async shareFirstWeekEvent() {
    const room = await this.createShareChallenge('first_week_event');
    const shared = this.platform.share({
      title: '邀请好友来复仇，解锁首周限定冰霜皮肤！',
      query: `roomId=${room.id}&source=first_week_event`
    });
    this.platform.playSound('share', this.storage.profile.sound, {
      vibration: this.storage.profile.vibration
    });
    this.analytics.track('first_week_event_share', {
      roomId: room.id,
      shared: shared ? 1 : 0
    });
    this.showToast(shared ? '邀请已发出，好友加入后即可领取' : `房间号 ${room.id} 已生成`);
    return shared;
  }

  loop() {
    const now = this.platform.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.update(dt);
    this.updateBackdrop();
    this.platform.beginFrame();
    this.render();
    this.platform.frame(() => this.loop());
  }

  updateBackdrop() {
    if (this.screen === 'battle' && this.battle) {
      this.platform.setBackdrop(this.battle.map.skyTop, this.battle.map.ground);
      return;
    }
    const colors = {
      loading: ['#13233f', '#53385a'],
      tutorial: ['#24456b', '#77526d'],
      home: ['#172c4b', '#5f416f'],
      friendMode: ['#172c4b', '#6b3e57'],
      campaign: ['#142d43', '#315b59'],
      mapSelect: ['#110b37', '#4b176e'],
      mode: ['#182b49', '#385b72'],
      matching: ['#12213a', '#334d67'],
      room: ['#20375c', '#625072'],
      result: this.result && this.result.won ? ['#163f51', '#3d8068'] : ['#392f50', '#71475c'],
      arsenal: ['#162a46', '#46526d'],
      leaderboard: ['#152640', '#384d68'],
      tasks: ['#17334a', '#3c665d'],
      shop: ['#2e2442', '#75425b'],
      settings: ['#121f35', '#314d63']
    };
    const backdrop = colors[this.screen] || colors.home;
    this.platform.setBackdrop(backdrop[0], backdrop[1]);
  }

  update(dt) {
    this.updateAudioTheme();
    if (this.toastTime > 0) this.toastTime -= dt;
    if (this.screen === 'loading') {
      this.loading = Math.min(1, this.loading + dt * 1.35);
      if (this.loading >= 1) {
        this.analytics.track('load_complete', { durationBucket: 'under_2s' });
        if (this.previewMap) {
          this.startBattle('preview');
          this.battleScene.dismissTutorial();
          this.previewMap = null;
        } else {
          this.setScreen('home');
        }
      }
    }
    if (this.screen === 'matching') {
      this.matchingTime += dt;
      const onlineWaiting = this.room && this.room.online;
      if (!onlineWaiting && this.matchingTime > 1.8) this.startBattle('match');
      if (onlineWaiting && this.matchingTime > 5) {
        this.roomManager.leave().catch(() => {});
        this.room = null;
        this.analytics.track('map_bot_fallback', { map: MAPS[this.selectedMap].id });
        this.showToast(`暂无真人，进入${MAPS[this.selectedMap].name}机器人战`);
        this.startBattle('match');
      }
    }
    if (this.screen === 'battle' && this.battle) this.battle.update(dt);
    if (
      (this.screen === 'room' ||
        this.screen === 'battle' ||
        this.screen === 'matching' ||
        (this.screen === 'result' && this.seriesWaiting)) &&
      this.room &&
      this.room.online
    ) {
      this.onlinePollTimer -= dt;
      if (this.onlinePollTimer <= 0) {
        this.onlinePollTimer = 0.6;
        this.pollOnlineRoom();
      }
    }
  }

  render() {
    this.buttons = [];
    if (this.screen === 'loading') this.renderLoading();
    else if (this.screen === 'tutorial') this.renderTutorial();
    else if (this.screen === 'home') this.homeScene.render();
    else if (this.screen === 'friendMode') this.renderFriendMode();
    else if (this.screen === 'campaign') this.renderCampaign();
    else if (this.screen === 'mapSelect') this.renderMapSelect();
    else if (this.screen === 'mode') this.renderModeSelect();
    else if (this.screen === 'matching') this.renderMatching();
    else if (this.screen === 'room') this.renderRoom();
    else if (this.screen === 'battle') this.battleScene.render();
    else if (this.screen === 'result') this.renderResult();
    else if (this.screen === 'arsenal') this.renderArsenal();
    else if (this.screen === 'elementCharacterShowcase') this.renderElementCharacterShowcase();
    else if (this.screen === 'elementVfxShowcase') this.renderElementVfxShowcase();
    else if (this.screen === 'leaderboard') this.renderLeaderboard();
    else if (this.screen === 'tasks') this.renderTasks();
    else if (this.screen === 'shop') this.renderShop();
    else if (this.screen === 'event') this.renderFirstWeekEvent();
    else if (this.screen === 'settings') this.renderSettings();
    if (this.toastTime > 0) this.renderToast();
  }

  drawBackground(top, bottom) {
    const gradient = this.ctx.createLinearGradient(0, 0, 0, HEIGHT);
    gradient.addColorStop(0, top || '#182545');
    gradient.addColorStop(1, bottom || '#513e66');
    this.ctx.fillStyle = gradient;
    this.ctx.fillRect(0, 0, WIDTH, HEIGHT);
    this.ctx.globalAlpha = 0.12;
    for (let x = -100; x < WIDTH + 100; x += 105) {
      this.ctx.beginPath();
      this.ctx.arc(x, 150 + Math.sin(x) * 45, 70, 0, Math.PI * 2);
      this.ctx.fillStyle = '#ffffff';
      this.ctx.fill();
    }
    this.ctx.globalAlpha = 1;
  }

  drawButton(button) {
    const { x, y, w, h, label, options } = button;
    this.ctx.save();
    this.ctx.globalAlpha = options.disabled ? 0.45 : 1;
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    roundedRect(this.ctx, x + 2, y + 5, w, h, options.radius || 18);
    this.ctx.fill();
    roundedRect(this.ctx, x, y, w, h, options.radius || 18);
    this.ctx.fillStyle = options.color || (options.primary ? COLORS.yellow : COLORS.panel);
    this.ctx.fill();
    if (options.border) {
      this.ctx.lineWidth = 2;
      this.ctx.strokeStyle = options.border;
      this.ctx.stroke();
    }
    drawText(
      this.ctx,
      label,
      x + w / 2,
      y + h / 2,
      options.size || 24,
      options.textColor || (options.primary ? COLORS.ink : '#ffffff'),
      'center',
      options.weight || 700
    );
    this.ctx.restore();
  }

  button(id, label, x, y, w, h, action, options) {
    this.addButton(id, label, x, y, w, h, action, options);
    this.drawButton(this.buttons[this.buttons.length - 1]);
  }

  panel(x, y, w, h, alpha) {
    this.ctx.save();
    roundedRect(this.ctx, x, y, w, h, 24);
    this.ctx.fillStyle = `rgba(18, 31, 53, ${alpha || 0.9})`;
    this.ctx.fill();
    this.ctx.lineWidth = 2;
    this.ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    this.ctx.stroke();
    this.ctx.restore();
  }

  topBar(title, backAction) {
    this.panel(30, 22, WIDTH - 60, 66, 0.82);
    if (backAction) this.button('back', '<', 46, 34, 48, 42, backAction, { size: 28 });
    drawText(this.ctx, title, 116, 55, 28, '#ffffff', 'left', 800);
    drawText(this.ctx, `金币 ${this.storage.profile.coins}`, WIDTH - 55, 55, 21, COLORS.yellow, 'right', 700);
  }

  renderLoading() {
    const ctx = this.ctx;
    const t = Date.now() / 1000;
    const p = this.loading;

    // ── 炫光背景 ──
    const bgGrad = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    bgGrad.addColorStop(0, '#071f54');
    bgGrad.addColorStop(0.5, '#142e75');
    bgGrad.addColorStop(1, '#321454');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // 蓝色光晕（左）
    const blueGlow = ctx.createRadialGradient(380, 300, 30, 380, 300, 500);
    blueGlow.addColorStop(0, 'rgba(27,193,255,0.3)');
    blueGlow.addColorStop(1, 'rgba(27,193,255,0)');
    ctx.fillStyle = blueGlow;
    ctx.fillRect(0, 0, 800, HEIGHT);

    // 粉色光晕（右）
    const pinkGlow = ctx.createRadialGradient(920, 360, 30, 920, 360, 480);
    pinkGlow.addColorStop(0, 'rgba(255,49,196,0.26)');
    pinkGlow.addColorStop(1, 'rgba(255,49,196,0)');
    ctx.fillStyle = pinkGlow;
    ctx.fillRect(500, 0, 780, HEIGHT);

    // 浮动粒子
    ctx.save();
    for (let i = 0; i < 34; i++) {
      const px = (((i * 173 + 47 + Math.sin(t * 0.7 + i * 1.3) * 18) % WIDTH) + WIDTH) % WIDTH;
      const py = (((i * 97 + 23 + Math.cos(t * 0.5 + i * 0.9) * 14) % HEIGHT) + HEIGHT) % HEIGHT;
      ctx.globalAlpha = 0.07 + Math.sin(t * 2.2 + i) * 0.06;
      ctx.fillStyle = i % 3 === 0 ? '#ff8cdf' : i % 3 === 1 ? '#79e7ff' : '#ffd23f';
      ctx.fillRect(px, py, i % 5 === 0 ? 3 : 2, i % 5 === 0 ? 3 : 2);
    }
    ctx.restore();

    // ── 标题区 ──
    const titleY = 218;

    // 标题上方装饰线
    ctx.save();
    const topLine = ctx.createLinearGradient(WIDTH / 2 - 150, 0, WIDTH / 2 + 150, 0);
    topLine.addColorStop(0, 'rgba(255,210,63,0)');
    topLine.addColorStop(0.5, 'rgba(255,210,63,0.45)');
    topLine.addColorStop(1, 'rgba(255,210,63,0)');
    ctx.fillStyle = topLine;
    ctx.fillRect(WIDTH / 2 - 150, titleY - 86, 300, 2);
    ctx.restore();

    drawText(ctx, '火力', WIDTH / 2 - 10, titleY, 82, COLORS.yellow, 'right', 900);
    drawText(ctx, '角斗场', WIDTH / 2 + 10, titleY, 82, '#ffffff', 'left', 900);

    // 标题下方装饰线
    ctx.save();
    const botLine = ctx.createLinearGradient(WIDTH / 2 - 110, 0, WIDTH / 2 + 110, 0);
    botLine.addColorStop(0, 'rgba(255,210,63,0)');
    botLine.addColorStop(0.5, 'rgba(255,210,63,0.38)');
    botLine.addColorStop(1, 'rgba(255,210,63,0)');
    ctx.fillStyle = botLine;
    ctx.fillRect(WIDTH / 2 - 110, titleY + 50, 220, 2);
    ctx.restore();

    drawText(ctx, '调整角度，一炮定胜负', WIDTH / 2, titleY + 82, 25, '#dbeafe', 'center', 500);

    // ── 进度条 ──
    const bx = 270;
    const by = 395;
    const bw = 740;
    const bh = 30;
    const br = 15;

    // 外阴影/底轨
    roundedRect(ctx, bx - 2, by - 2, bw + 4, bh + 4, br + 2);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fill();

    // 轨道本体
    roundedRect(ctx, bx, by, bw, bh, br);
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 进度填充
    const fw = Math.max(br * 2, bw * p);
    if (p > 0) {
      roundedRect(ctx, bx, by, fw, bh, br);
      const fg = ctx.createLinearGradient(bx, by, bx, by + bh);
      fg.addColorStop(0, '#ffd43f');
      fg.addColorStop(1, '#ff7a35');
      ctx.fillStyle = fg;
      ctx.fill();

      // 顶部高光
      roundedRect(ctx, bx + 8, by + 5, fw - 16, bh * 0.42, br - 3);
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fill();

      // 前缘光点
      const ex = bx + fw - br;
      const eg = ctx.createRadialGradient(ex, by + bh / 2, 2, ex, by + bh / 2, 16);
      eg.addColorStop(0, 'rgba(255,255,255,0.65)');
      eg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = eg;
      ctx.fillRect(ex - 18, by - 6, 36, bh + 12);
    }

    drawText(ctx, `${Math.round(p * 100)}%`, WIDTH / 2, by + bh + 34, 22, '#ffffff', 'center', 600);

    // ── 加载小贴士 ──
    const tips = [
      '拖动角色身后调整角度和力度',
      '注意风向箭头，它会改变炮弹轨迹',
      '不同武器有独特的弹道特性',
      '元素角色搭配武器有隐藏加成'
    ];
    const ti = Math.floor(t / 3.5) % tips.length;
    drawText(ctx, tips[ti], WIDTH / 2, by + bh + 62, 15, 'rgba(203,224,246,0.6)', 'center', 400);
  }

  renderTutorial() {
    this.drawBackground('#24456b', '#77526d');
    drawText(this.ctx, '3 秒学会开炮', WIDTH / 2, 76, 42, '#ffffff', 'center', 900);
    const cards = [
      ['1', '按住角色后方', '从你的角色向后拖动'],
      ['2', '调整角度与力度', '拖得越远，炮弹飞得越远'],
      ['3', '松手发射', '结合风向，命中对手']
    ];
    cards.forEach((item, index) => {
      const x = 115 + index * 360;
      this.panel(x, 150, 330, 310, 0.9);
      this.ctx.beginPath();
      this.ctx.arc(x + 165, 225, 48, 0, Math.PI * 2);
      this.ctx.fillStyle = index === 2 ? COLORS.orange : COLORS.yellow;
      this.ctx.fill();
      drawText(this.ctx, item[0], x + 165, 225, 42, COLORS.ink, 'center', 900);
      drawText(this.ctx, item[1], x + 165, 318, 27, '#ffffff', 'center', 800);
      drawText(this.ctx, item[2], x + 165, 370, 18, '#cfe0f6', 'center', 500);
    });
    this.button('tutorialStart', '立即试射', 455, 530, 370, 82, () => {
      this.platform.setStorage('fireArenaTutorialSeen', true);
      this.analytics.track('tutorial_complete', { action: 'first_shot_start' });
      this.difficulty = 'easy';
      this.startBattle('tutorial');
    }, { primary: true, size: 30 });
    drawText(this.ctx, '首局命中辅助已开启', WIDTH / 2, 652, 18, '#dbeafe', 'center', 500);
  }

  renderHomeContent() {
    this.renderCoreHome();
    return;
  }

  renderCoreHome() {
    this.drawBackground('#172c4b', '#5f416f');
    const profile = this.storage.profile;
    this.panel(34, 28, 330, 82, 0.82);
    this.ctx.beginPath();
    this.ctx.arc(84, 69, 30, 0, Math.PI * 2);
    this.ctx.fillStyle = COLORS.green;
    this.ctx.fill();
    drawText(this.ctx, 'F', 84, 69, 25, COLORS.ink, 'center', 900);
    drawText(this.ctx, profile.nickname, 128, 57, 22, '#ffffff', 'left', 800);
    drawText(this.ctx, `Lv.${profile.level}  胜场 ${profile.wins}`, 128, 83, 16, '#bcd2eb', 'left', 500);
    drawText(this.ctx, `金币 ${profile.coins}`, WIDTH - 40, 55, 22, COLORS.yellow, 'right', 800);
    drawText(this.ctx, '火力角斗场', 92, 188, 60, '#ffffff', 'left', 900);
    drawText(this.ctx, '1分钟好友炮战 · 一炮改变地形', 95, 250, 22, '#d9e8ff', 'left', 500);
    roundedRect(this.ctx, 92, 271, 390, 34, 17);
    this.ctx.fillStyle = 'rgba(255,210,63,0.16)';
    this.ctx.fill();
    this.ctx.strokeStyle = 'rgba(255,210,63,0.62)';
    this.ctx.lineWidth = 1.5;
    this.ctx.stroke();
    drawText(this.ctx, 'Q版玩具炮战', 110, 288, 15, COLORS.yellow, 'left', 900);
    drawText(this.ctx, '连爆 · 弹跳 · 穿甲 · 弹坑反杀', 238, 288, 13, '#ffffff', 'left', 600);
    this.drawHeroArt();
    this.button('friend', '微信好友对战', 90, 326, 350, 78, () => this.setScreen('friendMode'), {
      primary: true,
      size: 30
    });
    this.button('campaign', '闯关模式', 90, 424, 350, 76, () => this.setScreen('campaign'), {
      color: COLORS.orange,
      textColor: '#ffffff',
      size: 28
    });
    this.button('arsenal', '武器库', 90, 520, 350, 70, () => this.setScreen('arsenal'), {
      color: 'rgba(17,30,51,0.9)',
      border: 'rgba(255,255,255,0.18)',
      size: 25
    });
    drawText(this.ctx, '邀请好友裂变获客 · 15关持续留存', 95, 632, 17, '#bcd2eb', 'left', 500);
    drawText(this.ctx, '排行榜 · 商城 · 好友挑战', WIDTH - 45, 680, 14, 'rgba(255,255,255,0.48)', 'right', 500);
  }

  renderFriendMode() {
    this.drawBackground('#172c4b', '#6b3e57');
    this.topBar('选择好友对战模式', () => this.setScreen('home'));
    drawText(this.ctx, '创建房间后分享给微信好友，点击卡片直接加入', WIDTH / 2, 105, 19, '#dbeafe', 'center', 600);
    const modes = [
      {
        id: 'standard',
        title: '普通好友战',
        subtitle: '五张地图自由选择',
        detail: '角色清晰可见 · 适合轻松切磋',
        color: '#49e6d0',
        x: 125
      },
      {
        id: 'fog',
        title: '浓雾盲射战',
        subtitle: '固定迷雾废弃基地',
        detail: '敌人完全隐藏 · 观察火线与枪口',
        color: '#ff9f43',
        x: 665
      }
    ];
    modes.forEach((mode) => {
      this.panel(mode.x, 155, 490, 390, 0.94);
      this.ctx.beginPath();
      this.ctx.arc(mode.x + 245, 265, 72, 0, Math.PI * 2);
      this.ctx.fillStyle = mode.color;
      this.ctx.globalAlpha = 0.9;
      this.ctx.fill();
      this.ctx.globalAlpha = 1;
      drawText(this.ctx, mode.id === 'fog' ? '?' : 'VS', mode.x + 245, 265, 40, COLORS.ink, 'center', 900);
      drawText(this.ctx, mode.title, mode.x + 245, 370, 31, '#ffffff', 'center', 900);
      drawText(this.ctx, mode.subtitle, mode.x + 245, 414, 19, mode.color, 'center', 800);
      drawText(this.ctx, mode.detail, mode.x + 245, 452, 16, '#c8d9eb', 'center', 500);
      this.button(
        `friend-${mode.id}`,
        mode.id === 'fog' ? '创建迷雾房' : '选择地图并创建',
        mode.x + 80,
        480,
        330,
        58,
        () => this.chooseFriendMode(mode.id),
        { primary: mode.id === 'fog', color: mode.color, textColor: COLORS.ink, size: 21 }
      );
    });
    drawText(this.ctx, '迷雾房保留双方血量，移动仅提示左右方向，不显示精确位置', WIDTH / 2, 610, 17, '#ffd8ba', 'center', 600);
  }

  renderCampaign() {
    this.drawBackground('#142d43', '#315b59');
    this.topBar('闯关模式 · 3章15关', () => this.setScreen('home'));
    const profile = this.storage.profile;
    drawText(this.ctx, `当前进度 第${profile.campaignProgress}关 · 累计星星 ${Object.values(profile.stageStars).reduce((a, b) => a + b, 0)}/45`, 55, 105, 18, '#dbeafe', 'left', 700);
    this.campaignManager.chapters.forEach((chapter, chapterIndex) => {
      const x = 35 + chapterIndex * 415;
      const y = 135;
      this.panel(x, y, 385, 485, 0.92);
      drawText(this.ctx, `第${chapter.id}章`, x + 25, y + 34, 15, '#9fc5dd', 'left', 700);
      drawText(this.ctx, chapter.name, x + 25, y + 68, 27, '#ffffff', 'left', 900);
      drawText(this.ctx, chapter.description, x + 25, y + 99, 14, '#bed2df', 'left', 500);
      drawText(this.ctx, `${this.campaignManager.chapterStars(chapter.id)}/15★`, x + 355, y + 65, 18, COLORS.yellow, 'right', 900);
      chapter.stages.forEach((stage, index) => {
        const rowY = y + 125 + index * 66;
        const unlocked = this.campaignManager.isUnlocked(stage.id);
        const stars = profile.stageStars[String(stage.id)] || 0;
        roundedRect(this.ctx, x + 18, rowY, 349, 54, 14);
        this.ctx.fillStyle = unlocked ? 'rgba(255,255,255,0.1)' : 'rgba(5,15,25,0.38)';
        this.ctx.fill();
        this.ctx.strokeStyle = stage.type === 'boss' ? '#ff8b68' : 'rgba(255,255,255,0.12)';
        this.ctx.stroke();
        drawText(this.ctx, unlocked ? String(stage.id) : '锁', x + 46, rowY + 27, 17, unlocked ? '#ffffff' : '#738492', 'center', 900);
        drawText(this.ctx, stage.name, x + 75, rowY + 20, 16, unlocked ? '#ffffff' : '#738492', 'left', 800);
        drawText(this.ctx, `${stage.targetRounds}回合目标 · ${stage.reward}金币`, x + 75, rowY + 41, 12, unlocked ? '#a9c4d5' : '#657681', 'left', 500);
        drawText(this.ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), x + 342, rowY + 27, 15, stars ? COLORS.yellow : '#738492', 'right', 800);
        this.addButton(
          `campaign-stage-${stage.id}`,
          '',
          x + 18,
          rowY,
          349,
          54,
          () => this.startCampaignStage(stage.id),
          { disabled: !unlocked }
        );
      });
      drawText(this.ctx, `15★外观：${chapter.cosmeticReward}`, x + 25, y + 470, 13, '#9fd8c7', 'left', 700);
    });
    drawText(
      this.ctx,
      this.platform.canShowRewardedAd()
        ? '失败可免费重开；每关一次激励视频原地复活，恢复50点血量'
        : '失败可免费重开；正式广告位配置后开放原地复活',
      WIDTH / 2,
      668,
      15,
      '#bcd2eb',
      'center',
      600
    );
  }

  renderLegacyHome() {
    this.drawBackground('#172c4b', '#5f416f');
    const profile = this.storage.profile;
    this.panel(34, 28, 330, 82, 0.82);
    this.ctx.beginPath();
    this.ctx.arc(84, 69, 30, 0, Math.PI * 2);
    this.ctx.fillStyle = COLORS.green;
    this.ctx.fill();
    drawText(this.ctx, 'F', 84, 69, 25, COLORS.ink, 'center', 900);
    drawText(this.ctx, profile.nickname, 128, 57, 22, '#ffffff', 'left', 800);
    drawText(this.ctx, `Lv.${profile.level}  胜场 ${profile.wins}`, 128, 83, 16, '#bcd2eb', 'left', 500);
    drawText(this.ctx, `金币 ${profile.coins}`, WIDTH - 40, 55, 22, COLORS.yellow, 'right', 800);

    drawText(this.ctx, '火力角斗场', 92, 190, 61, '#ffffff', 'left', 900);
    drawText(this.ctx, '1 分钟好友对决，角度就是实力', 95, 252, 23, '#d9e8ff', 'left', 500);
    this.drawHeroArt();

    this.button('quick', '快速匹配', 90, 325, 330, 78, () => this.openMapSelect('quick'), { primary: true, size: 29 });
    this.button('invite', '邀请好友对战', 90, 422, 330, 72, () => this.openMapSelect('invite'), {
      color: COLORS.orange,
      textColor: '#ffffff',
      size: 27
    });
    this.button('practice', '人机练习', 90, 512, 158, 64, () => this.openMapSelect('practice'), { size: 22 });
    this.button('arsenal', '武器库', 262, 512, 158, 64, () => this.setScreen('arsenal'), { size: 22 });

    const nav = [
      ['rank', '排行榜', 'leaderboard'],
      ['task', '每日任务', 'tasks'],
      ['shop', '商城', 'shop']
    ];
    nav.forEach((item, index) => {
      this.button(item[0], item[1], 500 + index * 210, 612, 188, 64, () => this.setScreen(item[2]), {
        color: 'rgba(17,30,51,0.88)',
        border: 'rgba(255,255,255,0.13)',
        size: 21
      });
    });
  }

  drawHeroArt() {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(836, 350);
    ctx.rotate(-0.04);
    ctx.shadowColor = '#72f1ff';
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(0, -78, 56, 0, Math.PI * 2);
    ctx.fillStyle = '#ffd3a5';
    ctx.fill();
    ctx.shadowBlur = 0;
    roundedRect(ctx, -60, -38, 120, 178, 34);
    ctx.fillStyle = '#2ec4b6';
    ctx.fill();
    roundedRect(ctx, -52, -121, 104, 49, 22);
    ctx.fillStyle = '#213b61';
    ctx.fill();
    roundedRect(ctx, -43, -100, 86, 25, 12);
    const visor = ctx.createLinearGradient(-40, -100, 40, -78);
    visor.addColorStop(0, '#72f1ff');
    visor.addColorStop(0.55, '#245287');
    visor.addColorStop(1, '#b7fbff');
    ctx.fillStyle = visor;
    ctx.fill();
    ctx.save();
    ctx.translate(24, -28);
    ctx.rotate(-0.16);
    ctx.scale(1.42, 1.42);
    this.drawWeaponCore(ctx, 'rocket', 0, 0, 1);
    ctx.restore();
    ctx.strokeStyle = '#ffd3a5';
    ctx.lineWidth = 17;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(16, -34);
    ctx.lineTo(74, 6);
    ctx.stroke();
    ctx.restore();
    drawText(this.ctx, '好友正在等你开炮', 900, 535, 24, '#ffffff', 'center', 800);
    drawText(this.ctx, '创建房间，分享 roomId 即刻开战', 900, 570, 17, '#cfe0f6', 'center', 500);
  }

  renderMapSelect() {
    this.drawBackground('#09072d', '#49136c');
    const purposeLabels = {
      quick: '选择快速匹配地图',
      invite: '选择好友房地图',
      practice: '选择练习地图'
    };
    this.topBar(purposeLabels[this.mapSelectPurpose] || '选择地图', () => this.setScreen('home'));
    drawText(this.ctx, '每张地图拥有独立机关与弹道手感', WIDTH / 2, 82, 17, '#cfc8f7', 'center', 600);
    MAPS.forEach((map, index) => {
      const column = index % 3;
      const row = Math.floor(index / 3);
      const x = 35 + column * 410;
      const y = 104 + row * 214;
      const selected = index === this.selectedMap;
      this.addButton(`map-card-${map.id}`, '', x, y, 390, 194, () => this.selectMap(index), {});
      roundedRect(this.ctx, x, y, 390, 194, 22);
      const card = this.ctx.createLinearGradient(x, y, x + 390, y + 194);
      card.addColorStop(0, selected ? `${map.accent}55` : 'rgba(27,34,73,0.94)');
      card.addColorStop(1, 'rgba(10,14,42,0.96)');
      this.ctx.fillStyle = card;
      this.ctx.fill();
      this.ctx.strokeStyle = selected ? map.accent : 'rgba(255,255,255,0.13)';
      this.ctx.lineWidth = selected ? 4 : 2;
      this.ctx.stroke();
      this.drawMapCardPreview(map, x + 14, y + 14, 145, 150);
      drawText(this.ctx, map.name, x + 178, y + 42, 21, '#ffffff', 'left', 900);
      drawText(this.ctx, map.previewLabel, x + 178, y + 73, 16, map.accent, 'left', 800);
      drawText(this.ctx, `风力上限 ${map.windMax.toFixed(1)}级`, x + 178, y + 102, 14, '#b9c9e7', 'left', 600);
      drawText(
        this.ctx,
        map.id === 'space' ? '0.68G · 炮弹滞空更久' : map.mechanic.label,
        x + 178,
        y + 130,
        13,
        '#e3dcff',
        'left',
        600
      );
      if (map.id === 'space') {
        roundedRect(this.ctx, x + 313, y + 14, 62, 25, 13);
        this.ctx.fillStyle = '#ff4fd8';
        this.ctx.fill();
        drawText(this.ctx, 'NEW', x + 344, y + 27, 11, '#ffffff', 'center', 900);
      } else if (map.id === 'fogbase') {
        roundedRect(this.ctx, x + 303, y + 14, 72, 25, 13);
        this.ctx.fillStyle = '#ff9f43';
        this.ctx.fill();
        drawText(this.ctx, '新机制', x + 339, y + 27, 11, '#172033', 'center', 900);
      }
      if (selected) {
        drawText(this.ctx, '已选择', x + 368, y + 174, 13, map.accent, 'right', 900);
      }
    });
    const selectedMap = MAPS[this.selectedMap];
    const actionLabel = this.mapSelectPurpose === 'invite'
      ? `创建 ${selectedMap.name} 好友房`
      : this.mapSelectPurpose === 'practice'
        ? `在 ${selectedMap.name} 选择难度`
        : `匹配 ${selectedMap.name}`;
    this.button('confirmMap', actionLabel, 390, 542, 500, 64, () => this.confirmMapSelection(), {
      primary: true,
      color: selectedMap.accent,
      textColor: COLORS.ink,
      size: 24
    });
    if (this.mapSelectPurpose === 'invite') {
      this.button('formatSingle', '速战单局 · 2–3分钟', 350, 620, 275, 42, () => {
        this.setFriendMatchFormat('single');
      }, {
        primary: this.friendMatchFormat === 'single',
        size: 17,
        radius: 16
      });
      this.button('formatBo3', '三局两胜 · 5–8分钟', 655, 620, 275, 42, () => {
        this.setFriendMatchFormat('bo3');
      }, {
        primary: this.friendMatchFormat === 'bo3',
        color: COLORS.orange,
        textColor: '#ffffff',
        size: 17,
        radius: 16
      });
      return;
    }
    drawText(
      this.ctx,
      this.mapSelectPurpose === 'quick' ? '只匹配同地图玩家，5秒无人自动进入机器人战' : '好友加入后继承房主地图',
      WIDTH / 2,
      638,
      15,
      '#b9b2d8',
      'center',
      500
    );
  }

  drawMapCardPreview(map, x, y, w, h) {
    const ctx = this.ctx;
    ctx.save();
    roundedRect(ctx, x, y, w, h, 16);
    ctx.clip();
    const background = this.assets.mapBackgrounds && this.assets.mapBackgrounds[map.id];
    if (background && background.loaded && !background.failed) {
      const sourceWidth = background.naturalWidth || background.width || w;
      const sourceHeight = background.naturalHeight || background.height || h;
      const scale = Math.max(w / sourceWidth, h / sourceHeight);
      const drawWidth = sourceWidth * scale;
      const drawHeight = sourceHeight * scale;
      ctx.drawImage(
        background,
        x + (w - drawWidth) / 2,
        y + (h - drawHeight) / 2,
        drawWidth,
        drawHeight
      );
      const shade = ctx.createLinearGradient(x, y, x, y + h);
      shade.addColorStop(0, 'rgba(5,12,32,0.02)');
      shade.addColorStop(1, 'rgba(5,12,32,0.34)');
      ctx.fillStyle = shade;
      ctx.fillRect(x, y, w, h);
      ctx.restore();
      return;
    }
    const gradient = ctx.createLinearGradient(x, y, x, y + h);
    gradient.addColorStop(0, map.skyTop);
    gradient.addColorStop(1, map.skyBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, w, h);
    if (map.id === 'space') {
      ctx.fillStyle = 'rgba(176,70,255,0.28)';
      ctx.beginPath();
      ctx.ellipse(x + w * 0.5, y + h * 0.46, w * 0.7, h * 0.18, -0.35, 0, Math.PI * 2);
      ctx.fill();
      this.drawPreviewPlanet(x + w * 0.25, y + h * 0.28, 24, '#f04fc7', '#7130df');
      this.drawPreviewPlanet(x + w * 0.78, y + h * 0.22, 19, '#4cc8ff', '#3751df');
      for (let index = 0; index < 18; index += 1) {
        ctx.fillStyle = index % 4 ? '#ffffff' : '#ffd66b';
        ctx.globalAlpha = 0.4 + index % 3 * 0.2;
        ctx.fillRect(x + (index * 47) % w, y + 12 + (index * 31) % 105, 2, 2);
      }
      ctx.globalAlpha = 1;
      [0.25, 0.55, 0.8].forEach((offset, index) => {
        ctx.beginPath();
        ctx.arc(x + w * offset, y + h * 0.82 + index % 2 * 7, 7 + index * 2, 0, Math.PI * 2);
        ctx.fillStyle = '#655080';
        ctx.fill();
      });
    } else if (map.id === 'fogbase') {
      ctx.fillStyle = '#283b3b';
      for (let index = 0; index < 5; index += 1) {
        ctx.fillRect(x + index * w / 5, y + h * (0.46 + index % 2 * 0.12), w / 7, h);
      }
      ctx.strokeStyle = '#ffb347';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(x + w * 0.68, y + h * 0.48, 21, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      const fog = ctx.createLinearGradient(x, y, x + w, y);
      fog.addColorStop(0, 'rgba(224,235,230,0.72)');
      fog.addColorStop(0.5, 'rgba(224,235,230,0.28)');
      fog.addColorStop(1, 'rgba(224,235,230,0.75)');
      ctx.fillStyle = fog;
      ctx.fillRect(x, y + h * 0.25, w, h * 0.62);
    } else if (map.id === 'rooftop') {
      for (let index = 0; index < 6; index += 1) {
        ctx.fillStyle = index % 2 ? '#172449' : '#28305e';
        ctx.fillRect(x + index * 42, y + 55 + index % 3 * 18, 34, h);
      }
      ctx.fillStyle = '#49e6d0';
      ctx.fillRect(x, y + 140, w, 9);
    } else if (map.id === 'desert') {
      ctx.fillStyle = '#ffd76d';
      ctx.beginPath();
      ctx.arc(x + 180, y + 42, 28, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#d98b45';
      ctx.beginPath();
      ctx.moveTo(x, y + 118);
      ctx.quadraticCurveTo(x + 105, y + 65, x + w, y + 120);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.fill();
    } else {
      ctx.fillStyle = '#d9f4fb';
      ctx.beginPath();
      ctx.moveTo(x, y + 130);
      ctx.lineTo(x + 58, y + 70);
      ctx.lineTo(x + 105, y + 120);
      ctx.lineTo(x + 165, y + 58);
      ctx.lineTo(x + w, y + 128);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.fill();
    }
    ctx.restore();
  }

  drawPreviewPlanet(x, y, radius, colorA, colorB) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = colorA;
    ctx.lineWidth = Math.max(4, radius * 0.18);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.55, radius * 0.38, -0.32, 0, Math.PI * 2);
    ctx.stroke();
    const planet = ctx.createRadialGradient(-radius * 0.3, -radius * 0.4, 2, 0, 0, radius);
    planet.addColorStop(0, colorA);
    planet.addColorStop(1, colorB);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = planet;
    ctx.fill();
    ctx.restore();
  }

  renderModeSelect() {
    this.drawBackground('#182b49', '#385b72');
    this.topBar('选择练习难度', () => this.setScreen('home'));
    drawText(this.ctx, `已选地图：${MAPS[this.selectedMap].name}`, WIDTH / 2, 130, 19, MAPS[this.selectedMap].accent, 'center', 800);
    const levels = [
      ['easy', '简单', '弹道误差较大，适合新手', COLORS.green],
      ['normal', '普通', '会计算风力与落点', COLORS.yellow],
      ['hard', '困难', '高精度机器人，挑战极限', COLORS.red]
    ];
    levels.forEach((item, index) => {
      const x = 120 + index * 360;
      this.panel(x, 190, 320, 350, 0.92);
      this.ctx.beginPath();
      this.ctx.arc(x + 160, 280, 62, 0, Math.PI * 2);
      this.ctx.fillStyle = item[3];
      this.ctx.fill();
      drawText(this.ctx, String(index + 1), x + 160, 280, 43, COLORS.ink, 'center', 900);
      drawText(this.ctx, item[1], x + 160, 380, 31, '#ffffff', 'center', 800);
      drawText(this.ctx, item[2], x + 160, 428, 17, '#cfe0f6', 'center', 500);
      this.button(`level-${item[0]}`, '开始练习', x + 55, 468, 210, 58, () => {
        this.difficulty = item[0];
        this.startBattle('practice');
      }, { primary: index === 1, color: index === 1 ? COLORS.yellow : item[3], textColor: COLORS.ink, size: 22 });
    });
  }

  renderMatching() {
    this.drawBackground('#12213a', '#334d67');
    this.drawMatchScanner(MAPS[this.selectedMap].accent);
    drawText(this.ctx, '正在寻找旗鼓相当的对手', WIDTH / 2, 210, 38, '#ffffff', 'center', 800);
    drawText(this.ctx, `目标地图 · ${MAPS[this.selectedMap].name}`, WIDTH / 2, 255, 18, MAPS[this.selectedMap].accent, 'center', 800);
    const pulse = 1 + Math.sin(this.platform.now() / 180) * 0.08;
    this.ctx.save();
    this.ctx.translate(WIDTH / 2, 360);
    this.ctx.scale(pulse, pulse);
    this.ctx.beginPath();
    this.ctx.arc(0, 0, 78, 0, Math.PI * 2);
    this.ctx.fillStyle = COLORS.yellow;
    this.ctx.fill();
    drawText(this.ctx, 'VS', 0, 0, 40, COLORS.ink, 'center', 900);
    this.ctx.restore();
    drawText(this.ctx, `${this.matchingTime.toFixed(1)} 秒`, WIDTH / 2, 480, 23, '#cfe0f6', 'center', 600);
    drawText(this.ctx, '5 秒内暂无真人，将自动进入高质量机器人对战', WIDTH / 2, 530, 17, '#9fb8d6', 'center', 500);
    this.button('cancelMatch', '取消匹配', 500, 590, 280, 62, () => this.leaveOnlineRoom(), { size: 22 });
  }

  drawMatchScanner(accent) {
    const time = this.platform.now() / 1000;
    const ctx = this.ctx;
    const scanColor = accent || '#49e6d0';
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1;
    for (let x = 0; x <= WIDTH; x += 80) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= HEIGHT; y += 80) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WIDTH, y);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.12;
    const scanY = (time * 90) % HEIGHT;
    ctx.beginPath();
    ctx.moveTo(0, scanY);
    ctx.lineTo(WIDTH, scanY);
    ctx.strokeStyle = scanColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    const gradient = ctx.createLinearGradient(0, scanY - 40, 0, scanY + 40);
    gradient.addColorStop(0, 'rgba(73, 230, 208, 0)');
    gradient.addColorStop(0.5, 'rgba(73, 230, 208, 0.08)');
    gradient.addColorStop(1, 'rgba(73, 230, 208, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, scanY - 40, WIDTH, 80);
    ctx.restore();
  }



  renderRoom() {
    this.drawBackground('#20375c', '#625072');
    this.topBar('好友房间', () => this.leaveOnlineRoom());
    if (this.shareContext) {
      roundedRect(this.ctx, 280, 96, 720, 38, 19);
      this.ctx.fillStyle = 'rgba(255,210,63,0.14)';
      this.ctx.fill();
      this.ctx.strokeStyle = 'rgba(255,224,102,0.58)';
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
      drawText(
        this.ctx,
        `好友名场面 · ${this.shareContext.moment}`,
        318,
        116,
        16,
        COLORS.yellow,
        'left',
        900
      );
      drawText(
        this.ctx,
        `目标：${this.shareContext.goal}`,
        965,
        116,
        15,
        '#ffffff',
        'right',
        800
      );
    }
    this.panel(180, 135, 920, 430, 0.92);
    drawText(this.ctx, '好友点击分享卡片即可直达，无需输入房间号', WIDTH / 2, 178, 17, '#9ff2d0', 'center', 800);
    drawText(this.ctx, `备用房间号  ${this.room ? this.room.id : '------'}`, WIDTH / 2, 220, 30, COLORS.yellow, 'center', 900);
    const roomMapId = this.room && this.room.state ? this.room.state.mapId : MAPS[this.selectedMap].id;
    const roomMap = MAPS.find((map) => map.id === roomMapId) || MAPS[this.selectedMap];
    const roomBattleMode = this.room && (this.room.battleMode || (this.room.state && this.room.state.battleMode)) || 'standard';
    const matchFormat = this.room && (this.room.matchFormat || (this.room.state && this.room.state.matchFormat)) || 'single';
    const seriesScore = this.room && (this.room.seriesScore || (this.room.state && this.room.state.seriesScore)) || [0, 0];
    drawText(
      this.ctx,
      roomBattleMode === 'fog'
        ? `${roomMap.name} · 浓雾盲射模式 · ${matchFormat === 'bo3' ? '三局两胜' : '速战单局'}`
        : `${roomMap.name} · ${roomMap.previewLabel} · ${matchFormat === 'bo3' ? `三局两胜 ${seriesScore[0]}:${seriesScore[1]}` : '速战单局'}`,
      WIDTH / 2,
      268,
      17,
      roomBattleMode === 'fog' ? '#ffb347' : roomMap.accent,
      'center',
      800
    );
    if (this.shareContext && this.shareContext.source === 'result_revenge') {
      roundedRect(this.ctx, 410, 294, 460, 34, 17);
      this.ctx.fillStyle = 'rgba(64, 195, 151, 0.16)';
      this.ctx.fill();
      this.ctx.strokeStyle = 'rgba(159, 242, 208, 0.7)';
      this.ctx.lineWidth = 1.5;
      this.ctx.stroke();
      drawText(
        this.ctx,
        '完成这局，好友挑战入场奖励 +30 金币',
        WIDTH / 2,
        312,
        16,
        '#9ff2d0',
        'center',
        800
      );
    }
    const players = [
      { x: 365, name: this.storage.profile.nickname, status: '已准备', color: COLORS.green },
      { x: 915, name: this.room && this.room.guestName ? this.room.guestName : '等待好友', status: this.room && this.room.guestName ? '已准备' : '邀请后自动加入', color: COLORS.orange }
    ];
    players.forEach((player) => {
      this.ctx.beginPath();
      this.ctx.arc(player.x, 355, 67, 0, Math.PI * 2);
      this.ctx.fillStyle = player.color;
      this.ctx.fill();
      drawText(this.ctx, player.name.slice(0, 1), player.x, 355, 38, COLORS.ink, 'center', 900);
      drawText(this.ctx, player.name, player.x, 448, 25, '#ffffff', 'center', 800);
      drawText(this.ctx, player.status, player.x, 482, 17, '#bcd2eb', 'center', 500);
    });
    drawText(this.ctx, 'VS', WIDTH / 2, 365, 43, '#ffffff', 'center', 900);
    drawText(this.ctx, '好友真实进房后，双方完成对战可领取挑战奖励', WIDTH / 2, 580, 16, '#dbeafe', 'center', 700);
    this.button('roomInvite', '邀请微信好友 · 领取挑战奖励', 235, 610, 520, 70, () => this.inviteFriend(), {
      color: COLORS.orange,
      textColor: '#ffffff',
      size: 23
    });
    const online = this.room && this.room.online;
    const hasGuest = this.room && this.room.guestName;
    this.button(
      'roomStart',
      online ? (hasGuest ? '准备对战' : '等待好友加入') : (hasGuest ? '开始对战' : '模拟好友加入并开战'),
      785,
      610,
      260,
      70,
      () => {
        if (online) {
          this.readyOnlineRoom();
          return;
        }
        if (this.room && !this.room.guestName) {
          this.room.guestName = '好友挑战者';
          const confirmed = this.storage.confirmInviteJoin(this.room.id);
          if (confirmed) {
            this.analytics.track('invite_join_confirmed', {
              roomId: this.room.id,
              source: confirmed.source,
              simulated: 1
            });
          }
        }
        this.analytics.track('invite_battle_started', {
          roomId: this.room && this.room.id,
          matchFormat: this.friendMatchFormat
        });
        this.startBattle('friend');
      },
      { primary: Boolean(hasGuest), size: 21, disabled: online && !hasGuest }
    );
  }

  ensureBgCache(map) {
    const bgImage = this.assets.mapBackgrounds && this.assets.mapBackgrounds[map.id];
    const imageReady = Boolean(bgImage && bgImage.loaded && !bgImage.failed);
    if (this.bgCache && this.bgCacheMapId === map.id && (this.bgCacheHasAsset || !imageReady)) return;
    const canvas = this.platform.isWechat ? wx.createCanvas() : document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d');
    const illustrated = this.drawBattleBackgroundTo(ctx, map);
    if (!illustrated) this.drawBattleFarLayerStatic(ctx, map);
    this.bgCache = canvas;
    this.bgCacheMapId = map.id;
    this.bgCacheHasAsset = Boolean(illustrated);
  }

  invalidateBgCache() {
    this.bgCache = null;
    this.bgCacheMapId = null;
    this.bgCacheHasAsset = false;
  }

  renderBattleContent() {
    const battle = this.battle;
    const map = battle.map;
    const ctx = this.ctx;
    const shakeX = battle.shake ? (Math.random() - 0.5) * battle.shake : 0;
    const shakeY = battle.shake ? (Math.random() - 0.5) * battle.shake : 0;
    ctx.save();
    ctx.translate(shakeX, shakeY);
    this.ensureBgCache(map);
    ctx.drawImage(this.bgCache, 0, 0);
    this.drawBattleFarLayerAnimated(map);
    this.drawBattleGround(battle);
    this.drawAimPreview(battle);
    this.drawProjectileDangerZones(battle);
    this.drawBattleObstacles(battle);
    this.drawFogOverlay(battle);
    battle.players.forEach((player, index) => {
      ctx.save();
      ctx.globalAlpha = battle.fogOfWarManager.playerAlpha(index, player);
      this.drawPlayer(player, index === battle.turn);
      ctx.restore();
    });
    this.drawBotTelegraph(battle);
    this.drawCraterPressureMarkers(battle);
    this.drawVisibilityRevealEffects(battle);
    if (battle.movementCue) {
      const cueText = battle.movementCue.direction === 'right' ? '声纹：敌人向右移动 →' : '← 声纹：敌人向左移动';
      roundedRect(ctx, WIDTH / 2 - 145, 165, 290, 34, 17);
      ctx.fillStyle = 'rgba(76,28,29,0.82)';
      ctx.fill();
      drawText(ctx, cueText, WIDTH / 2, 182, 15, '#ffd0b2', 'center', 800);
    }
    this.drawProjectiles(battle);
    this.drawEffects(battle);
    this.drawBattleForeground(battle);
    ctx.restore();
    this.drawLastStandOverlay(battle);
    this.drawBattleHud(battle);
    this.drawFinisherOverlay(battle);
    this.drawShareEffects(battle, true);
  }

  renderBattleTutorial() {
    const ctx = this.ctx;
    const stage = this.battle ? this.battle.onboardingStage : 0;
    const copy = stage === 1
      ? '向左下拖动，松手开炮 · 首炮自动校准'
      : stage === 2
        ? '看风向，对手锁定时向左右闪避'
        : stage === 3
          ? '榴弹炸坑，困住对手再补一炮'
          : '拖动瞄准，松手开炮 · 敌方锁定前可闪避';
    ctx.save();
    roundedRect(ctx, 404, 164, 472, 44, 22);
    ctx.fillStyle = 'rgba(8, 21, 38, 0.82)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.9)';
    ctx.stroke();
    ctx.globalAlpha = 0.86 + Math.sin(this.platform.now() / 220) * 0.12;
    drawText(ctx, copy, WIDTH / 2, 186, 17, '#ffffff', 'center', 800);
    ctx.restore();
  }

  drawFinisherOverlay(battle) {
    if (!battle.finisher) return;
    const ctx = this.ctx;
    const maxLife = battle.finisher.maxLife || 1.15;
    const progress = 1 - battle.finisher.life / maxLife;
    const alpha = Math.min(1, battle.finisher.life * 2.4);
    ctx.save();
    ctx.globalAlpha = alpha * 0.68;
    ctx.fillStyle = '#07111f';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = '#020817';
    ctx.fillRect(0, 0, WIDTH, 78 + progress * 22);
    ctx.fillRect(0, HEIGHT - 86 - progress * 18, WIDTH, 120);
    ctx.strokeStyle = battle.finisher.color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(120, 108);
    ctx.lineTo(WIDTH - 120, 78);
    ctx.moveTo(140, HEIGHT - 102);
    ctx.lineTo(WIDTH - 160, HEIGHT - 74);
    ctx.stroke();
    for (let index = 0; index < 12; index += 1) {
      const x = 70 + index * 104 + progress * 90;
      ctx.globalAlpha = alpha * (0.18 + (index % 3) * 0.08);
      ctx.strokeStyle = index % 2 ? '#ffffff' : battle.finisher.color;
      ctx.lineWidth = index % 2 ? 2 : 4;
      ctx.beginPath();
      ctx.moveTo(x, 180 + index % 4 * 48);
      ctx.lineTo(x + 70, 150 + index % 5 * 44);
      ctx.stroke();
    }
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 8;
    ctx.strokeStyle = battle.finisher.color;
    ctx.lineJoin = 'round';
    ctx.strokeText ? ctx.strokeText(battle.finisher.text, WIDTH / 2, 285) : null;
    drawText(ctx, battle.finisher.text, WIDTH / 2, 280, 72, battle.finisher.color, 'center', 900);
    drawText(ctx, battle.finisher.subtitle || '漂亮！这一击值得分享', WIDTH / 2, 342, 24, '#ffffff', 'center', 800);
    roundedRect(ctx, WIDTH / 2 - 118, 382, 236, 46, 23);
    ctx.fillStyle = 'rgba(255,255,255,0.13)';
    ctx.fill();
    ctx.strokeStyle = `${battle.finisher.color}bb`;
    ctx.lineWidth = 2;
    ctx.stroke();
    drawText(ctx, `伤害 ${battle.finisher.damage || 0}`, WIDTH / 2, 410, 23, '#fff2b8', 'center', 900);
    drawText(ctx, '名场面已记录 · 发群挑战好友', WIDTH / 2, HEIGHT - 47, 20, '#dbeafe', 'center', 800);
    ctx.restore();
  }

  drawLastStandOverlay(battle) {
    if (!battle.lastStand || battle.finisher) return;
    const ctx = this.ctx;
    const maxLife = battle.lastStand.maxLife || 1.18;
    const alpha = clamp(battle.lastStand.life / maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha * 0.28;
    const glow = ctx.createRadialGradient(WIDTH / 2, HEIGHT / 2, 180, WIDTH / 2, HEIGHT / 2, 650);
    glow.addColorStop(0, 'rgba(255,80,45,0)');
    glow.addColorStop(0.66, 'rgba(255,80,45,0.12)');
    glow.addColorStop(1, 'rgba(255,32,72,0.48)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.globalAlpha = alpha;
    roundedRect(ctx, WIDTH / 2 - 168, 156, 336, 42, 21);
    ctx.fillStyle = 'rgba(56,13,22,0.82)';
    ctx.fill();
    ctx.strokeStyle = '#ff8a35';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawText(ctx, `濒死压制 · 对手剩 ${battle.lastStand.health}`, WIDTH / 2, 182, 18, '#ffd0a8', 'center', 900);
    ctx.restore();
  }

  drawBattleBackgroundTo(ctx, map) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 600);
    gradient.addColorStop(0, map.skyTop);
    gradient.addColorStop(1, map.skyBottom);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    const bgImage = this.assets.mapBackgrounds && this.assets.mapBackgrounds[map.id];
    if (bgImage && bgImage.loaded && !bgImage.failed) {
      ctx.drawImage(bgImage, 0, 0, WIDTH, HEIGHT);
      const readability = ctx.createLinearGradient(0, 0, 0, 610);
      readability.addColorStop(0, 'rgba(5, 10, 28, 0.2)');
      readability.addColorStop(0.62, 'rgba(5, 10, 28, 0.08)');
      readability.addColorStop(1, 'rgba(5, 10, 28, 0.18)');
      ctx.fillStyle = readability;
      ctx.fillRect(0, 0, WIDTH, 610);
      return true;
    }
    if (map.id === 'rooftop') {
      ctx.save();
      const glow = ctx.createRadialGradient(WIDTH / 2, 220, 20, WIDTH / 2, 220, 420);
      glow.addColorStop(0, 'rgba(74,228,224,0.22)');
      glow.addColorStop(0.56, 'rgba(113,97,242,0.12)');
      glow.addColorStop(1, 'rgba(11,21,60,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, WIDTH, 520);
      ctx.globalAlpha = 0.15;
      ctx.strokeStyle = '#87f5ed';
      ctx.lineWidth = 1;
      for (let x = -140; x < WIDTH + 140; x += 70) {
        ctx.beginPath();
        ctx.moveTo(WIDTH / 2, 360);
        ctx.lineTo(x, 0);
        ctx.stroke();
      }
      for (let y = 75; y < 410; y += 42) {
        ctx.beginPath();
        ctx.ellipse(WIDTH / 2, 360, 520, Math.max(10, 360 - y), 0, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    if (map.id === 'desert') {
      ctx.save();
      const sun = ctx.createRadialGradient(1040, 135, 12, 1040, 135, 115);
      sun.addColorStop(0, '#fff7bd');
      sun.addColorStop(0.45, '#ffd76d');
      sun.addColorStop(1, 'rgba(255,215,109,0)');
      ctx.fillStyle = sun;
      ctx.fillRect(900, 0, 300, 290);
      ctx.restore();
      return;
    }
    if (map.id === 'fogbase') {
      ctx.save();
      const moon = ctx.createRadialGradient(1010, 125, 8, 1010, 125, 125);
      moon.addColorStop(0, 'rgba(255,222,160,0.48)');
      moon.addColorStop(1, 'rgba(255,222,160,0)');
      ctx.fillStyle = moon;
      ctx.fillRect(850, 0, 320, 280);
      ctx.fillStyle = 'rgba(205,222,213,0.18)';
      for (let index = 0; index < 9; index += 1) {
        ctx.beginPath();
        ctx.ellipse(80 + index * 155, 130 + index % 3 * 95, 150, 42, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }
    if (map.id === 'space') {
      ctx.save();
      const nebula = ctx.createRadialGradient(610, 250, 20, 610, 250, 430);
      nebula.addColorStop(0, 'rgba(172,58,255,0.34)');
      nebula.addColorStop(0.5, 'rgba(81,28,167,0.18)');
      nebula.addColorStop(1, 'rgba(20,8,66,0)');
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, WIDTH, 580);
      for (let index = 0; index < 64; index += 1) {
        const x = (index * 193 + 41) % WIDTH;
        const y = 18 + (index * 79) % 485;
        const size = index % 9 === 0 ? 4 : index % 3 + 1;
        ctx.globalAlpha = 0.35 + (index % 4) * 0.15;
        ctx.fillStyle = index % 7 === 0 ? '#ffd770' : index % 3 === 0 ? '#c56cff' : '#ffffff';
        ctx.fillRect(x, y, size, size);
      }
      ctx.restore();
      return;
    }
    if (map.id === 'snow') {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      [
        { y: 142, color: 'rgba(83,244,207,0.18)', bend: 34, width: 42 },
        { y: 202, color: 'rgba(115,145,255,0.15)', bend: 28, width: 34 },
        { y: 96, color: 'rgba(180,113,255,0.12)', bend: 22, width: 26 }
      ].forEach((ribbon, ribbonIndex) => {
        ctx.beginPath();
        for (let x = -80; x <= WIDTH + 80; x += 40) {
          const y = ribbon.y + Math.sin(x / 155 + ribbonIndex * 1.7) * ribbon.bend;
          if (x === -80) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = ribbon.color;
        ctx.lineWidth = ribbon.width;
        ctx.lineCap = 'round';
        ctx.stroke();
      });
      ctx.restore();
      return;
    }
  }

  drawBattleFarLayerStatic(ctx, map) {
    if (map.id === 'rooftop') {
      ctx.save();
      ctx.globalAlpha = 0.32;
      ctx.fillStyle = '#0a1836';
      roundedRect(ctx, 72, 342, 1136, 132, 38);
      ctx.fill();
      ctx.globalAlpha = 0.7;
      roundedRect(ctx, 478, 190, 324, 94, 20);
      ctx.fillStyle = '#101b42';
      ctx.fill();
      ctx.strokeStyle = '#49e6d0';
      ctx.lineWidth = 3;
      ctx.stroke();
      drawText(ctx, '\u5f00\u9614\u7ade\u6280\u573a', WIDTH / 2, 228, 24, '#e9fffd', 'center', 900);
      drawText(ctx, '\u8dd1\u52a8 \u00b7 \u7784\u51c6 \u00b7 \u5f00\u706b', WIDTH / 2, 258, 15, '#85e8e1', 'center', 700);
      [168, 1112].forEach((x) => {
        ctx.globalAlpha = 0.4;
        ctx.fillStyle = '#1f3965';
        roundedRect(ctx, x - 16, 302, 32, 172, 16);
        ctx.fill();
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = '#ffdb62';
        ctx.fillRect(x - 4, 324, 8, 110);
      });
      ctx.restore();
      return;
    }

    if (map.id === 'desert') {
      ctx.save();
      ctx.fillStyle = '#d98b45';
      ctx.beginPath();
      ctx.moveTo(0, 430);
      for (let x = 0; x <= WIDTH; x += 80) ctx.lineTo(x, 390 + Math.sin(x / 160) * 48);
      ctx.lineTo(WIDTH, 580);
      ctx.lineTo(0, 580);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,221,137,0.55)';
      ctx.beginPath();
      ctx.moveTo(0, 485);
      for (let x = 0; x <= WIDTH; x += 70) ctx.lineTo(x, 455 + Math.sin(x / 115 + 1.5) * 30);
      ctx.lineTo(WIDTH, 580);
      ctx.lineTo(0, 580);
      ctx.fill();
      ctx.strokeStyle = '#765533';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(245, 490);
      ctx.lineTo(245, 325);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(245, 328, 46, Math.PI * 0.1, Math.PI * 0.9);
      ctx.stroke();
      ctx.fillStyle = '#8e663d';
      roundedRect(ctx, 930, 445, 150, 67, 15);
      ctx.fill();
      ctx.fillStyle = '#d9b35f';
      ctx.fillRect(965, 420, 75, 28);
      ctx.beginPath();
      ctx.arc(960, 514, 22, 0, Math.PI * 2);
      ctx.arc(1050, 514, 22, 0, Math.PI * 2);
      ctx.fillStyle = '#4a3a2d';
      ctx.fill();
      ctx.restore();
      return;
    }

    if (map.id === 'fogbase') {
      ctx.save();
      ctx.fillStyle = '#263b3c';
      for (let index = 0; index < 9; index += 1) {
        const x = index * 165 - 45;
        const height = 90 + index % 4 * 34;
        ctx.fillRect(x, 520 - height, 110, height);
      }
      ctx.strokeStyle = '#60766f';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(650, 500);
      ctx.lineTo(650, 285);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(650, 300, 62, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (map.id === 'space') {
      ctx.save();
      this.drawSpacePlanet(ctx, 160, 145, 82, '#ff61cf', '#6122c8', -0.28);
      this.drawSpacePlanet(ctx, 1080, 118, 72, '#55d9ff', '#3045bd', 0.2);
      this.drawSpacePlanet(ctx, 1205, 390, 38, '#ff8bb9', '#8c2cba', -0.35);
      ctx.strokeStyle = 'rgba(177,80,255,0.48)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(0, 410);
      ctx.bezierCurveTo(260, 295, 400, 470, 635, 330);
      ctx.bezierCurveTo(870, 190, 1010, 355, 1280, 220);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (map.id === 'snow') {
      ctx.save();
      ctx.globalAlpha = 0.36;
      ctx.fillStyle = '#d6eef5';
      ctx.beginPath();
      ctx.moveTo(0, 445);
      ctx.lineTo(125, 330);
      ctx.lineTo(210, 402);
      ctx.lineTo(350, 285);
      ctx.lineTo(485, 420);
      ctx.lineTo(650, 310);
      ctx.lineTo(790, 418);
      ctx.lineTo(965, 270);
      ctx.lineTo(1120, 405);
      ctx.lineTo(1280, 315);
      ctx.lineTo(1280, 565);
      ctx.lineTo(0, 565);
      ctx.closePath();
      ctx.fill();
      ctx.globalAlpha = 0.24;
      ctx.fillStyle = '#315a79';
      ctx.beginPath();
      ctx.moveTo(0, 470);
      ctx.lineTo(190, 365);
      ctx.lineTo(340, 460);
      ctx.lineTo(540, 350);
      ctx.lineTo(730, 465);
      ctx.lineTo(930, 350);
      ctx.lineTo(1110, 445);
      ctx.lineTo(1280, 375);
      ctx.lineTo(1280, 565);
      ctx.lineTo(0, 565);
      ctx.closePath();
      ctx.fill();
      [
        { x: 290, y: 215, scale: 0.8 },
        { x: 760, y: 245, scale: 1 },
        { x: 1010, y: 180, scale: 0.65 }
      ].forEach((cloud) => {
        ctx.save();
        ctx.translate(cloud.x, cloud.y);
        ctx.scale(cloud.scale, cloud.scale);
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = '#e9f8fb';
        ctx.beginPath();
        ctx.arc(-34, 5, 24, 0, Math.PI * 2);
        ctx.arc(0, -5, 34, 0, Math.PI * 2);
        ctx.arc(38, 7, 25, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      this.drawSnowOutpostDecorTo(ctx);
      ctx.restore();
      return;
    }

    ctx.save();
    for (let index = 0; index < 7; index += 1) {
      const x = 110 + index * 190;
      const y = 135 + (index % 3) * 44;
      ctx.globalAlpha = 0.18;
      ctx.beginPath();
      ctx.arc(x, y, 32, 0, Math.PI * 2);
      ctx.arc(x + 36, y - 10, 42, 0, Math.PI * 2);
      ctx.arc(x + 78, y, 30, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
    ctx.restore();
  }

  drawBattleFarLayerAnimated(map) {
    const ctx = this.ctx;
    const time = this.platform.now();

    if (map.id === 'rooftop') {
      ctx.save();
      for (let index = 0; index < 12; index += 1) {
        const x = 94 + index * 98;
        const pulse = 0.4 + 0.35 * Math.sin(time / 220 + index * 0.7);
        ctx.globalAlpha = pulse;
        ctx.fillStyle = index % 2 ? '#ff7bd5' : '#55d6be';
        roundedRect(ctx, x, 470, 54, 4, 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (map.id === 'desert') {
      ctx.save();
      for (let index = 0; index < 25; index += 1) {
        const x = (index * 83 + time / 18) % WIDTH;
        const y = 170 + (index * 39) % 310;
        ctx.globalAlpha = 0.1 + (index % 4) * 0.05;
        ctx.fillStyle = '#fff0b5';
        ctx.fillRect(x, y, 12 + index % 8, 3);
      }
      ctx.restore();
      return;
    }

    if (map.id === 'fogbase') {
      ctx.save();
      ctx.fillStyle = '#ff9f43';
      for (let index = 0; index < 4; index += 1) {
        ctx.globalAlpha = 0.5 + Math.sin(time / 280 + index) * 0.22;
        ctx.beginPath();
        ctx.arc(170 + index * 315, 458 - index % 2 * 34, 6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    if (map.id === 'space') {
      const asteroidData = [
        [340, 155, 18], [455, 260, 12], [700, 165, 24], [895, 275, 14],
        [1035, 360, 20], [250, 390, 15], [735, 390, 11]
      ];
      asteroidData.forEach(([x, y, radius], index) => {
        const floatY = y + Math.sin(time / 700 + index) * 7;
        this.drawSpaceRock(x, floatY, radius, 0.62);
      });
    }
  }

  drawSnowOutpostDecorTo(ctx) {
    ctx.save();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = '#294966';
    ctx.fillRect(70, 422, 175, 104);
    ctx.fillStyle = '#8fc5d5';
    ctx.fillRect(86, 442, 48, 22);
    ctx.fillRect(151, 442, 48, 22);
    ctx.strokeStyle = '#b7e6ef';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(175, 423);
    ctx.lineTo(175, 342);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(175, 340, 31, Math.PI * 0.08, Math.PI * 0.92);
    ctx.stroke();
    ctx.strokeStyle = '#416985';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(1080, 525);
    ctx.lineTo(1125, 310);
    ctx.lineTo(1170, 525);
    ctx.moveTo(1092, 466);
    ctx.lineTo(1158, 466);
    ctx.moveTo(1105, 405);
    ctx.lineTo(1145, 405);
    ctx.stroke();
    ctx.fillStyle = '#ff7a6b';
    ctx.beginPath();
    ctx.arc(1125, 305, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawSpacePlanet(ctx, x, y, radius, colorA, colorB, rotation) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation || 0);
    ctx.strokeStyle = `${colorA}cc`;
    ctx.lineWidth = Math.max(8, radius * 0.16);
    ctx.beginPath();
    ctx.ellipse(0, 0, radius * 1.65, radius * 0.34, 0, 0, Math.PI * 2);
    ctx.stroke();
    const gradient = ctx.createRadialGradient(-radius * 0.35, -radius * 0.35, 4, 0, 0, radius);
    gradient.addColorStop(0, colorA);
    gradient.addColorStop(1, colorB);
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.65, 0.5, 2.6);
    ctx.stroke();
    ctx.restore();
  }

  drawSpaceRock(x, y, radius, alpha) {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.beginPath();
    for (let index = 0; index < 8; index += 1) {
      const angle = index / 8 * Math.PI * 2;
      const r = radius * (0.76 + (index % 3) * 0.11);
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    const rock = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
    rock.addColorStop(0, '#8b67ad');
    rock.addColorStop(1, '#36294f');
    ctx.fillStyle = rock;
    ctx.fill();
    ctx.strokeStyle = '#b897d2';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = 'rgba(20,12,42,0.38)';
    ctx.beginPath();
    ctx.arc(x - radius * 0.25, y - radius * 0.1, radius * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawBattleGround(battle) {
    const ctx = this.ctx;
    if (battle.map.groundStyle === 'skyBridge') {
      const deckDepth = 42;
      const voidZones = (battle.map.voidZones || []).slice().sort((a, b) => a.x - b.x);
      const segments = [];
      let segmentStart = 0;
      voidZones.forEach((zone) => {
        if (zone.x > segmentStart) segments.push([segmentStart, zone.x]);
        segmentStart = Math.max(segmentStart, zone.x + zone.w);
      });
      if (segmentStart < WIDTH) segments.push([segmentStart, WIDTH]);
      const deck = ctx.createLinearGradient(0, 500, 0, 560);
      deck.addColorStop(0, '#43526f');
      deck.addColorStop(0.16, '#1f2d4b');
      deck.addColorStop(1, 'rgba(9,18,39,0.9)');
      segments.forEach(([start, end]) => {
        ctx.beginPath();
        ctx.moveTo(start, battle.groundY(start));
        for (let x = start; x <= end; x += 12) ctx.lineTo(Math.min(x, end), battle.groundY(Math.min(x, end)));
        ctx.lineTo(end, battle.groundY(end));
        ctx.lineTo(end, battle.groundY(end) + deckDepth);
        for (let x = end; x >= start; x -= 12) ctx.lineTo(Math.max(x, start), battle.groundY(Math.max(x, start)) + deckDepth);
        ctx.closePath();
        ctx.fillStyle = deck;
        ctx.fill();
      });
      ctx.save();
      ctx.globalAlpha = 0.8;
      ctx.strokeStyle = '#63ecff';
      ctx.lineWidth = 4;
      segments.forEach(([start, end]) => {
        ctx.beginPath();
        ctx.moveTo(start, battle.groundY(start) + 2);
        for (let x = start; x <= end; x += 12) ctx.lineTo(Math.min(x, end), battle.groundY(Math.min(x, end)) + 2);
        ctx.lineTo(end, battle.groundY(end) + 2);
        ctx.stroke();
      });
      ctx.globalAlpha = 0.42;
      ctx.strokeStyle = '#ff5da8';
      ctx.lineWidth = 3;
      for (let x = 18; x < WIDTH; x += 74) {
        if (battle.isVoidAt(x) || battle.isVoidAt(Math.min(WIDTH, x + 46))) continue;
        const y = battle.groundY(x) + 25;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(Math.min(WIDTH, x + 46), battle.groundY(Math.min(WIDTH, x + 46)) + 25);
        ctx.stroke();
      }
      ctx.restore();
      this.drawCraterMarks(battle);
      this.drawMapMechanic(battle);
      return;
    }
    ctx.beginPath();
    ctx.moveTo(0, battle.groundY(0));
    for (let x = 0; x <= WIDTH; x += 20) ctx.lineTo(x, battle.groundY(x));
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.lineTo(0, HEIGHT);
    ctx.closePath();
    ctx.fillStyle = battle.map.ground;
    ctx.fill();
    ctx.save();
    ctx.globalAlpha = 0.22;
    if (battle.map.id === 'rooftop') {
      ctx.strokeStyle = '#5f91b7';
      ctx.lineWidth = 2.5;
      for (let x = 20; x < WIDTH; x += 72) {
        ctx.beginPath();
        ctx.moveTo(x, battle.groundY(x) + 12);
        ctx.lineTo(x + 44, battle.groundY(x + 12) + 12);
        ctx.stroke();
      }
    } else if (battle.map.id === 'desert') {
      ctx.strokeStyle = '#ffd47d';
      ctx.lineWidth = 3;
      for (let x = 0; x < WIDTH; x += 90) {
        ctx.beginPath();
        ctx.arc(x, battle.groundY(x) + 18, 42, Math.PI, Math.PI * 2);
        ctx.stroke();
      }
    } else if (battle.map.id === 'space') {
      ctx.strokeStyle = '#8d6bc1';
      ctx.lineWidth = 3;
      for (let x = 0; x < WIDTH; x += 78) {
        ctx.beginPath();
        ctx.moveTo(x, battle.groundY(x) + 12);
        ctx.lineTo(x + 24, battle.groundY(x + 24) + 28);
        ctx.lineTo(x + 52, battle.groundY(x + 52) + 11);
        ctx.stroke();
      }
    } else if (battle.map.id === 'fogbase') {
      ctx.strokeStyle = '#71857c';
      ctx.lineWidth = 3;
      for (let x = 0; x < WIDTH; x += 72) {
        ctx.beginPath();
        ctx.moveTo(x, battle.groundY(x) + 12);
        ctx.lineTo(x + 34, battle.groundY(x + 34) + 18);
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#ffffff';
      for (let x = 0; x < WIDTH; x += 45) {
        ctx.beginPath();
        ctx.arc(x, battle.groundY(x) + 11, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = battle.map.id === 'snow' ? 0.48 : battle.map.id === 'space' ? 0.42 : 0.22;
    ctx.beginPath();
    ctx.moveTo(0, battle.groundY(0) + 12);
    for (let x = 0; x <= WIDTH; x += 24) ctx.lineTo(x, battle.groundY(x) + 12);
    ctx.strokeStyle = battle.map.id === 'snow' ? '#83c9d8' : battle.map.id === 'space' ? '#b86cff' : '#ffffff';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.globalAlpha = 1;
    this.drawCraterMarks(battle);
    if (battle.map.id === 'snow' && battle.map.spawnZones) {
      battle.map.spawnZones.forEach((zone) => {
        ctx.fillStyle = 'rgba(108,189,205,0.28)';
        roundedRect(ctx, zone.x, zone.y - 4, zone.w, 11, 6);
        ctx.fill();
      });
    }
    this.drawMapMechanic(battle);
  }

  drawCraterMarks(battle) {
    const ctx = this.ctx;
    (battle.impactMarks || []).forEach((mark) => {
      if (mark.craterCreated) return;
      const radius = mark.radius || 0;
      if (radius <= 0) return;
      const x = mark.x;
      const y = battle.groundY(x) + 1;
      const fade = clamp(mark.life / (mark.maxLife || mark.life || 1), 0, 1);
      const alpha = Math.min(1, fade * 2.4);
      const age = Math.max(0, (mark.maxLife || mark.life || 0) - mark.life);
      const fresh = clamp(1 - age / 0.72, 0, 1);
      const squash = Math.max(4, mark.depth || radius * 0.18);
      ctx.save();
      if (fresh > 0) {
        ctx.globalAlpha = fresh * 0.7;
        ctx.strokeStyle = mark.color || '#ffd166';
        ctx.lineWidth = 2 + fresh * 4;
        ctx.beginPath();
        ctx.ellipse(
          x,
          y - squash * 0.25,
          radius * (0.82 + (1 - fresh) * 0.32),
          Math.max(5, squash * 0.72),
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }
      ctx.globalAlpha = alpha * 0.86;
      const pit = ctx.createRadialGradient(x, y - squash * 0.4, 1, x, y, radius);
      pit.addColorStop(0, 'rgba(10,9,9,0.92)');
      pit.addColorStop(0.5, 'rgba(43,31,24,0.78)');
      pit.addColorStop(0.82, 'rgba(108,69,39,0.52)');
      pit.addColorStop(1, 'rgba(108,69,39,0)');
      ctx.fillStyle = pit;
      ctx.beginPath();
      ctx.ellipse(x, y, radius, squash, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha * 0.82;
      ctx.fillStyle = 'rgba(12,9,9,0.86)';
      ctx.beginPath();
      ctx.ellipse(x, y + squash * 0.14, radius * 0.48, Math.max(3, squash * 0.56), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = alpha * 0.88;
      ctx.strokeStyle = mark.color || '#ffb347';
      ctx.lineWidth = mark.weaponId === 'sniper' ? 4 : 3.2;
      ctx.beginPath();
      ctx.ellipse(x, y - squash * 0.44, radius * 0.74, Math.max(3, squash * 0.5), 0, Math.PI * 0.08, Math.PI * 0.92);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.56;
      ctx.strokeStyle = 'rgba(255,235,196,0.92)';
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      ctx.ellipse(x, y - squash * 0.3, radius * 0.6, Math.max(3, squash * 0.42), 0, Math.PI * 0.16, Math.PI * 0.84);
      ctx.stroke();

      ctx.globalAlpha = alpha * 0.58;
      ctx.strokeStyle = 'rgba(35,24,19,0.92)';
      ctx.lineWidth = 1.7;
      for (let index = 0; index < 4; index += 1) {
        const side = index % 2 === 0 ? -1 : 1;
        const offset = 0.36 + (index % 2) * 0.22;
        const startX = x + side * radius * offset;
        const startY = y - squash * 0.22;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo(startX + side * radius * 0.16, startY + 4 + (mark.seed + index) % 4);
        ctx.lineTo(startX + side * radius * 0.24, startY + 7 + (mark.seed + index * 3) % 5);
        ctx.stroke();
      }
      drawElementGroundMark(ctx, {
        x,
        y,
        radius: radius * 0.92,
        depth: squash,
        element: mark.element,
        alpha: alpha * 0.96,
        seed: mark.seed
      });
      ctx.restore();
    });

    (battle.craters || []).forEach((crater) => {
      const radius = crater.radius || 0;
      if (radius <= 0) return;
      const x = crater.x;
      const y = battle.groundY(x);
      const depth = crater.depth || 0;
      const rim = crater.rim || Math.max(8, radius * 0.2);
      const scorch = crater.scorch || radius * 0.66;
      const fresh = crater.flashLife && crater.maxFlashLife
        ? clamp(crater.flashLife / crater.maxFlashLife, 0, 1)
        : 0;
      ctx.save();
      ctx.globalAlpha = 0.82;
      const shadow = ctx.createRadialGradient(x, y - depth * 0.22, 2, x, y, scorch);
      shadow.addColorStop(0, 'rgba(16,12,10,0.82)');
      shadow.addColorStop(0.55, 'rgba(45,32,24,0.56)');
      shadow.addColorStop(1, 'rgba(45,32,24,0)');
      ctx.fillStyle = shadow;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, scorch, Math.max(8, depth * 0.42), 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 0.7;
      ctx.strokeStyle = crater.weaponId === 'rocket' ? '#f7a13a' : '#d6a35e';
      ctx.lineWidth = Math.max(4, rim * 0.34);
      ctx.beginPath();
      ctx.ellipse(x, y - depth * 0.28, radius * 0.76, Math.max(8, depth * 0.38), 0, Math.PI * 0.06, Math.PI * 0.94);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(34,24,18,0.62)';
      ctx.lineWidth = Math.max(2, rim * 0.16);
      ctx.beginPath();
      ctx.ellipse(x, y - depth * 0.12, radius * 0.66, Math.max(6, depth * 0.28), 0, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();

      ctx.globalAlpha = 0.46;
      ctx.strokeStyle = 'rgba(38,27,20,0.78)';
      ctx.lineWidth = 2;
      for (let index = 0; index < 6; index += 1) {
        const side = index % 2 === 0 ? -1 : 1;
        const spread = 0.28 + (index % 3) * 0.19;
        const startX = x + side * radius * spread;
        const startY = y - depth * (0.17 + (index % 2) * 0.05);
        const endX = startX + side * radius * (0.12 + index * 0.012);
        const endY = startY + 5 + (index % 3) * 5;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.lineTo((startX + endX) / 2, startY + 4);
        ctx.lineTo(endX, endY);
        ctx.stroke();
      }

      drawElementGroundMark(ctx, {
        x,
        y: y - depth * 0.12,
        radius: radius * 0.84,
        depth: Math.max(8, depth * 0.48),
        element: crater.element,
        alpha: 0.76,
        seed: Math.abs(Math.round(x * 11 + radius * 5)) % 997
      });

      if (fresh > 0) {
        ctx.globalAlpha = fresh * 0.66;
        ctx.strokeStyle = crater.color || '#ffd166';
        ctx.lineWidth = 3 + fresh * 4;
        ctx.beginPath();
        ctx.ellipse(x, y - depth * 0.18, radius * (0.82 + (1 - fresh) * 0.16), Math.max(9, depth * 0.42), 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = fresh * 0.22;
        ctx.fillStyle = crater.color || '#ffd166';
        ctx.beginPath();
        ctx.ellipse(x, y - depth * 0.2, radius * 0.8, Math.max(8, depth * 0.36), 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });
  }

  drawMapMechanic(battle) {
    const mechanic = battle.map.mechanic || {};
    const ctx = this.ctx;
    if (mechanic.type === 'spring') {
      (mechanic.zones || []).forEach((zone) => {
        const y = battle.groundY(zone.x + zone.w / 2);
        ctx.save();
        ctx.strokeStyle = '#ffde66';
        ctx.lineWidth = 5;
        for (let x = zone.x + 12; x < zone.x + zone.w - 12; x += 18) {
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x + 8, y - 13);
          ctx.lineTo(x + 16, y);
          ctx.stroke();
        }
        roundedRect(ctx, zone.x, y - 5, zone.w, 10, 5);
        ctx.fillStyle = '#49e6d0';
        ctx.fill();
        ctx.restore();
      });
    } else if (mechanic.type === 'iceSlide') {
      (mechanic.zones || []).forEach((zone) => {
        const y = battle.groundY(zone.x + zone.w / 2);
        const ice = ctx.createLinearGradient(zone.x, y - 8, zone.x + zone.w, y + 8);
        ice.addColorStop(0, 'rgba(103,229,255,0.18)');
        ice.addColorStop(0.5, 'rgba(220,252,255,0.82)');
        ice.addColorStop(1, 'rgba(103,229,255,0.18)');
        roundedRect(ctx, zone.x, y - 7, zone.w, 14, 7);
        ctx.fillStyle = ice;
        ctx.fill();
      });
    } else if (mechanic.type === 'lowGravity') {
      ctx.save();
      ctx.globalAlpha = 0.68;
      ctx.strokeStyle = '#c56cff';
      ctx.lineWidth = 3;
      for (let index = 0; index < 7; index += 1) {
        const x = 110 + index * 180;
        const y = battle.groundY(x) - 8;
        ctx.beginPath();
        ctx.arc(x, y, 9, Math.PI, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y - 18);
        ctx.lineTo(x, y - 7);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  drawBattleObstacles(battle) {
    battle.obstacles.forEach((item) => {
      if (item.hp <= 0 || item.destroyed) {
        this.drawDestroyedObstacle(item);
        return;
      }
      const ctx = this.ctx;
      const pulse = item.hitShake || 0;
      const seed = item.id ? item.id.length * 1.7 : 1;
      const offsetX = pulse ? Math.sin(this.platform.now() / 22 + seed) * pulse : 0;
      ctx.save();
      ctx.translate(offsetX, 0);
      if (item.type === 'ice') this.drawIceObstacle(item);
      else if (item.type === 'metalCrate') this.drawMetalCrate(item);
      else if (item.type === 'woodCrate') this.drawWoodCrate(item);
      else if (item.type === 'toyBlock') this.drawToyBlock(item);
      else if (item.type === 'neonSign') this.drawNeonSign(item);
      else if (item.type === 'springCore') this.drawSpringCore(item);
      else if (item.type === 'sandFort') this.drawSandFort(item);
      else if (item.type === 'supplyCrate') this.drawSupplyCrate(item);
      else if (item.type === 'explosiveBarrel') this.drawExplosiveBarrel(item);
      else if (item.type === 'asteroidRock' || item.type === 'floatingRock') this.drawAsteroidObstacle(item);
      else if (item.type === 'energyCrate') this.drawEnergyCrate(item);
      else if (item.type === 'spaceCannon') this.drawSpaceCannonWreck(item);
      else if (item.type === 'fogBarrier') this.drawFogBarrier(item);
      else if (item.type === 'brokenRadar') this.drawBrokenRadar(item);
      else {
        roundedRect(ctx, item.x, item.y, item.w, item.h, 8);
        ctx.fillStyle = item.type === 'barrel' ? '#d45535' : '#69513c';
        ctx.fill();
      }
      this.drawObstacleCracks(item);
      if (item.hitFlash > 0) {
        ctx.globalAlpha = item.hitFlash / 0.24 * 0.55;
        roundedRect(ctx, item.x, item.y, item.w, item.h, 8);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
      ctx.restore();
      this.drawObstacleHealth(item, offsetX);
    });
  }

  drawDestroyedObstacle(item) {
    const ctx = this.ctx;
    const isIce = item.type === 'ice';
    const isMetal = ['metalCrate', 'supplyCrate', 'energyCrate', 'explosiveBarrel'].includes(item.type);
    const color = isIce ? '#8ddce8' : isMetal ? '#7896a7' : '#a66b3c';
    const accent = isIce ? '#e8fbff' : isMetal ? '#d1e2e8' : '#e8b36f';
    const baseY = item.y + item.h - 3;
    const seed = item.id ? item.id.length : 3;
    ctx.save();
    ctx.globalAlpha = 0.56;
    ctx.fillStyle = 'rgba(8,18,31,0.42)';
    ctx.beginPath();
    ctx.ellipse(item.x + item.w / 2, baseY + 4, item.w * 0.58, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 0.72;
    for (let index = 0; index < 5; index += 1) {
      const width = 8 + (index * 7 + seed) % 12;
      const height = 5 + (index * 5 + seed) % 10;
      const x = item.x + 5 + (index * 19 + seed * 3) % Math.max(12, item.w - width - 8);
      const y = baseY - height + (index % 2) * 3;
      ctx.save();
      ctx.translate(x + width / 2, y + height / 2);
      ctx.rotate((index - 2) * 0.18);
      ctx.fillStyle = index % 2 ? color : accent;
      ctx.fillRect(-width / 2, -height / 2, width, height);
      ctx.restore();
    }
    ctx.globalAlpha = 0.68;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(item.x + item.w * 0.22, baseY - 4);
    ctx.lineTo(item.x + item.w * 0.42, baseY - 12);
    ctx.lineTo(item.x + item.w * 0.64, baseY - 5);
    ctx.lineTo(item.x + item.w * 0.8, baseY - 15);
    ctx.stroke();
    ctx.restore();
  }

  drawIceObstacle(item) {
    const ctx = this.ctx;
    const gradient = ctx.createLinearGradient(item.x, item.y, item.x + item.w, item.y + item.h);
    gradient.addColorStop(0, '#e9fcff');
    gradient.addColorStop(0.48, '#91dce8');
    gradient.addColorStop(1, '#55afc4');
    ctx.beginPath();
    ctx.moveTo(item.x + item.w * 0.16, item.y);
    ctx.lineTo(item.x + item.w * 0.8, item.y + 3);
    ctx.lineTo(item.x + item.w, item.y + item.h * 0.35);
    ctx.lineTo(item.x + item.w * 0.86, item.y + item.h);
    ctx.lineTo(item.x + item.w * 0.12, item.y + item.h);
    ctx.lineTo(item.x, item.y + item.h * 0.28);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.strokeStyle = '#d9f9ff';
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  drawMetalCrate(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 7);
    ctx.fillStyle = '#496b7d';
    ctx.fill();
    ctx.strokeStyle = '#b3d3df';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#28495d';
    ctx.fillRect(item.x + 9, item.y + 10, item.w - 18, item.h - 20);
    ctx.strokeStyle = '#f4c95d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(item.x + 12, item.y + item.h - 12);
    ctx.lineTo(item.x + item.w - 12, item.y + 12);
    ctx.stroke();
  }

  drawWoodCrate(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 5);
    ctx.fillStyle = '#b8783f';
    ctx.fill();
    ctx.strokeStyle = '#704429';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.strokeStyle = '#e2a866';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(item.x + 8, item.y + 8);
    ctx.lineTo(item.x + item.w - 8, item.y + item.h - 8);
    ctx.moveTo(item.x + item.w - 8, item.y + 8);
    ctx.lineTo(item.x + 8, item.y + item.h - 8);
    ctx.stroke();
  }

  drawToyBlock(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 9);
    const gradient = ctx.createLinearGradient(item.x, item.y, item.x, item.y + item.h);
    gradient.addColorStop(0, '#5ce6d1');
    gradient.addColorStop(1, '#247d9b');
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.strokeStyle = '#b9fff4';
    ctx.lineWidth = 3;
    ctx.stroke();
    for (let x = item.x + 13; x < item.x + item.w - 8; x += 22) {
      ctx.beginPath();
      ctx.arc(x, item.y + 11, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffe066';
      ctx.fill();
    }
  }

  drawNeonSign(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 12);
    ctx.fillStyle = '#151d3d';
    ctx.fill();
    ctx.shadowColor = '#ff7bd5';
    ctx.shadowBlur = 16;
    ctx.strokeStyle = '#ff7bd5';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.shadowBlur = 0;
    drawText(ctx, 'BOOM', item.x + item.w / 2, item.y + item.h / 2 - 8, 18, '#ffe066', 'center', 900);
    drawText(ctx, '炮战', item.x + item.w / 2, item.y + item.h / 2 + 18, 14, '#72f1ff', 'center', 800);
  }

  drawSpringCore(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y + 18, item.w, item.h - 18, 12);
    ctx.fillStyle = '#35476e';
    ctx.fill();
    ctx.strokeStyle = '#ffe066';
    ctx.lineWidth = 4;
    ctx.beginPath();
    for (let y = item.y + 5; y < item.y + item.h - 8; y += 12) {
      ctx.moveTo(item.x + 12, y);
      ctx.lineTo(item.x + item.w - 12, y + 7);
    }
    ctx.stroke();
  }

  drawSandFort(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y + 10, item.w, item.h - 10, 12);
    ctx.fillStyle = '#d79a4e';
    ctx.fill();
    ctx.strokeStyle = '#ffe09a';
    ctx.lineWidth = 3;
    ctx.stroke();
    const brickW = Math.max(18, item.w / 3);
    for (let row = 0; row < 2; row += 1) {
      for (let x = item.x + (row ? brickW / 2 : 0); x < item.x + item.w; x += brickW) {
        ctx.strokeRect(x, item.y + 13 + row * 18, brickW, 18);
      }
    }
  }

  drawSupplyCrate(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 8);
    ctx.fillStyle = '#6d7652';
    ctx.fill();
    ctx.strokeStyle = '#d9d57a';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#f6df62';
    ctx.fillRect(item.x + item.w / 2 - 4, item.y + 10, 8, item.h - 20);
    ctx.fillRect(item.x + 10, item.y + item.h / 2 - 4, item.w - 20, 8);
  }

  drawExplosiveBarrel(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 12);
    ctx.fillStyle = '#e6503f';
    ctx.fill();
    ctx.strokeStyle = '#7d2929';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#ffd85a';
    ctx.fillRect(item.x + 4, item.y + 17, item.w - 8, 12);
    drawText(ctx, '!', item.x + item.w / 2, item.y + item.h / 2 + 1, 24, '#55251f', 'center', 900);
  }

  drawAsteroidObstacle(item) {
    this.drawSpaceRock(item.x + item.w / 2, item.y + item.h / 2, Math.min(item.w, item.h) * 0.52, 1);
    if (item.type === 'floatingRock') {
      this.ctx.fillStyle = '#382759';
      roundedRect(this.ctx, item.x + 8, item.y + item.h * 0.42, item.w - 16, item.h * 0.5, 14);
      this.ctx.fill();
      this.ctx.strokeStyle = '#9a70c7';
      this.ctx.lineWidth = 3;
      this.ctx.stroke();
    }
  }

  drawEnergyCrate(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 12);
    ctx.fillStyle = '#302557';
    ctx.fill();
    ctx.shadowColor = '#c65cff';
    ctx.shadowBlur = 14;
    ctx.strokeStyle = '#c65cff';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.moveTo(item.x + item.w / 2, item.y + 9);
    ctx.lineTo(item.x + item.w / 2 - 10, item.y + 26);
    ctx.lineTo(item.x + item.w / 2 + 3, item.y + 26);
    ctx.lineTo(item.x + item.w / 2 - 4, item.y + item.h - 8);
    ctx.lineTo(item.x + item.w / 2 + 15, item.y + 22);
    ctx.lineTo(item.x + item.w / 2 + 2, item.y + 22);
    ctx.closePath();
    ctx.fillStyle = '#f2c6ff';
    ctx.fill();
  }

  drawSpaceCannonWreck(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y + 22, item.w, item.h - 22, 13);
    ctx.fillStyle = '#44365f';
    ctx.fill();
    ctx.strokeStyle = '#a579d0';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.save();
    ctx.translate(item.x + item.w * 0.52, item.y + 25);
    ctx.rotate(-0.25);
    roundedRect(ctx, 0, -8, item.w * 0.72, 16, 7);
    ctx.fillStyle = '#6c4b8e';
    ctx.fill();
    ctx.fillStyle = '#c55cff';
    ctx.fillRect(item.w * 0.58, -5, 13, 10);
    ctx.restore();
  }

  drawFogBarrier(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x, item.y, item.w, item.h, 9);
    ctx.fillStyle = '#64736d';
    ctx.fill();
    ctx.strokeStyle = '#9eada6';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = '#ffb347';
    for (let x = item.x + 8; x < item.x + item.w - 8; x += 24) {
      ctx.save();
      ctx.translate(x, item.y + item.h / 2);
      ctx.rotate(-0.55);
      ctx.fillRect(-3, -20, 7, 40);
      ctx.restore();
    }
  }

  drawBrokenRadar(item) {
    const ctx = this.ctx;
    roundedRect(ctx, item.x + 18, item.y + 48, item.w - 36, item.h - 48, 8);
    ctx.fillStyle = '#435953';
    ctx.fill();
    ctx.strokeStyle = '#97aaa2';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(item.x + item.w / 2, item.y + 54);
    ctx.lineTo(item.x + item.w / 2, item.y + 20);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(item.x + item.w / 2, item.y + 22, 28, Math.PI * 1.05, Math.PI * 1.9);
    ctx.stroke();
    ctx.fillStyle = '#ff9f43';
    ctx.beginPath();
    ctx.arc(item.x + item.w / 2, item.y + 20, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  drawObstacleCracks(item) {
    if (!item.crackLevel) return;
    const ctx = this.ctx;
    ctx.strokeStyle = item.type === 'ice' ? '#397e99' : '#26384a';
    ctx.lineWidth = 1.5 + item.crackLevel * 0.45;
    for (let index = 0; index < item.crackLevel; index += 1) {
      const startX = item.x + item.w * (0.3 + index * 0.18);
      const startY = item.y + item.h * 0.2;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(startX - 7, startY + item.h * 0.22);
      ctx.lineTo(startX + 5, startY + item.h * 0.4);
      ctx.lineTo(startX - 3, startY + item.h * 0.62);
      ctx.stroke();
    }
  }

  drawObstacleHealth(item, offsetX) {
    const ctx = this.ctx;
    const ratio = clamp(item.hp / item.maxHp, 0, 1);
    const x = item.x + offsetX;
    const y = item.y - 12;
    ctx.fillStyle = 'rgba(9,24,42,0.72)';
    roundedRect(ctx, x, y, item.w, 6, 3);
    ctx.fill();
    ctx.fillStyle = ratio > 0.55 ? COLORS.green : ratio > 0.25 ? COLORS.yellow : COLORS.red;
    roundedRect(ctx, x, y, item.w * ratio, 6, 3);
    ctx.fill();
  }

  resolveBattleCharacter(player) {
    return getBattleCharacterForPlayer(player, this.storage.profile);
  }

  drawPlayer(player, active) {
    const ctx = this.ctx;
    const walking = player.walkTime > 0;
    const movementDrift = this.battle && this.battle.map ? this.battle.map.movementDrift || 1 : 1;
    const walkCycle = walking ? Math.sin(this.platform.now() / (52 * movementDrift)) : 0;
    const bodyBob = walking ? Math.abs(walkCycle) * -0.35 : 0;
    const aimRadians = (player.aimAngle || 45) * Math.PI / 180;
    const isDead = player.health <= 0;
    const deathElapsed = isDead ? (Date.now() - (player.deathTime || Date.now())) : 0;
    const DEATH_ANIM_DURATION = 1200;

    ctx.save();
    ctx.translate(player.x + player.hitOffset, player.y + bodyBob);

    if (!isDead) {
      const isAlly = player.id === 'player';
      const teamColor = isAlly ? '#49e6d0' : '#ff7b54';
      ctx.save();
      ctx.globalAlpha = active ? 0.34 : 0.22;
      ctx.fillStyle = teamColor;
      ctx.beginPath();
      ctx.ellipse(0, 10, active ? 58 : 48, active ? 16 : 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = active ? 0.92 : 0.68;
      ctx.strokeStyle = teamColor;
      ctx.lineWidth = active ? 3 : 2;
      ctx.beginPath();
      ctx.ellipse(0, 10, active ? 62 : 52, active ? 20 : 16, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 活跃指示器
    if (active && !isDead) {
      const charge = this.battle && this.battle.dragging && this.battle.chargeRatio
        ? this.battle.chargeRatio()
        : 0;
      ctx.globalAlpha = 0.12 + Math.sin(this.platform.now() / 150) * 0.03 + charge * 0.1;
      ctx.beginPath();
      ctx.ellipse(0, 8, 54 + charge * 18, 14 + charge * 4, 0, 0, Math.PI * 2);
      ctx.fillStyle = COLORS.yellow;
      ctx.fill();
      if (charge > 0.72) {
        ctx.globalAlpha = 0.28 + Math.sin(this.platform.now() / 80) * 0.08;
        ctx.strokeStyle = COLORS.yellow;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 8, 68 + charge * 14, 20 + charge * 4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // 待机呼吸动画
    const idleBob = (walking || isDead) ? 0 : Math.sin(this.platform.now() / 800) * 1.5;

    const elementCharacter = this.resolveBattleCharacter(player);
    const characterImage = this.assets.elementCharacters &&
      this.assets.elementCharacters[elementCharacter.id];

    // 表情
    const expression = isDead ? 'dead' :
      player.hitFlash > 0 ? 'hurt' :
      (this.battle && this.battle.phase === 'finished' && player.health > 0) ? 'victory' :
      active ? 'aim' : 'normal';

    if (characterImage && characterImage.loaded && !characterImage.failed) {
      const deathProgress = isDead ? Math.min(1, deathElapsed / DEATH_ANIM_DURATION) : 0;
      ctx.save();
      ctx.translate(0, idleBob);
      if (deathProgress > 0) {
        ctx.rotate(deathProgress * Math.PI / 2 * (player.facing < 0 ? -1 : 1));
        ctx.globalAlpha = Math.max(0.25, 1 - deathProgress * 0.58);
      } else if (player.recoil > 0) {
        ctx.rotate((player.recoil || 0) * (player.facing < 0 ? -1 : 1) * 0.06);
      }
      if (player.facing < 0) ctx.scale(-1, 1);
      this.drawBattleCharacter(ctx, characterImage, {
        size: 122,
        walkCycle,
        walking,
        accent: elementCharacter.color
      });
      ctx.restore();
    } else {
      const fallbackCharacter = elementCharacter.id === 'fire'
        ? 'spark'
        : elementCharacter.id === 'wood'
          ? 'emerald'
          : elementCharacter.id === 'metal' || elementCharacter.id === 'earth'
            ? 'iron'
            : 'frost';
      drawCharacter(ctx, fallbackCharacter, 0, 0, 80, 130, {
        flip: player.facing < 0,
        expression,
        recoil: player.recoil || 0,
        deathProgress: isDead ? Math.min(1, deathElapsed / DEATH_ANIM_DURATION) : 0,
        idleBob
      });
    }

    // 受伤闪白
    if (player.hitFlash > 0) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(0.72, player.hitFlash * 2.1);
      ctx.beginPath();
      ctx.ellipse(0, -48, 54, 36, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
    ctx.restore();
  }

  drawBattleCharacter(ctx, image, options) {
    const size = options.size;
    ctx.save();
    if (options.walking) {
      const step = options.walkCycle * 6;
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = options.accent;
      ctx.beginPath();
      ctx.ellipse(-18 + step, -2, 13, 3.5, 0, 0, Math.PI * 2);
      ctx.ellipse(18 - step, -2, 13, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#d9c49c';
      ctx.beginPath();
      ctx.arc(-25 + step * 1.5, -4, 4, 0, Math.PI * 2);
      ctx.arc(25 - step * 1.5, -4, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.shadowColor = options.accent;
    ctx.shadowBlur = options.walking ? 7 : 4;
    ctx.drawImage(image, -size / 2, -size, size, size);
    ctx.restore();
  }

  drawCraterPressureMarkers(battle) {
    if (!battle || typeof battle.getCraterPressure !== 'function') return;
    const ctx = this.ctx;
    battle.players.forEach((player, index) => {
      if (player.health <= 0) return;
      const pressure = battle.getCraterPressure(index);
      if (!pressure) return;
      const visibility = battle.fogOfWarManager
        ? battle.fogOfWarManager.playerAlpha(index, player)
        : 1;
      if (visibility <= 0.05) return;
      const label = index === 0 ? '陷入弹坑 · 移动受限' : '困在弹坑 · 移动受限';
      const width = index === 0 ? 162 : 166;
      const x = player.x - width / 2;
      const y = player.y - 178;
      ctx.save();
      ctx.globalAlpha = visibility;
      roundedRect(ctx, x, y, width, 27, 14);
      ctx.fillStyle = 'rgba(95, 48, 21, 0.84)';
      ctx.fill();
      ctx.strokeStyle = pressure.color || '#f7a13a';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawText(ctx, label, player.x, y + 14, 13, '#fff1c2', 'center', 800);
      ctx.restore();
    });
  }

  drawBotTelegraph(battle) {
    const telegraph = battle.botTelegraph;
    if (!telegraph || battle.phase !== 'aim' || battle.turn !== 1) return;
    const ctx = this.ctx;
    const target = battle.players[0];
    const opponent = battle.players[1];
    const weapon = WEAPONS[telegraph.weaponId] || WEAPONS.pistol;
    const pulse = 0.58 + Math.sin(this.platform.now() / 105) * 0.18;
    const remaining = Math.max(0, Math.ceil((battle.dodgeState && battle.dodgeState.remaining) || 0));
    const panelWidth = 194;
    const panelX = clamp(opponent.x - panelWidth / 2, 18, WIDTH - panelWidth - 18);
    const panelY = Math.max(178, opponent.y - 210);

    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.strokeStyle = '#ff6b54';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.arc(target.x, target.y - 66, 48 + pulse * 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.35 + pulse * 0.3;
    ctx.strokeStyle = weapon.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(opponent.x + opponent.facing * 42, opponent.y - 86);
    ctx.lineTo(target.x, target.y - 66);
    ctx.stroke();
    ctx.globalAlpha = 1;
    roundedRect(ctx, panelX, panelY, panelWidth, 58, 14);
    ctx.fillStyle = 'rgba(83, 30, 38, 0.92)';
    ctx.fill();
    ctx.strokeStyle = weapon.color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = '#ff6b54';
    ctx.beginPath();
    ctx.arc(panelX + 22, panelY + 29, 11, 0, Math.PI * 2);
    ctx.fill();
    drawText(ctx, '!', panelX + 22, panelY + 34, 17, '#ffffff', 'center', 900);
    drawText(ctx, `对手锁定 · ${weapon.name}`, panelX + 40, panelY + 24, 15, '#fff1d6', 'left', 900);
    drawText(ctx, `紧急侧移 ${remaining} 点`, panelX + 40, panelY + 45, 13, '#ffd0b2', 'left', 800);
    ctx.restore();
  }

  drawWeapon(ctx, weaponId, x, y, scale) {
    const weapon = WEAPONS[weaponId] || WEAPONS.pistol;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale || 1, scale || 1);
    this.drawWeaponCore(ctx, weaponId, 0, 0, 1);
    ctx.restore();
  }

  drawWeaponCore(ctx, weaponId, x, y, scale) {
    const weapon = WEAPONS[weaponId] || WEAPONS.pistol;
    ctx.save();
    if (x !== 0 || y !== 0) ctx.translate(x, y);
    if (scale !== 1) ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.shadowColor = weapon.color;
    ctx.shadowBlur = 8;

    // Every weapon is a toy cannon; the silhouette communicates its role.
    ctx.fillStyle = '#172a46';
    ctx.beginPath();
    ctx.arc(13, 26, 11, 0, Math.PI * 2);
    ctx.arc(43, 26, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#91abc4';
    ctx.beginPath();
    ctx.arc(13, 26, 5, 0, Math.PI * 2);
    ctx.arc(43, 26, 5, 0, Math.PI * 2);
    ctx.fill();

    if (weaponId === 'pistol') {
      roundedRect(ctx, -4, 5, 58, 22, 10);
      ctx.fillStyle = '#426486';
      ctx.fill();
      roundedRect(ctx, 34, 8, 38, 13, 6);
      ctx.fillStyle = weapon.color;
      ctx.fill();
      ctx.fillStyle = '#17324f';
      ctx.fillRect(68, 11, 13, 7);
    } else if (weaponId === 'rifle') {
      roundedRect(ctx, -5, 1, 62, 27, 10);
      ctx.fillStyle = '#355876';
      ctx.fill();
      [-7, 2, 11].forEach((offset) => {
        roundedRect(ctx, 39, 5 + offset / 2, 52, 7, 3);
        ctx.fillStyle = weapon.color;
        ctx.fill();
      });
      ctx.fillStyle = '#17324f';
      ctx.fillRect(88, 7, 13, 15);
    } else if (weaponId === 'sniper') {
      roundedRect(ctx, -8, 6, 72, 18, 8);
      ctx.fillStyle = '#324c70';
      ctx.fill();
      roundedRect(ctx, 48, 9, 73, 9, 4);
      ctx.fillStyle = weapon.color;
      ctx.fill();
      ctx.fillStyle = '#d9fbff';
      ctx.fillRect(78, 11, 39, 4);
      ctx.beginPath();
      ctx.arc(30, 3, 10, 0, Math.PI * 2);
      ctx.fillStyle = '#75e8ff';
      ctx.fill();
    } else if (weaponId === 'grenade') {
      roundedRect(ctx, -7, 2, 65, 29, 12);
      ctx.fillStyle = '#455566';
      ctx.fill();
      ctx.save();
      ctx.translate(39, 7);
      ctx.rotate(-0.35);
      roundedRect(ctx, 0, -5, 50, 22, 9);
      ctx.fillStyle = weapon.color;
      ctx.fill();
      ctx.fillStyle = '#26394d';
      ctx.fillRect(43, -2, 15, 15);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(10, 8, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd761';
      ctx.fill();
    } else {
      roundedRect(ctx, -10, -2, 74, 35, 14);
      ctx.fillStyle = '#34495f';
      ctx.fill();
      [0, 1].forEach((row) => {
        [0, 1, 2].forEach((column) => {
          roundedRect(ctx, 45 + column * 22, 1 + row * 14, 26, 11, 5);
          ctx.fillStyle = column === 2 ? '#ffdd66' : weapon.color;
          ctx.fill();
        });
      });
      ctx.fillStyle = '#172a46';
      ctx.fillRect(108, 4, 14, 21);
    }

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(3, 1);
    ctx.lineTo(35, 1);
    ctx.stroke();
    ctx.restore();
  }

  weaponButton(id, weaponId, x, y, w, h, action, options) {
    const settings = options || {};
    const weapon = WEAPONS[weaponId];
    this.addButton(id, '', x, y, w, h, action, settings);
    this.ctx.save();
    this.ctx.globalAlpha = settings.disabled ? 0.38 : 1;
    roundedRect(this.ctx, x, y, w, h, 14);
    const cardGradient = this.ctx.createLinearGradient(x, y, x, y + h);
    if (settings.selected) {
      cardGradient.addColorStop(0, '#fff7cf');
      cardGradient.addColorStop(1, weapon.color);
    } else {
      cardGradient.addColorStop(0, 'rgba(73,103,139,0.58)');
      cardGradient.addColorStop(1, 'rgba(22,39,64,0.92)');
    }
    this.ctx.fillStyle = cardGradient;
    this.ctx.fill();
    this.ctx.lineWidth = settings.selected ? 3 : 1;
    this.ctx.strokeStyle = settings.selected ? '#ffffff' : 'rgba(180,211,241,0.2)';
    this.ctx.stroke();
    if (settings.selected) {
      this.ctx.shadowColor = weapon.color;
      this.ctx.shadowBlur = 16;
      this.ctx.stroke();
      this.ctx.shadowBlur = 0;
    }
    const elementId = weapon.element;
    const elementFx = getElementEffect(elementId);
    const projectileImage = elementFx && this.assets.projectileSprites &&
      this.assets.projectileSprites[elementFx.id];
    if (projectileImage && projectileImage.loaded && !projectileImage.failed) {
      const sourceWidth = projectileImage.naturalWidth || projectileImage.width || 82;
      const sourceHeight = projectileImage.naturalHeight || projectileImage.height || 48;
      const maxWidth = settings.selected ? 64 : 58;
      const maxHeight = settings.selected ? 45 : 40;
      const iconScale = Math.min(maxWidth / sourceWidth, maxHeight / sourceHeight);
      const iconWidth = sourceWidth * iconScale;
      const iconHeight = sourceHeight * iconScale;
      this.ctx.save();
      this.ctx.shadowColor = elementFx.primary;
      this.ctx.shadowBlur = settings.selected ? 10 : 4;
      this.ctx.drawImage(
        projectileImage,
        x + (w - iconWidth) / 2,
        y + 10 + (maxHeight - iconHeight) / 2,
        iconWidth,
        iconHeight
      );
      this.ctx.restore();
    } else {
      this.drawWeapon(
        this.ctx,
        weaponId,
        x + w / 2 - 22,
        y + h / 2 - 9,
        weaponId === 'rocket' ? 0.48 : 0.52
      );
    }
    if (Number.isFinite(settings.ammo)) {
      const ammo = Math.max(0, Math.floor(settings.ammo));
      const badgeText = ammo > 0 ? `×${ammo}` : '空';
      const badgeWidth = ammo > 0 ? 24 : 20;
      roundedRect(this.ctx, x + w - badgeWidth - 5, y + 5, badgeWidth, 17, 8);
      this.ctx.fillStyle = ammo > 0 ? 'rgba(98,34,22,0.92)' : 'rgba(61,75,94,0.92)';
      this.ctx.fill();
      this.ctx.strokeStyle = ammo > 0 ? '#ffcf63' : 'rgba(214,228,244,0.45)';
      this.ctx.lineWidth = 1;
      this.ctx.stroke();
      drawText(this.ctx, badgeText, x + w - badgeWidth / 2 - 5, y + 17, 10, '#ffffff', 'center', 900);
    }
    if (settings.opportunity) {
      drawText(this.ctx, settings.opportunity, x + 7, y + 16, 10, '#fff2a6', 'left', 900);
    }
    drawText(
      this.ctx,
      elementFx ? elementFx.projectileName : weapon.name,
      x + w / 2,
      y + h - 10,
      10,
      settings.selected ? COLORS.ink : '#dceafa',
      'center',
      800
    );
    this.ctx.restore();
  }

  battleControlButton(id, label, x, y, w, h, action, options) {
    const settings = options || {};
    this.addButton(id, label, x, y, w, h, action, settings);
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = settings.disabled ? 0.35 : 1;
    roundedRect(ctx, x, y, w, h, 12);
    const gradient = ctx.createLinearGradient(x, y, x, y + h);
    gradient.addColorStop(0, settings.accent || '#31537c');
    gradient.addColorStop(1, '#172a46');
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.strokeStyle = settings.accent ? `${settings.accent}cc` : 'rgba(173,211,246,0.22)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    drawText(ctx, label, x + w / 2, y + h / 2, settings.size || 15, '#ffffff', 'center', 800);
    ctx.restore();
  }

  drawAimPreview(battle) {
    if (battle.phase !== 'aim' || battle.turn !== 0) return;
    const isDragging = battle.dragging && battle.dragPoint;
    const prediction = battle.predictTrajectory(battle.angle, battle.power, battle.weapon.id, 0, isDragging);
    if (prediction.points.length < 2) return;
    const ctx = this.ctx;
    const start = prediction.points[0];
    const end = prediction.points[prediction.points.length - 1];
    const charge = battle.chargeRatio ? battle.chargeRatio() : clamp((battle.power - 20) / 80, 0, 1);
    const pulse = isDragging ? 0.5 + Math.sin(this.platform.now() / 78) * 0.5 : 0;
    (prediction.bouncePoints || []).forEach((point) => {
      ctx.save();
      ctx.strokeStyle = '#b6f5ff';
      ctx.fillStyle = 'rgba(182,245,255,0.22)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawText(ctx, '反弹点', point.x, point.y - 24, 13, '#dffbff', 'center', 800);
      ctx.restore();
    });
    (prediction.piercedObstacleIds || []).forEach((id) => {
      const obstacle = battle.obstacles.find((item) => item.id === id);
      if (!obstacle) return;
      const x = obstacle.x + obstacle.w / 2;
      const y = obstacle.y - 20;
      ctx.save();
      ctx.globalAlpha = 0.92;
      roundedRect(ctx, x - 54, y - 14, 108, 28, 14);
      ctx.fillStyle = 'rgba(29, 90, 108, 0.9)';
      ctx.fill();
      ctx.strokeStyle = '#b6f5ff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      drawText(ctx, '穿透掩体', x, y + 5, 13, '#dffbff', 'center', 800);
      ctx.restore();
    });
    if (prediction.impactType === 'obstacle' && prediction.impact) {
      const point = prediction.impact;
      const obstacle = battle.obstacles.find((item) => item.id === prediction.impactObstacleId);
      ctx.save();
      ctx.strokeStyle = '#ff8a6b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(point.x - 12, point.y - 12);
      ctx.lineTo(point.x + 12, point.y + 12);
      ctx.moveTo(point.x + 12, point.y - 12);
      ctx.lineTo(point.x - 12, point.y + 12);
      ctx.stroke();
      const durability = obstacle ? ` · 耐久 ${obstacle.hp}/${obstacle.maxHp}` : '';
      drawText(ctx, `掩体阻挡${durability}`, point.x, point.y - 26, 13, '#ffd0b2', 'center', 800);
      ctx.restore();
    }
    ctx.save();
    if (isDragging) {
      const glowRadius = 13 + charge * 24 + pulse * 6;
      const muzzleGlow = ctx.createRadialGradient(start.x, start.y, 2, start.x, start.y, glowRadius);
      muzzleGlow.addColorStop(0, '#ffffff');
      muzzleGlow.addColorStop(0.32, battle.weapon.color);
      muzzleGlow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.38 + charge * 0.36;
      ctx.fillStyle = muzzleGlow;
      ctx.fillRect(start.x - glowRadius, start.y - glowRadius, glowRadius * 2, glowRadius * 2);
      ctx.globalAlpha = 1;
    }
    const gradient = ctx.createLinearGradient(start.x, start.y, end.x, end.y);
    gradient.addColorStop(0, 'rgba(255,255,255,0.95)');
    gradient.addColorStop(0.58, battle.weapon.color);
    gradient.addColorStop(1, 'rgba(255,255,255,0.28)');
    ctx.strokeStyle = gradient;
    ctx.lineWidth = isDragging ? 3 + charge * 2.2 : 3;
    ctx.setLineDash([9, 9]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    prediction.points.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x, point.y);
      else ctx.lineTo(point.x, point.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);

    prediction.points.forEach((point, index) => {
      if (index % 4 !== 0) return;
      ctx.globalAlpha = Math.max(0.24, 0.8 - index / prediction.points.length * 0.52);
      ctx.beginPath();
      ctx.arc(point.x, point.y, index === 0 ? 4 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    });

    if (prediction.impact && prediction.impact.x >= 0 && prediction.impact.x <= WIDTH) {
      ctx.globalAlpha = 0.88;
      ctx.strokeStyle = battle.weapon.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(prediction.impact.x, prediction.impact.y, 13 + charge * 7 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(prediction.impact.x - 19, prediction.impact.y);
      ctx.lineTo(prediction.impact.x + 19, prediction.impact.y);
      ctx.moveTo(prediction.impact.x, prediction.impact.y - 19);
      ctx.lineTo(prediction.impact.x, prediction.impact.y + 19);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFogOverlay(battle) {
    if (!battle.fogOfWarManager.enabled) return;
    const ctx = this.ctx;
    const lights = battle.visibilityRevealSystem.lights;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, 582);
    lights.forEach((light) => {
      const fade = Math.min(1, light.life / Math.min(0.45, light.maxLife));
      ctx.moveTo(light.x + light.radius * fade, light.y);
      ctx.arc(light.x, light.y, light.radius * fade, 0, Math.PI * 2);
    });
    ctx.fillStyle = `rgba(200,216,210,${battle.fogOfWarManager.overlayAlpha()})`;
    ctx.fill('evenodd');
    lights.forEach((light) => {
      const fade = Math.min(1, light.life / Math.min(0.45, light.maxLife));
      const radius = light.radius * fade;
      const edge = ctx.createRadialGradient(light.x, light.y, radius * 0.68, light.x, light.y, radius);
      edge.addColorStop(0, 'rgba(200,216,210,0)');
      edge.addColorStop(1, `rgba(200,216,210,${battle.fogOfWarManager.overlayAlpha()})`);
      ctx.fillStyle = edge;
      ctx.beginPath();
      ctx.arc(light.x, light.y, radius, 0, Math.PI * 2);
      ctx.fill();
    });
    for (let index = 0; index < 9; index += 1) {
      const x = (index * 173 + this.platform.now() / (18 + index)) % 1480 - 100;
      const y = 115 + (index * 67) % 390;
      ctx.globalAlpha = 0.05 + index % 3 * 0.025;
      const cloud = ctx.createRadialGradient(x, y, 10, x, y, 135);
      cloud.addColorStop(0, 'rgba(239,247,242,0.9)');
      cloud.addColorStop(1, 'rgba(216,228,222,0)');
      ctx.fillStyle = cloud;
      ctx.fillRect(x - 140, y - 100, 280, 200);
    }
    ctx.restore();
  }

  drawVisibilityRevealEffects(battle) {
    if (!battle.fogOfWarManager.enabled) return;
    const ctx = this.ctx;
    battle.visibilityRevealSystem.trails.forEach((trail) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, trail.life / trail.maxLife) * 0.9;
      ctx.strokeStyle = '#ff8a35';
      ctx.shadowColor = '#ffb347';
      ctx.shadowBlur = 11;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(trail.x1, trail.y1);
      ctx.lineTo(trail.x2, trail.y2);
      ctx.stroke();
      ctx.restore();
    });
    battle.visibilityRevealSystem.lights.forEach((light) => {
      const alpha = Math.min(1, light.life / Math.min(0.4, light.maxLife));
      const radius = light.radius * (0.92 + (1 - alpha) * 0.08);
      ctx.save();
      ctx.globalAlpha = alpha * 0.48;
      const glow = ctx.createRadialGradient(light.x, light.y, 2, light.x, light.y, radius);
      glow.addColorStop(0, '#fff7c2');
      glow.addColorStop(0.22, light.type === 'flare' ? '#ffd166' : '#ff9f43');
      glow.addColorStop(1, 'rgba(255,145,55,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(light.x - radius, light.y - radius, radius * 2, radius * 2);
      ctx.restore();
    });
  }

  drawProjectiles(battle) {
    battle.projectiles.forEach((projectile) => {
      if (!projectile.alive || projectile.delay > 0) return;
      const weapon = projectile.weaponId === 'flare' ? FLARE_WEAPON : WEAPONS[projectile.weaponId];
      const ctx = this.ctx;
      if (weapon.element) {
        const element = projectile.element || weapon.element;
        const sprite = this.assets.projectileSprites[element];
        const loadedSprite = sprite && sprite.loaded && !sprite.failed ? sprite : null;
        drawElementTrail(ctx, projectile, weapon, this.platform.now(), Boolean(loadedSprite));
        drawElementProjectile(ctx, projectile, weapon, this.platform.now(), loadedSprite);
        return;
      }
      ctx.save();
      if (projectile.trail.length > 1) {
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        projectile.trail.forEach((point, index) => {
          if (index === 0) ctx.moveTo(point.x, point.y);
          else ctx.lineTo(point.x, point.y);
        });
        ctx.globalAlpha = weapon.projectileStyle === 'rocketShell' ? 0.48 : 0.68;
        ctx.strokeStyle = weapon.projectileStyle === 'rocketShell' ? 'rgba(230,235,242,0.72)' : weapon.color;
        ctx.lineWidth = weapon.projectileStyle === 'railSlug' ? 5 : weapon.projectileStyle === 'rocketShell' ? 7 : 2.5;
        ctx.stroke();
      }
      if (weapon.projectileStyle === 'rocketShell') {
        projectile.trail.forEach((point, index) => {
          if (index % 3 !== 0) return;
          ctx.globalAlpha = 0.08 + index / projectile.trail.length * 0.2;
          ctx.beginPath();
          ctx.arc(point.x, point.y, 4 + (projectile.trail.length - index) * 0.35, 0, Math.PI * 2);
          ctx.fillStyle = '#d7dee8';
          ctx.fill();
        });
      }
      ctx.restore();
      this.drawProjectileBody(projectile, weapon);
    });
  }

  drawProjectileDangerZones(battle) {
    const ctx = this.ctx;
    battle.projectiles.forEach((projectile) => {
      if (!projectile.alive || projectile.delay > 0) return;
      const weapon = projectile.weaponId === 'flare' ? FLARE_WEAPON : WEAPONS[projectile.weaponId];
      if (weapon.projectileStyle === 'railSlug' && (projectile.age || 0) > 0.18) return;
      let x = projectile.x;
      let y = projectile.y;
      let vx = projectile.vx;
      let vy = projectile.vy;
      for (let step = 0; step < 300; step += 1) {
        const dt = 1 / 120;
        vx += battle.wind * 7.8 * (weapon.windFactor == null ? 1 : weapon.windFactor) * dt;
        vy += projectile.gravity * dt;
        x += vx * dt;
        y += vy * dt;
        if (y >= battle.groundY(x) || x < 0 || x > WIDTH) break;
      }
      if (x < 0 || x > WIDTH) return;
      const age = projectile.age || 0;
      const radius = Math.max(22, weapon.blastRadius + Math.max(0, 55 - age * 72));
      ctx.save();
      ctx.globalAlpha = weapon.projectileStyle === 'railSlug' ? 0.34 : 0.55;
      ctx.strokeStyle = weapon.color;
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 7]);
      ctx.beginPath();
      ctx.ellipse(x, battle.groundY(x) - 3, radius, Math.max(8, radius * 0.24), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = `${weapon.color}22`;
      ctx.fill();
      ctx.restore();
    });
  }

  drawProjectileBody(projectile, weapon) {
    const ctx = this.ctx;
    const angle = Math.atan2(projectile.vy, projectile.vx);
    ctx.save();
    ctx.translate(projectile.x, projectile.y);
    ctx.rotate(angle);
    ctx.shadowColor = weapon.color;
    ctx.shadowBlur = weapon.projectileStyle === 'railSlug' ? 14 : 7;
    ctx.lineJoin = 'round';

    if (weapon.projectileStyle === 'flare') {
      ctx.shadowBlur = 22;
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 16);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.35, '#ffd166');
      glow.addColorStop(1, 'rgba(255,128,32,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ff8a35';
      roundedRect(ctx, -10, -5, 21, 10, 5);
      ctx.fill();
    } else if (weapon.projectileStyle === 'rocketShell') {
      const flame = ctx.createLinearGradient(-28, 0, -10, 0);
      flame.addColorStop(0, 'rgba(255,80,30,0)');
      flame.addColorStop(0.45, '#ff6b35');
      flame.addColorStop(1, '#fff0a6');
      ctx.beginPath();
      ctx.moveTo(-12, -5);
      ctx.lineTo(-31, 0);
      ctx.lineTo(-12, 5);
      ctx.closePath();
      ctx.fillStyle = flame;
      ctx.fill();
      roundedRect(ctx, -13, -7, 31, 14, 6);
      ctx.fillStyle = '#dce6ef';
      ctx.fill();
      ctx.strokeStyle = '#263d55';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(18, -7);
      ctx.lineTo(27, 0);
      ctx.lineTo(18, 7);
      ctx.closePath();
      ctx.fillStyle = '#ff5964';
      ctx.fill();
      ctx.fillStyle = '#40566d';
      ctx.beginPath();
      ctx.moveTo(-8, -7);
      ctx.lineTo(-15, -14);
      ctx.lineTo(2, -7);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-8, 7);
      ctx.lineTo(-15, 14);
      ctx.lineTo(2, 7);
      ctx.closePath();
      ctx.fill();
    } else if (weapon.projectileStyle === 'bomb') {
      ctx.rotate(this.platform.now() / 95);
      ctx.beginPath();
      ctx.ellipse(0, 0, 12, 9, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#4c5e47';
      ctx.fill();
      ctx.strokeStyle = '#b9d36b';
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = '#ffcf5c';
      ctx.fillRect(-3, -13, 6, 7);
      ctx.fillStyle = '#17271d';
      ctx.fillRect(-11, -2, 22, 4);
    } else if (weapon.projectileStyle === 'railSlug') {
      const beam = ctx.createLinearGradient(-25, 0, 28, 0);
      beam.addColorStop(0, 'rgba(114,221,247,0)');
      beam.addColorStop(0.45, '#72ddf7');
      beam.addColorStop(1, '#ffffff');
      roundedRect(ctx, -24, -4, 48, 8, 4);
      ctx.fillStyle = beam;
      ctx.fill();
      ctx.strokeStyle = '#d9fbff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(24, 0);
      ctx.lineTo(34, -5);
      ctx.lineTo(34, 5);
      ctx.closePath();
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    } else {
      const isPellet = weapon.projectileStyle === 'pellet';
      const length = isPellet ? 14 : 18;
      const height = isPellet ? 7 : 10;
      ctx.beginPath();
      ctx.moveTo(length / 2 + 5, 0);
      ctx.lineTo(length / 2, -height / 2);
      ctx.lineTo(-length / 2, -height / 2);
      ctx.lineTo(-length / 2 - 5, 0);
      ctx.lineTo(-length / 2, height / 2);
      ctx.lineTo(length / 2, height / 2);
      ctx.closePath();
      ctx.fillStyle = isPellet ? '#c9ffd4' : '#ffe69a';
      ctx.fill();
      ctx.strokeStyle = isPellet ? '#2f8b55' : '#795d28';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-length / 2 + 2, 0, height * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = '#31465b';
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-length / 2 - 15, 0);
      ctx.lineTo(-length / 2, 0);
      ctx.strokeStyle = weapon.color;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.restore();
  }

  renderElementCharacterShowcase() {
    this.drawBackground('#101d33', '#2d4361');
    drawText(this.ctx, '五元素炮王 · 角色替换验收板', WIDTH / 2, 50, 30, '#ffffff', 'center', 900);
    drawText(
      this.ctx,
      '火、金、水、木、土为基础角色 · 冰为水系进阶外观',
      WIDTH / 2,
      82,
      17,
      '#bcd2eb',
      'center',
      700
    );
    const ids = [...BASE_CHARACTER_ORDER, 'ice'];
    ids.forEach((id, index) => {
      const character = getElementCharacter(id);
      const column = index % 3;
      const row = Math.floor(index / 3);
      const x = 30 + column * 415;
      const y = 105 + row * 285;
      const image = this.assets.elementCharacters && this.assets.elementCharacters[id];
      this.panel(x, y, 385, 255, 0.94);
      roundedRect(this.ctx, x + 12, y + 12, 361, 46, 14);
      this.ctx.fillStyle = `${character.color}22`;
      this.ctx.fill();
      this.ctx.strokeStyle = `${character.color}88`;
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
      drawText(this.ctx, character.name, x + 26, y + 35, 21, '#ffffff', 'left', 900);
      drawText(
        this.ctx,
        id === 'ice' ? '进阶' : '基础',
        x + 350,
        y + 35,
        14,
        character.color,
        'right',
        800
      );
      if (image && image.loaded && !image.failed) {
        this.ctx.save();
        this.ctx.shadowColor = character.color;
        this.ctx.shadowBlur = 12;
        this.ctx.drawImage(image, x + 20, y + 64, 170, 170);
        this.ctx.restore();
      }
      const weapon = WEAPONS[character.weaponId];
      const effect = getElementEffect(character.element);
      drawText(this.ctx, character.tag, x + 205, y + 98, 17, character.color, 'left', 800);
      drawText(this.ctx, weapon ? weapon.name : '进阶外观', x + 205, y + 133, 18, '#ffffff', 'left', 800);
      drawText(
        this.ctx,
        effect ? effect.projectileName : '冰晶弹',
        x + 205,
        y + 165,
        15,
        '#bcd2eb',
        'left',
        600
      );
      drawText(
        this.ctx,
        id === 'ice' ? '首周邀请解锁' : '切换武器即可上场',
        x + 205,
        y + 205,
        13,
        id === 'ice' ? '#ffe066' : '#92aac4',
        'left',
        600
      );
    });
    drawText(
      this.ctx,
      '角色、武器、子弹和爆炸已按元素绑定',
      WIDTH / 2,
      690,
      15,
      '#94acc6',
      'center',
      700
    );
  }

  renderElementVfxShowcase() {
    this.drawBackground('#101d33', '#2d4361');
    drawText(this.ctx, '六元素炮弹与落地爆炸 · 视觉验收板', WIDTH / 2, 54, 30, '#ffffff', 'center', 900);
    drawText(
      this.ctx,
      '火爆 · 冰裂 · 金穿 · 水涌 · 木长 · 土震',
      WIDTH / 2,
      88,
      18,
      '#bcd2eb',
      'center',
      700
    );
    const time = this.platform.now();
    ELEMENT_ORDER.forEach((element, index) => {
      const fx = getElementEffect(element);
      const column = index % 3;
      const row = Math.floor(index / 3);
      const x = 35 + column * 415;
      const y = 115 + row * 280;
      this.panel(x, y, 380, 245, 0.94);
      this.ctx.fillStyle = `${fx.primary}22`;
      roundedRect(this.ctx, x + 13, y + 13, 354, 56, 16);
      this.ctx.fill();
      this.ctx.strokeStyle = `${fx.primary}88`;
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
      drawText(this.ctx, `${fx.name} · ${fx.projectileName}`, x + 28, y + 38, 21, '#ffffff', 'left', 900);
      drawText(this.ctx, fx.memoryWord, x + 338, y + 40, 30, fx.highlight, 'center', 900);

      const projectile = {
        x: x + 170,
        y: y + 114,
        vx: 240,
        vy: -18,
        trail: Array.from({ length: 14 }, (_, trailIndex) => ({
          x: x + 58 + trailIndex * 8,
          y: y + 118 + Math.sin(trailIndex * 0.65 + index) * 5
        }))
      };
      const sprite = this.assets.projectileSprites[element];
      const loadedSprite = sprite && sprite.loaded && !sprite.failed ? sprite : null;
      drawElementTrail(this.ctx, projectile, { element }, time, Boolean(loadedSprite));
      drawElementProjectile(this.ctx, projectile, { element }, time, loadedSprite);

      const explosionX = x + 292;
      const explosionY = y + 121;
      const impactSprite = this.assets.impactSprites && this.assets.impactSprites[element];
      const loadedImpactSprite = impactSprite && impactSprite.loaded && !impactSprite.failed
        ? impactSprite
        : null;
      drawElementExplosion(this.ctx, {
        element,
        x: explosionX,
        y: explosionY,
        radius: 46,
        life: fx.explosionDuration * 0.52,
        maxLife: fx.explosionDuration
      }, loadedImpactSprite);
      drawElementGroundMark(this.ctx, {
        element,
        x: explosionX,
        y: y + 168,
        radius: 35,
        depth: 10,
        alpha: 0.92,
        seed: index * 19
      });
      this.ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      this.ctx.lineWidth = 2;
      this.ctx.beginPath();
      this.ctx.moveTo(x + 25, y + 168);
      this.ctx.lineTo(x + 355, y + 168);
      this.ctx.stroke();
      for (let particleIndex = 0; particleIndex < 5; particleIndex += 1) {
        drawElementParticle(this.ctx, {
          element,
          type: 'particle',
          shape: fx.particleShape,
          x: x + 65 + particleIndex * 35,
          y: y + 195 + Math.sin(particleIndex + index) * 8,
          size: 4 + particleIndex % 3,
          color: fx.particleColors[particleIndex % fx.particleColors.length],
          life: 0.45,
          maxLife: 0.56,
          rotation: particleIndex * 0.7
        });
      }
      drawText(this.ctx, fx.explosionName, x + 330, y + 209, 15, fx.secondary, 'right', 800);
      drawText(
        this.ctx,
        `${fx.groundMarkName} · 爆后持续残留`,
        x + 28,
        y + 231,
        13,
        '#9fb7d0',
        'left',
        500
      );
    });
    drawText(
      this.ctx,
      'Canvas 原生渲染 · 不增加贴图包体 · 保持竞技数值公平',
      WIDTH / 2,
      696,
      15,
      '#94acc6',
      'center',
      600
    );
  }

  drawEffects(battle) {
    battle.obstacleParticles.forEach((item) => {
      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, Math.min(1, item.life * 1.8));
      this.ctx.translate(item.x, item.y);
      this.ctx.rotate(item.rotation);
      this.ctx.fillStyle = item.color;
      this.ctx.fillRect(-item.size / 2, -item.size / 2, item.size, item.size * 0.72);
      this.ctx.restore();
    });
    battle.impactParticles.forEach((item) => {
      if (drawElementParticle(this.ctx, item)) return;
      const alpha = Math.max(0, Math.min(1, item.life / (item.maxLife || item.life || 1)));
      this.ctx.save();
      this.ctx.globalAlpha = alpha;
      if (item.type === 'shockwave') {
        this.ctx.strokeStyle = item.color || '#ffffff';
        this.ctx.lineWidth = Math.max(2, 4 * alpha);
        this.ctx.beginPath();
        if (item.ground) {
          this.ctx.ellipse(item.x, item.y, item.size, Math.max(3, item.size * 0.28), 0, 0, Math.PI * 2);
        } else {
          this.ctx.arc(item.x, item.y, item.size, 0, Math.PI * 2);
        }
        this.ctx.stroke();
      } else if (item.type === 'scorch') {
        this.ctx.fillStyle = item.color || '#1f1a17';
        this.ctx.beginPath();
        this.ctx.ellipse(item.x, item.y, item.size, item.size * 0.28, item.rotation || 0, 0, Math.PI * 2);
        this.ctx.fill();
      } else {
        this.ctx.translate(item.x, item.y);
        this.ctx.rotate(item.rotation || 0);
        this.ctx.fillStyle = item.color || '#ffffff';
        if (item.type === 'spark') {
          this.ctx.fillRect(-item.size * 1.4, -1, item.size * 2.8, 2);
        } else if (item.type === 'terrainChip') {
          this.ctx.beginPath();
          this.ctx.moveTo(-item.size * 0.8, -item.size * 0.35);
          this.ctx.lineTo(item.size * 0.55, -item.size * 0.75);
          this.ctx.lineTo(item.size * 0.9, item.size * 0.35);
          this.ctx.lineTo(-item.size * 0.35, item.size * 0.75);
          this.ctx.closePath();
          this.ctx.fill();
        } else if (item.type === 'terrainDust') {
          this.ctx.beginPath();
          this.ctx.ellipse(0, 0, item.size * 1.35, item.size * 0.72, 0, 0, Math.PI * 2);
          this.ctx.fill();
        } else if (item.type === 'shard') {
          this.ctx.beginPath();
          this.ctx.moveTo(0, -item.size);
          this.ctx.lineTo(item.size * 0.7, item.size);
          this.ctx.lineTo(-item.size * 0.6, item.size * 0.4);
          this.ctx.closePath();
          this.ctx.fill();
        } else {
          this.ctx.beginPath();
          this.ctx.arc(0, 0, item.size, 0, Math.PI * 2);
          this.ctx.fill();
        }
      }
      this.ctx.restore();
    });
    battle.explosions.forEach((item) => {
      const impactSprite = this.assets.impactSprites && this.assets.impactSprites[item.element];
      const loadedImpactSprite = impactSprite && impactSprite.loaded && !impactSprite.failed
        ? impactSprite
        : null;
      if (drawElementExplosion(this.ctx, item, loadedImpactSprite)) return;
      const duration = item.style === 'chain' ? 0.7 : 0.55;
      const progress = 1 - item.life / duration;
      const radius = item.radius * (0.25 + progress * 0.75);
      this.ctx.globalAlpha = Math.max(0, item.life / duration);
      const gradient = this.ctx.createRadialGradient(item.x, item.y, 1, item.x, item.y, radius);
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(0.28, item.style === 'pierce' ? '#bdf7ff' : COLORS.yellow);
      gradient.addColorStop(1, item.color);
      this.ctx.beginPath();
      this.ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
      this.ctx.fillStyle = gradient;
      this.ctx.fill();
      this.ctx.strokeStyle = item.style === 'thunder' ? '#fff4a3' : 'rgba(255,255,255,0.65)';
      this.ctx.lineWidth = item.style === 'thunder' ? 5 : 2;
      if (item.style === 'burst' || item.style === 'thunder' || item.style === 'chain') {
        for (let index = 0; index < (item.style === 'thunder' ? 8 : 5); index += 1) {
          const angle = index / (item.style === 'thunder' ? 8 : 5) * Math.PI * 2;
          this.ctx.beginPath();
          this.ctx.moveTo(item.x + Math.cos(angle) * radius * 0.35, item.y + Math.sin(angle) * radius * 0.35);
          this.ctx.lineTo(item.x + Math.cos(angle) * radius * 1.15, item.y + Math.sin(angle) * radius * 1.15);
          this.ctx.stroke();
        }
      } else if (item.style === 'pierce') {
        this.ctx.beginPath();
        this.ctx.ellipse(item.x, item.y, radius * 1.5, radius * 0.35, 0, 0, Math.PI * 2);
        this.ctx.stroke();
      } else if (item.style === 'crater') {
        this.ctx.beginPath();
        this.ctx.arc(item.x, item.y, radius * 0.75, 0, Math.PI * 2);
        this.ctx.stroke();
      }
    });
    this.drawShareEffects(battle, false);
    battle.mechanicFx.forEach((item) => {
      const alpha = Math.min(1, item.life * 2);
      this.ctx.save();
      this.ctx.globalAlpha = alpha;
      if (item.type === 'moveDust' || item.type === 'moveIce') {
        this.ctx.fillStyle = item.color;
        for (let index = 0; index < 3; index += 1) {
          this.ctx.beginPath();
          this.ctx.arc(item.x - index * 8, item.y - index * 3, 5 + index * 2, 0, Math.PI * 2);
          this.ctx.fill();
        }
        this.ctx.restore();
        return;
      }
      if (item.type === 'dashTrail') {
        const maxLife = item.maxLife || 0.38;
        const progress = 1 - item.life / maxLife;
        const startX = item.startX == null ? item.x : item.startX;
        const direction = item.direction || 1;
        this.ctx.lineCap = 'round';
        for (let index = 0; index < 3; index += 1) {
          const offsetY = index * 8 - 10;
          const trailStart = startX + direction * Math.abs(item.x - startX) * progress * 0.2;
          this.ctx.globalAlpha = Math.max(0, alpha * (0.62 - index * 0.13));
          this.ctx.strokeStyle = item.color || '#61e4ff';
          this.ctx.lineWidth = 5 - index;
          this.ctx.beginPath();
          this.ctx.moveTo(trailStart, item.y + offsetY);
          this.ctx.lineTo(item.x - direction * (14 + index * 8), item.y + offsetY - direction * 4);
          this.ctx.stroke();
        }
        this.ctx.restore();
        return;
      }
      if (item.type === 'knifeSlash') {
        const maxLife = item.maxLife || 0.5;
        const progress = 1 - item.life / maxLife;
        const direction = item.direction || 1;
        this.ctx.translate(item.x, item.y);
        this.ctx.scale(direction, 1);
        this.ctx.rotate(-0.72 + progress * 1.42);
        for (let index = 0; index < 3; index += 1) {
          this.ctx.globalAlpha = Math.max(0, alpha * (1 - index * 0.2));
          this.ctx.strokeStyle = index === 0 ? '#ffffff' : item.color || '#61e4ff';
          this.ctx.lineWidth = index === 0 ? 6 : 4;
          this.ctx.beginPath();
          this.ctx.arc(0, 2, 26 + index * 10, -1.1, 0.52);
          this.ctx.stroke();
        }
        this.ctx.restore();
        return;
      }
      if (item.type === 'chainsawSpin') {
        const maxLife = item.maxLife || 0.72;
        const progress = 1 - item.life / maxLife;
        const direction = item.direction || 1;
        const radius = 23 + progress * 10;
        this.ctx.translate(item.x, item.y);
        this.ctx.scale(direction, 1);
        this.ctx.rotate(progress * Math.PI * 7);
        this.ctx.globalAlpha = alpha;
        this.ctx.fillStyle = '#30394b';
        roundedRect(this.ctx, -56, -13, 37, 26, 7);
        this.ctx.fill();
        this.ctx.strokeStyle = '#ffb34d';
        this.ctx.lineWidth = 3;
        roundedRect(this.ctx, -56, -13, 37, 26, 7);
        this.ctx.stroke();
        this.ctx.fillStyle = '#151d2c';
        roundedRect(this.ctx, -48, -28, 15, 18, 5);
        this.ctx.fill();
        this.ctx.fillStyle = '#ff9f43';
        this.ctx.fillRect(-48, -7, 23, 5);
        this.ctx.globalAlpha = alpha * 0.28;
        this.ctx.fillStyle = item.color || '#ff9f43';
        this.ctx.beginPath();
        this.ctx.arc(0, 0, radius * 1.45, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.globalAlpha = alpha;
        this.ctx.fillStyle = '#283445';
        this.ctx.beginPath();
        this.ctx.arc(0, 0, radius, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.strokeStyle = '#dcecff';
        this.ctx.lineWidth = 5;
        this.ctx.beginPath();
        this.ctx.arc(0, 0, radius, 0, Math.PI * 2);
        this.ctx.stroke();
        for (let index = 0; index < 12; index += 1) {
          const angle = index / 12 * Math.PI * 2;
          this.ctx.strokeStyle = index % 2 ? '#f4f7ff' : item.color || '#ff9f43';
          this.ctx.lineWidth = 3;
          this.ctx.beginPath();
          this.ctx.moveTo(Math.cos(angle) * radius * 0.82, Math.sin(angle) * radius * 0.82);
          this.ctx.lineTo(Math.cos(angle) * radius * 1.28, Math.sin(angle) * radius * 1.28);
          this.ctx.stroke();
        }
        this.ctx.fillStyle = '#101827';
        this.ctx.beginPath();
        this.ctx.arc(0, 0, radius * 0.32, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
        return;
      }
      if (item.type === 'knockbackSkid') {
        const maxLife = item.maxLife || 0.44;
        const progress = 1 - item.life / maxLife;
        const direction = item.direction || 1;
        const distance = item.distance || 36;
        this.ctx.globalAlpha = Math.max(0, alpha * (1 - progress * 0.15));
        this.ctx.fillStyle = 'rgba(50,37,29,0.5)';
        this.ctx.beginPath();
        this.ctx.ellipse(item.x - direction * distance * 0.28, item.y + 5, Math.max(20, distance * 0.42), 7, 0, 0, Math.PI * 2);
        this.ctx.fill();
        for (let index = 0; index < 5; index += 1) {
          const puff = 1 - index * 0.1;
          const x = item.x - direction * (index * 12 + progress * 18);
          const y = item.y + 1 - index * 2;
          this.ctx.globalAlpha = Math.max(0, alpha * puff * 0.72);
          this.ctx.fillStyle = index % 2 === 0 ? '#c6955a' : '#6b4b2d';
          this.ctx.beginPath();
          this.ctx.ellipse(x, y, 7 + index * 2, 4 + index, -direction * 0.2, 0, Math.PI * 2);
          this.ctx.fill();
        }
        this.ctx.globalAlpha = Math.max(0, alpha * 0.8);
        this.ctx.strokeStyle = item.color || COLORS.yellow;
        this.ctx.lineWidth = 2;
        this.ctx.beginPath();
        this.ctx.moveTo(item.x - direction * Math.min(48, distance * 0.75), item.y - 2);
        this.ctx.lineTo(item.x - direction * 6, item.y - 9);
        this.ctx.stroke();
        this.ctx.restore();
        return;
      }
      if (item.type === 'craterImpact') {
        const maxLife = item.maxLife || 0.55;
        const progress = 1 - item.life / maxLife;
        const radius = (item.radius || 64) * (0.72 + progress * 0.46);
        this.ctx.globalAlpha = Math.max(0, alpha * (1 - progress * 0.1));
        this.ctx.strokeStyle = item.color || COLORS.yellow;
        this.ctx.lineWidth = 5;
        this.ctx.beginPath();
        this.ctx.ellipse(item.x, item.y - 8, radius, Math.max(8, radius * 0.18), 0, 0, Math.PI * 2);
        this.ctx.stroke();
        this.ctx.strokeStyle = 'rgba(255,245,212,0.72)';
        this.ctx.lineWidth = 2;
        for (let index = 0; index < 8; index += 1) {
          const side = index % 2 === 0 ? -1 : 1;
          const offset = side * radius * (0.22 + (index % 4) * 0.14);
          this.ctx.beginPath();
          this.ctx.moveTo(item.x + offset * 0.72, item.y - 8);
          this.ctx.lineTo(item.x + offset, item.y - 18 - (index % 3) * 7);
          this.ctx.stroke();
        }
        this.ctx.globalAlpha = Math.max(0, alpha * 0.32);
        this.ctx.fillStyle = item.color || COLORS.yellow;
        this.ctx.beginPath();
        this.ctx.ellipse(item.x, item.y + 4, radius * 0.72, Math.max(6, radius * 0.11), 0, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
        return;
      }
      if (item.type === 'groundImpactBurst') {
        const maxLife = item.maxLife || 0.42;
        const progress = 1 - item.life / maxLife;
        const radius = (item.radius || 24) * (0.42 + progress * 1.08);
        this.ctx.globalAlpha = Math.max(0, alpha * (1 - progress * 0.3));
        this.ctx.strokeStyle = item.color || COLORS.yellow;
        this.ctx.lineWidth = Math.max(2, 4.5 * (1 - progress));
        this.ctx.beginPath();
        this.ctx.ellipse(item.x, item.y - 5, radius, Math.max(4, radius * 0.24), 0, 0, Math.PI * 2);
        this.ctx.stroke();
        this.ctx.strokeStyle = 'rgba(255,247,220,0.86)';
        this.ctx.lineWidth = 2;
        for (let index = 0; index < 6; index += 1) {
          const angle = Math.PI * (1.08 + index * 0.168);
          const start = radius * 0.48;
          const end = radius * (0.92 + (index % 2) * 0.18);
          this.ctx.beginPath();
          this.ctx.moveTo(item.x + Math.cos(angle) * start, item.y - 5 + Math.sin(angle) * start * 0.45);
          this.ctx.lineTo(item.x + Math.cos(angle) * end, item.y - 5 + Math.sin(angle) * end * 0.45);
          this.ctx.stroke();
        }
        this.ctx.restore();
        return;
      }
      if (item.type === 'craterPressure') {
        const maxLife = item.maxLife || 0.62;
        const progress = 1 - item.life / maxLife;
        const radius = 36 + progress * 22;
        this.ctx.globalAlpha = Math.max(0, alpha * (1 - progress * 0.28));
        this.ctx.strokeStyle = item.color || '#f7a13a';
        this.ctx.lineWidth = 3;
        this.ctx.beginPath();
        this.ctx.ellipse(item.x, item.y + 5, radius, Math.max(7, radius * 0.18), 0, 0, Math.PI * 2);
        this.ctx.stroke();
        this.ctx.restore();
        return;
      }
      if (item.type === 'lastStandPulse') {
        const maxLife = item.maxLife || 0.72;
        const progress = 1 - item.life / maxLife;
        const radius = 34 + progress * (64 + (item.power || 1) * 24);
        this.ctx.globalAlpha = Math.max(0, alpha * (1 - progress * 0.12));
        this.ctx.strokeStyle = item.color || '#ff8a35';
        this.ctx.lineWidth = 5;
        this.ctx.beginPath();
        this.ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
        this.ctx.stroke();
        this.ctx.strokeStyle = 'rgba(255,255,255,0.72)';
        this.ctx.lineWidth = 2;
        for (let index = 0; index < 10; index += 1) {
          const angle = index / 10 * Math.PI * 2;
          this.ctx.beginPath();
          this.ctx.moveTo(item.x + Math.cos(angle) * radius * 0.55, item.y + Math.sin(angle) * radius * 0.55);
          this.ctx.lineTo(item.x + Math.cos(angle) * radius * 1.06, item.y + Math.sin(angle) * radius * 1.06);
          this.ctx.stroke();
        }
        this.ctx.globalAlpha = Math.max(0, alpha * 0.22);
        this.ctx.fillStyle = '#ff4d6d';
        this.ctx.beginPath();
        this.ctx.arc(item.x, item.y, radius * 0.68, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();
        return;
      }
      if (item.type === 'chargeMax' || item.type === 'launchShock') {
        const maxLife = item.maxLife || 0.4;
        const progress = 1 - item.life / maxLife;
        const power = item.power == null ? 1 : item.power;
        const radius = item.type === 'chargeMax'
          ? 16 + progress * 42
          : 18 + progress * (58 + power * 32);
        this.ctx.globalAlpha = Math.max(0, alpha * (1 - progress * 0.2));
        this.ctx.strokeStyle = item.color || COLORS.yellow;
        this.ctx.lineWidth = item.type === 'chargeMax' ? 4 : 5;
        this.ctx.beginPath();
        this.ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
        this.ctx.stroke();
        this.ctx.strokeStyle = 'rgba(255,255,255,0.72)';
        this.ctx.lineWidth = 2;
        for (let index = 0; index < (item.type === 'chargeMax' ? 6 : 8); index += 1) {
          const angle = index / (item.type === 'chargeMax' ? 6 : 8) * Math.PI * 2;
          const inner = radius * 0.45;
          const outer = radius * (item.type === 'chargeMax' ? 0.92 : 1.2);
          this.ctx.beginPath();
          this.ctx.moveTo(item.x + Math.cos(angle) * inner, item.y + Math.sin(angle) * inner);
          this.ctx.lineTo(item.x + Math.cos(angle) * outer, item.y + Math.sin(angle) * outer);
          this.ctx.stroke();
        }
        if (item.type === 'launchShock') {
          this.ctx.fillStyle = item.color || COLORS.yellow;
          this.ctx.globalAlpha = Math.max(0, alpha * 0.35);
          this.ctx.beginPath();
          this.ctx.ellipse(item.x - (item.facing || 1) * 18, item.y + 2, radius * 0.78, radius * 0.26, 0, 0, Math.PI * 2);
          this.ctx.fill();
        }
        this.ctx.restore();
        return;
      }
      this.ctx.strokeStyle = item.type === 'chain' ? '#ff6b35' : item.type === 'spring' ? '#ffe066' : item.color || '#a9f6ff';
      this.ctx.lineWidth = 4;
      this.ctx.beginPath();
      const fxRadius = item.type === 'muzzle'
        ? 12 + ((item.maxLife || 0.22) - item.life) * 90
        : 22 + (1 - item.life) * 55;
      this.ctx.arc(item.x, item.y - (item.type === 'muzzle' ? 0 : 10), fxRadius, 0, Math.PI * 2);
      this.ctx.stroke();
      if (item.type === 'muzzle') {
        this.ctx.fillStyle = '#ffffff';
        this.ctx.beginPath();
        this.ctx.arc(item.x, item.y, Math.max(2, fxRadius * 0.42), 0, Math.PI * 2);
        this.ctx.fill();
      }
      this.ctx.restore();
    });
    this.ctx.globalAlpha = 1;
    battle.floaters.forEach((item) => {
      const color = item.color || (item.selfDamage ? '#ff8a9b' : item.critical ? COLORS.yellow : '#ffffff');
      drawText(this.ctx, item.text, item.x, item.y, item.critical ? 31 : 25, color, 'center', 900);
    });
    if (battle.hitMarker) {
      const marker = battle.hitMarker;
      const maxLife = marker.maxLife || 0.65;
      const progress = 1 - marker.life / maxLife;
      const radius = 18 + progress * 28;
      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, marker.life / maxLife);
      this.ctx.strokeStyle = marker.critical ? COLORS.yellow : '#ffffff';
      this.ctx.lineWidth = marker.critical ? 5 : 3;
      this.ctx.beginPath();
      this.ctx.arc(marker.x, marker.y, radius, 0, Math.PI * 2);
      this.ctx.stroke();
      this.ctx.beginPath();
      this.ctx.moveTo(marker.x - radius - 9, marker.y);
      this.ctx.lineTo(marker.x - 8, marker.y);
      this.ctx.moveTo(marker.x + 8, marker.y);
      this.ctx.lineTo(marker.x + radius + 9, marker.y);
      this.ctx.moveTo(marker.x, marker.y - radius - 9);
      this.ctx.lineTo(marker.x, marker.y - 8);
      this.ctx.moveTo(marker.x, marker.y + 8);
      this.ctx.lineTo(marker.x, marker.y + radius + 9);
      this.ctx.stroke();
      this.ctx.restore();
    }
    if (battle.missMarker) {
      const marker = battle.missMarker;
      const maxLife = marker.maxLife || 0.52;
      const progress = 1 - marker.life / maxLife;
      const radius = marker.near ? 16 + progress * 40 : 12 + progress * 24;
      this.ctx.save();
      this.ctx.globalAlpha = Math.max(0, marker.life / maxLife) * (marker.near ? 0.92 : 0.62);
      this.ctx.strokeStyle = marker.near ? marker.color || COLORS.yellow : '#dbeafe';
      this.ctx.lineWidth = marker.near ? 4 : 2;
      this.ctx.setLineDash(marker.near ? [] : [6, 6]);
      this.ctx.beginPath();
      this.ctx.arc(marker.x, marker.y, radius, 0, Math.PI * 2);
      this.ctx.stroke();
      this.ctx.setLineDash([]);
      if (marker.near) {
        this.ctx.beginPath();
        this.ctx.moveTo(marker.x - radius * 1.25, marker.y);
        this.ctx.lineTo(marker.x + radius * 1.25, marker.y);
        this.ctx.stroke();
      }
      this.ctx.restore();
    }
  }

  drawShareEffects(battle, foreground) {
    if (!battle.shareEffects || battle.shareEffects.length === 0) return;
    const ctx = this.ctx;
    battle.shareEffects.forEach((item) => {
      const isFinisherBurst = item.type === 'revengeFinish';
      if (Boolean(foreground) !== isFinisherBurst) return;
      const maxLife = item.maxLife || 0.9;
      const progress = clamp(1 - item.life / maxLife, 0, 1);
      const alpha = clamp(item.life / maxLife, 0, 1);
      const color = item.color || COLORS.yellow;
      ctx.save();
      ctx.translate(item.x, item.y);
      if (item.type === 'criticalBurst') {
        const radius = 30 + progress * 88;
        ctx.globalAlpha = alpha * 0.18;
        const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, radius);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.34, color);
        glow.addColorStop(1, 'rgba(255,224,102,0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha * 0.86;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.5;
        for (let index = 0; index < 10; index += 1) {
          const angle = index / 10 * Math.PI * 2 + progress * 0.42;
          const inner = radius * (0.3 + (index % 2) * 0.08);
          const outer = radius * (0.86 + (index % 3) * 0.12);
          ctx.beginPath();
          ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
          ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
          ctx.stroke();
        }
        ctx.rotate(Math.PI / 4 + progress * 0.26);
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.strokeRect(-radius * 0.42, -radius * 0.42, radius * 0.84, radius * 0.84);
      } else if (item.type === 'comboSurge') {
        const radius = 26 + progress * 46;
        ctx.globalAlpha = alpha * 0.22;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(0, 0, radius, Math.PI * 0.14, Math.PI * 1.66);
        ctx.stroke();
        ctx.lineWidth = 3;
        for (let index = 0; index < 3; index += 1) {
          const offset = index * 17 + progress * 26;
          const y = 30 + index * 8;
          ctx.beginPath();
          ctx.moveTo(-34 - offset, y);
          ctx.lineTo(-8 - offset, y - 20);
          ctx.lineTo(18 - offset, y);
          ctx.stroke();
        }
      } else if (item.type === 'dodgeSurge') {
        const radius = 28 + progress * 54;
        ctx.globalAlpha = alpha * 0.16;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 4, radius * 0.9, radius * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.5;
        for (let index = 0; index < 3; index += 1) {
          const offset = index * 16 + progress * 30;
          ctx.beginPath();
          ctx.moveTo(-38 - offset, 22 - index * 8);
          ctx.lineTo(-6 - offset, -4 - index * 8);
          ctx.lineTo(24 - offset, 22 - index * 8);
          ctx.stroke();
        }
        ctx.globalAlpha = alpha * 0.72;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, radius, Math.PI * 0.1, Math.PI * 1.2);
        ctx.stroke();
      } else if (item.type === 'craterSurge') {
        const radius = 22 + progress * 56;
        ctx.globalAlpha = alpha * 0.18;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.ellipse(0, 10, radius, radius * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.ellipse(0, 10, radius, radius * 0.36, 0, 0, Math.PI * 1.9);
        ctx.stroke();
        ctx.strokeStyle = '#fff1c2';
        ctx.lineWidth = 2;
        for (let index = 0; index < 6; index += 1) {
          const angle = Math.PI + index / 5 * Math.PI;
          const inner = radius * 0.22;
          const outer = radius * (0.7 + progress * 0.42);
          ctx.beginPath();
          ctx.moveTo(Math.cos(angle) * inner, 10 + Math.sin(angle) * inner * 0.42);
          ctx.lineTo(Math.cos(angle) * outer, 10 + Math.sin(angle) * outer * 0.42 - 14 * progress);
          ctx.stroke();
        }
      } else if (item.type === 'ricochetSurge') {
        const radius = 26 + progress * 52;
        ctx.globalAlpha = alpha * 0.9;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(0, 0, radius, Math.PI * 0.12, Math.PI * 1.1);
        ctx.stroke();
        for (let index = 0; index < 3; index += 1) {
          const offset = index * 18 + progress * 24;
          ctx.beginPath();
          ctx.moveTo(-42 - offset, 20);
          ctx.lineTo(-12 - offset, -14);
          ctx.lineTo(18 - offset, 20);
          ctx.stroke();
        }
      } else if (item.type === 'revengeFinish') {
        const radius = 46 + progress * 138;
        ctx.globalAlpha = alpha * 0.18;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.78, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = color;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.arc(0, 0, radius, -Math.PI * 0.1, Math.PI * 1.36);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        for (let index = 0; index < 8; index += 1) {
          const angle = index / 8 * Math.PI * 2 - progress * 0.55;
          const inner = radius * 0.44;
          const outer = radius * 1.12;
          ctx.beginPath();
          ctx.moveTo(Math.cos(angle) * inner, Math.sin(angle) * inner);
          ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer);
          ctx.stroke();
        }
      }
      ctx.restore();
    });
  }

  drawBattleForeground(battle) {
    const ctx = this.ctx;
    const time = this.platform.now();
    ctx.save();
    if (battle.map.id === 'rooftop') {
      ctx.globalAlpha = 0.18;
      for (let index = 0; index < 6; index += 1) {
        const x = (index * 240 + time / 8) % 1500 - 120;
        ctx.fillStyle = index % 2 ? '#72f1ff' : '#ff7bd5';
        ctx.fillRect(x, 545 + index % 2 * 14, 90, 3);
      }
    } else if (battle.map.id === 'desert') {
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#ffe3a0';
      for (let index = 0; index < 18; index += 1) {
        const x = (index * 97 + time / 14) % 1400 - 60;
        const y = 180 + (index * 41) % 370;
        ctx.fillRect(x, y, 22, 2);
      }
    } else if (battle.map.id === 'fogbase') {
      for (let index = 0; index < 12; index += 1) {
        const x = (index * 137 + time / (20 + index)) % 1430 - 80;
        const y = 170 + (index * 51) % 350;
        ctx.globalAlpha = 0.07 + index % 3 * 0.03;
        ctx.fillStyle = '#edf5f0';
        ctx.beginPath();
        ctx.ellipse(x, y, 85 + index % 4 * 18, 18 + index % 3 * 7, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (battle.map.id === 'space') {
      for (let index = 0; index < 16; index += 1) {
        const x = (index * 113 + time / (index % 3 + 5)) % 1380 - 50;
        const y = 130 + (index * 47) % 410;
        ctx.globalAlpha = 0.18 + index % 4 * 0.08;
        ctx.strokeStyle = index % 3 ? '#b66dff' : '#ffffff';
        ctx.lineWidth = 2 + index % 2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - 18 - index % 4 * 8, y + 10);
        ctx.stroke();
      }
    } else {
      ctx.globalAlpha = 0.5;
      ctx.fillStyle = '#ffffff';
      for (let index = 0; index < 35; index += 1) {
        const x = (index * 79 + time / 24) % 1320 - 20;
        const y = (index * 47 + time / 45) % 570;
        ctx.beginPath();
        ctx.arc(x, y, 2 + index % 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 0.16;
      ctx.strokeStyle = '#dffaff';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(1110, 570);
      ctx.lineTo(1180, 250);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawHealthBar(player, x, y, align) {
    const w = 345;
    const h = 68;
    const left = align === 'right' ? x - w : x;
    const avatarX = align === 'right' ? left + w - 38 : left + 38;
    const contentLeft = align === 'right' ? left + 18 : left + 75;
    const contentRight = align === 'right' ? left + w - 75 : left + w - 18;
    const ctx = this.ctx;
    ctx.save();
    ctx.shadowColor = 'rgba(4,12,25,0.4)';
    ctx.shadowBlur = 16;
    ctx.shadowOffsetY = 5;
    roundedRect(ctx, left, y, w, h, 22);
    const card = ctx.createLinearGradient(left, y, left, y + h);
    card.addColorStop(0, 'rgba(31,58,91,0.96)');
    card.addColorStop(1, 'rgba(12,27,49,0.96)');
    ctx.fillStyle = card;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = player.id === 'player' ? 'rgba(85,214,190,0.55)' : 'rgba(255,107,107,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(avatarX, y + h / 2, 25, 0, Math.PI * 2);
    ctx.fillStyle = player.color;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawText(ctx, player.id === 'player' ? 'A' : 'B', avatarX, y + h / 2, 16, '#17324f', 'center', 900);
    drawText(ctx, player.name, align === 'right' ? contentRight : contentLeft, y + 20, 19, '#ffffff', align, 800);
    drawText(ctx, `${player.health}`, align === 'right' ? contentLeft : contentRight, y + 20, 17, '#ffffff', align === 'right' ? 'left' : 'right', 900);
    const barLeft = align === 'right' ? contentLeft : contentLeft;
    const barWidth = contentRight - contentLeft;
    roundedRect(ctx, barLeft, y + 38, barWidth, 14, 7);
    ctx.fillStyle = 'rgba(3,12,24,0.72)';
    ctx.fill();
    const displayedHealth = clamp(player.displayHealth == null ? player.health : player.displayHealth, 0, 100);
    roundedRect(ctx, barLeft + 2, y + 40, (barWidth - 4) * displayedHealth / 100, 10, 5);
    ctx.fillStyle = 'rgba(239,71,111,0.92)';
    ctx.fill();
    roundedRect(ctx, barLeft + 2, y + 40, (barWidth - 4) * player.health / 100, 10, 5);
    const healthGradient = ctx.createLinearGradient(barLeft, 0, barLeft + barWidth, 0);
    healthGradient.addColorStop(0, player.health > 25 ? '#3fe7a5' : '#ff5974');
    healthGradient.addColorStop(1, player.health > 55 ? '#42c8ff' : COLORS.yellow);
    ctx.fillStyle = healthGradient;
    ctx.fill();
    ctx.restore();
  }

  drawBattleHud(battle) {
    this.drawHealthBar(battle.players[0], 24, 20, 'left');
    this.drawHealthBar(battle.players[1], WIDTH - 24, 20, 'right');
    const ctx = this.ctx;
    ctx.save();
    roundedRect(ctx, 478, 16, 324, 82, 25);
    const turnGradient = ctx.createLinearGradient(478, 16, 802, 98);
    turnGradient.addColorStop(0, 'rgba(21,42,70,0.97)');
    turnGradient.addColorStop(0.5, 'rgba(43,76,112,0.97)');
    turnGradient.addColorStop(1, 'rgba(21,42,70,0.97)');
    ctx.fillStyle = turnGradient;
    ctx.fill();
    ctx.strokeStyle = battle.turn === 0 ? COLORS.yellow : '#7dd3fc';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
    const windDirection = Math.abs(battle.wind) < 0.3 ? '无风' : battle.wind > 0 ? '风向 >' : '< 风向';
    drawText(ctx, `第 ${battle.round} 回合 · 击败对手结束`, WIDTH / 2, 35, 14, '#bcd2eb', 'center', 700);
    drawText(ctx, battle.turn === 0 ? '你的回合' : '对手回合', WIDTH / 2 - 28, 63, 21, battle.turn === 0 ? COLORS.yellow : '#ffffff', 'center', 900);
    drawText(
      ctx,
      `${Math.ceil(battle.turnTime)}`,
      WIDTH / 2 + 86,
      63,
      battle.turnTime <= 2 ? 34 : 29,
      battle.turnTime <= 2 ? '#ff5974' : '#ffffff',
      'center',
      900
    );
    drawText(ctx, '秒', WIDTH / 2 + 108, 66, 12, '#bcd2eb', 'left', 600);
    const mapStatus = battle.map.id === 'space'
      ? `低重力 ${(battle.map.gravityScale || 1).toFixed(2)}G · ${windDirection} ${Math.abs(battle.wind).toFixed(1)}级`
      : battle.map.id === 'fogbase'
        ? `浓雾隐匿 · ${windDirection} ${Math.abs(battle.wind).toFixed(1)}级`
        : `${windDirection} ${Math.abs(battle.wind).toFixed(1)}级`;
    drawText(ctx, mapStatus, WIDTH / 2, 86, 13, '#dbeafe', 'center', 700);
    const hideFirstShotMessage = battle.onboardingStage === 1 && !battle.turnTimerStarted;
    const tutorialVisible = Boolean(this.battleScene && this.battleScene.tutorialVisible);
    const showBattleMessage = !hideFirstShotMessage && !tutorialVisible && !battle.shotCoach;
    if (showBattleMessage) {
      roundedRect(ctx, 465, 111, 350, 42, 21);
      ctx.fillStyle = 'rgba(10,24,43,0.72)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.stroke();
      drawText(ctx, battle.message, WIDTH / 2, 132, 18, '#ffffff', 'center', 700);
    }
    if (battle.shotCoach) {
      const coach = battle.shotCoach;
      const maxLife = coach.maxLife || 2.8;
      const alpha = clamp(coach.life / maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = Math.min(1, 0.22 + alpha);
      roundedRect(ctx, 443, 116, 394, 66, 18);
      ctx.fillStyle = 'rgba(8,21,38,0.88)';
      ctx.fill();
      ctx.strokeStyle = coach.color || COLORS.yellow;
      ctx.lineWidth = 2;
      ctx.stroke();
      drawText(ctx, `弹道教练 · ${coach.title}`, 467, 140, 17, coach.color || COLORS.yellow, 'left', 900);
      drawText(ctx, coach.detail, 467, 164, 15, '#dbeafe', 'left', 700);
      drawText(ctx, coach.progress || '下一炮调整', 812, 164, 14, '#ffffff', 'right', 800);
      ctx.restore();
    }

    if (battle.phase !== 'finished' && battle.players[0].health > 0) {
      const aimingEnabled = battle.phase === 'aim' && battle.turn === 0;
      ctx.save();
      ctx.shadowColor = 'rgba(3,10,24,0.42)';
      ctx.shadowBlur = 22;
      ctx.shadowOffsetY = 7;
      roundedRect(ctx, 20, 582, 1240, 122, 26);
      const dock = ctx.createLinearGradient(20, 582, 20, 704);
      dock.addColorStop(0, 'rgba(37,64,96,0.98)');
      dock.addColorStop(1, 'rgba(12,26,47,0.98)');
      ctx.fillStyle = dock;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(145,199,244,0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
      [462, 674, 808, 985].forEach((x) => {
        ctx.beginPath();
        ctx.moveTo(x, 598);
        ctx.lineTo(x, 689);
        ctx.strokeStyle = 'rgba(255,255,255,0.1)';
        ctx.stroke();
      });
      ctx.restore();
      drawText(ctx, '武器', 38, 596, 12, '#8fb6dc', 'left', 700);
      const visibleWeaponIds = battle.onboardingStage === 1
        ? ['pistol']
        : battle.onboardingStage === 2
          ? ['pistol', 'rifle']
          : WEAPON_ORDER;
      visibleWeaponIds.forEach((id, index) => {
        const weaponIndex = WEAPON_ORDER.indexOf(id);
        const selected = index === battle.weaponIndex;
        const rocketAmmo = battle.players[0].ammo.rocket;
        this.weaponButton(`weapon-${id}`, id, 36 + index * 84, 605, 76, 84, () => battle.selectWeapon(weaponIndex), {
          selected: weaponIndex === battle.weaponIndex,
          ammo: id === 'rocket' ? rocketAmmo : null,
          opportunity: id === 'rocket' && rocketAmmo > 0 && battle.players[1].health <= WEAPONS.rocket.damage
            ? '终结'
            : null,
          disabled: !aimingEnabled ||
            !battle.isWeaponUnlocked(id) ||
            (id === 'rocket' && battle.players[0].ammo.rocket === 0)
        });
      });
      const battleSkin = this.resolveBattleCharacter(battle.players[0]);
      const ammoFx = getElementEffect(battle.weapon.element);
      drawText(
        ctx,
        `${battle.weapon.name} · ${ammoFx ? ammoFx.projectileName : '标准炮弹'}`,
        482,
        616,
        18,
        battle.weapon.color,
        'left',
        900
      );
      drawText(ctx, `皮肤 · ${battleSkin.name}`, 482, 644, 13, battleSkin.color, 'left', 800);
      const tacticalVisible = !battle.onboardingStage && !battle.online;
      if (tacticalVisible) {
        const knifeReady = battle.canUseTacticalAction('knife');
        const chainsawReady = battle.canUseTacticalAction('chainsaw');
        this.battleControlButton('dashSlash', '刀·冲刺', 482, 654, 82, 34, () => battle.useDashSlash(), {
          size: 13,
          accent: '#216d83',
          disabled: !aimingEnabled || !knifeReady
        });
        this.battleControlButton(
          'chainsawRush',
          battle.mode === 'campaign' ? '锯·强拆' : '锯·活动',
          570,
          654,
          82,
          34,
          () => battle.useChainsawRush(),
          {
            size: 13,
            accent: '#8b5728',
            disabled: !aimingEnabled || !chainsawReady
          }
        );
      } else if (battle.map.id === 'fogbase') {
        this.battleControlButton(
          'fireFlare',
          battle.players[0].ammo.flare ? '发射照明弹 ×1' : '照明弹已使用',
          482,
          656,
          170,
          34,
          () => battle.fireFlare(),
          {
            size: 14,
            accent: '#9a5c22',
            disabled: !aimingEnabled || !battle.players[0].ammo.flare
          }
        );
      } else if (battle.weapon.id === 'rocket') {
        const rocketAmmo = battle.players[0].ammo.rocket;
        const executeWindow = rocketAmmo > 0 && battle.players[1].health <= battle.weapon.damage;
        drawText(
          ctx,
          rocketAmmo > 0
            ? executeWindow ? '火箭 ×1 · 终结窗口' : '火箭 ×1 · 大范围爆破'
            : '火箭已用尽，切换其他炮械',
          482,
          673,
          13,
          rocketAmmo > 0 ? executeWindow ? COLORS.yellow : '#ffd0a8' : '#bcd2eb',
          'left',
          800
        );
      } else {
        drawText(ctx, `伤害 ${battle.weapon.damage}`, 482, 673, 13, '#ffffff', 'left', 700);
      }
      if (battle.onboardingStage !== 1) {
        const dodgeWindow = battle.isBotDodgeWindow && battle.isBotDodgeWindow();
        const canMove = battle.canMovePlayer(0);
        const moveTitle = dodgeWindow ? '紧急闪避' : battle.turn === 0 && battle.phase === 'aim' ? '回合走位' : '移动锁定';
        const moveStatus = dodgeWindow
          ? `剩 ${(battle.dodgeState && Math.ceil(battle.dodgeState.remaining)) || 0}`
          : battle.turn === 0 && battle.phase === 'aim' ? '∞ 无限' : '等待机会';
        drawText(ctx, moveTitle, 692, 596, 12, dodgeWindow ? '#ffd0b2' : canMove ? '#8fb6dc' : '#8096ad', 'left', 700);
        drawText(ctx, moveStatus, 790, 596, 12, dodgeWindow ? COLORS.yellow : canMove ? COLORS.green : '#8096ad', 'right', 800);
        this.battleControlButton('moveLeft', '◀', 680, 610, 62, 72, () => battle.requestMove(-30), {
          size: 27,
          accent: '#2b6f78',
          holdMove: -1,
          disabled: !canMove
        });
        this.battleControlButton('moveRight', '▶', 748, 610, 62, 72, () => battle.requestMove(30), {
          size: 27,
          accent: '#2b6f78',
          holdMove: 1,
          disabled: !canMove
        });
      } else {
        drawText(ctx, '新手保护', 692, 628, 14, '#8fb6dc', 'center', 700);
        drawText(ctx, '首炮必中', 692, 662, 20, COLORS.yellow, 'center', 900);
      }
      drawText(ctx, '射击参数', 826, 596, 12, '#8fb6dc', 'left', 700);
      drawText(ctx, '角度', 826, 626, 13, '#bcd2eb', 'left', 600);
      drawText(ctx, `${Math.round(battle.angle)}°`, 960, 626, 24, '#ffffff', 'right', 900);
      drawText(ctx, '力度', 826, 666, 13, '#bcd2eb', 'left', 600);
      drawText(ctx, `${Math.round(battle.power)}%`, 960, 666, 24, COLORS.yellow, 'right', 900);
      const charge = battle.chargeRatio ? battle.chargeRatio() : clamp((battle.power - 20) / 80, 0, 1);
      roundedRect(ctx, 826, 680, 134, 8, 4);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.fill();
      roundedRect(ctx, 826, 680, 134 * charge, 8, 4);
      const chargeGradient = ctx.createLinearGradient(826, 680, 960, 680);
      chargeGradient.addColorStop(0, '#42c8ff');
      chargeGradient.addColorStop(0.62, COLORS.yellow);
      chargeGradient.addColorStop(1, '#ff6b35');
      ctx.fillStyle = chargeGradient;
      ctx.fill();
      if (charge >= 0.94) {
        drawText(ctx, '满力', 966, 684, 13, '#ffef9a', 'left', 900);
      }
      drawText(ctx, battle.onboardingStage === 1 ? '首次拖动自动校准命中' : '拖动战场瞄准 · 松手发射', 1003, 596, 12, COLORS.yellow, 'left', 700);
      if (battle.onboardingStage !== 1) {
        this.battleControlButton('angleDown', '角度 −', 1002, 614, 112, 34, () => battle.adjustAngle(-3), { accent: '#365b86', disabled: !aimingEnabled });
        this.battleControlButton('angleUp', '角度 +', 1122, 614, 112, 34, () => battle.adjustAngle(3), { accent: '#365b86', disabled: !aimingEnabled });
        this.battleControlButton('powerDown', '力度 −', 1002, 655, 112, 34, () => battle.adjustPower(-5), { accent: '#7b5c28', disabled: !aimingEnabled });
        this.battleControlButton('powerUp', '力度 +', 1122, 655, 112, 34, () => battle.adjustPower(5), { accent: '#7b5c28', disabled: !aimingEnabled });
      } else {
        drawText(ctx, '首次有效拖动自动校准命中', 1118, 650, 15, '#9ff2d0', 'center', 800);
      }
    }
    if (battle.dragging && battle.dragPoint) {
      const charge = battle.chargeRatio ? battle.chargeRatio() : clamp((battle.power - 20) / 80, 0, 1);
      this.panel(72, 455, 280, 108, 0.84);
      drawText(this.ctx, `角度 ${Math.round(battle.angle)}°`, 92, 480, 20, '#ffffff', 'left', 800);
      drawText(this.ctx, `力度 ${Math.round(battle.power)}%`, 92, 514, 20, COLORS.yellow, 'left', 800);
      roundedRect(this.ctx, 92, 532, 220, 10, 5);
      this.ctx.fillStyle = 'rgba(255,255,255,0.16)';
      this.ctx.fill();
      roundedRect(this.ctx, 92, 532, 220 * charge, 10, 5);
      this.ctx.fillStyle = charge >= 0.94 ? '#ff6b35' : charge >= 0.72 ? COLORS.yellow : '#42c8ff';
      this.ctx.fill();
      drawText(
        this.ctx,
        charge >= 0.94 ? '满力开炮' : charge >= 0.72 ? '高能蓄力' : '继续拉满',
        326,
        539,
        14,
        charge >= 0.94 ? '#ffef9a' : '#dbeafe',
        'right',
        800
      );
    }
    this.battleControlButton('quitBattle', '退出', 1190, 112, 66, 38, () => this.leaveOnlineRoom(), {
      size: 14,
      accent: '#59384d'
    });
  }

  renderResult() {
    if (this.result && this.result.mode === 'campaign') {
      this.renderCampaignResult();
      return;
    }
    if (this.result && this.result.series && !this.result.series.complete) {
      this.renderSeriesIntermission();
      return;
    }
    this.renderCoreResult();
    return;
  }

  renderSeriesIntermission() {
    const result = this.result;
    const series = result.series;
    this.drawBackground(result.won ? '#173f43' : '#392f50', result.won ? '#38765d' : '#71475c');
    drawText(this.ctx, `第 ${series.gameIndex} 局结束`, WIDTH / 2, 102, 54, '#ffffff', 'center', 900);
    drawText(
      this.ctx,
      result.won ? '拿下一局，保持手感' : '还有翻盘机会，调整弹道再战',
      WIDTH / 2,
      158,
      21,
      '#dbeafe',
      'center',
      700
    );
    this.panel(245, 205, 790, 250, 0.92);
    drawText(this.ctx, '三局两胜', WIDTH / 2, 250, 19, '#bcd2eb', 'center', 700);
    drawText(this.ctx, `${series.score[0]}  :  ${series.score[1]}`, WIDTH / 2, 330, 72, COLORS.yellow, 'center', 900);
    drawText(this.ctx, '我方', 455, 385, 18, '#9ff2d0', 'center', 700);
    drawText(this.ctx, '对方', 825, 385, 18, '#ffb6c4', 'center', 700);
    drawText(
      this.ctx,
      `本局获得 ${result.reward.coins} 金币  +${result.reward.exp} 经验`,
      WIDTH / 2,
      430,
      20,
      '#ffffff',
      'center',
      700
    );
    this.button(
      'seriesNext',
      this.seriesWaiting ? '已准备，等待好友' : '准备下一局',
      405,
      520,
      470,
      76,
      () => this.startNextSeriesGame(),
      {
        primary: !this.seriesWaiting,
        size: 27,
        disabled: this.seriesWaiting
      }
    );
    this.button('seriesHome', '退出系列赛', 500, 625, 280, 50, () => this.leaveOnlineRoom(), {
      size: 19
    });
  }

  renderCampaignResult() {
    const result = this.result;
    const stage = result.stage;
    this.drawBackground(result.won ? '#173f43' : '#392f50', result.won ? '#38765d' : '#71475c');
    drawText(this.ctx, result.won ? '关卡完成' : '挑战失败', WIDTH / 2, 100, 58, result.won ? COLORS.yellow : '#ffffff', 'center', 900);
    drawText(this.ctx, `第${stage.id}关 · ${stage.name}`, WIDTH / 2, 158, 22, '#dbeafe', 'center', 700);
    this.panel(220, 195, 840, 245, 0.92);
    const stars = result.reward.stars || 0;
    drawText(this.ctx, '★'.repeat(stars) + '☆'.repeat(3 - stars), WIDTH / 2, 250, 52, COLORS.yellow, 'center', 900);
    const goals = [
      ['完成关卡', result.won],
      ['剩余血量 ≥ 50%', result.won && result.playerHealth >= 50],
      [`${stage.targetRounds}回合内完成`, result.won && result.rounds <= stage.targetRounds]
    ];
    goals.forEach((goal, index) => {
      const x = 350 + index * 290;
      drawText(this.ctx, goal[1] ? '✓' : '—', x, 325, 28, goal[1] ? COLORS.green : '#8394a8', 'center', 900);
      drawText(this.ctx, goal[0], x, 360, 15, '#c9d9e8', 'center', 600);
    });
    drawText(
      this.ctx,
      result.won
        ? `获得 ${result.reward.coins} 金币${result.reward.firstClear ? ' · 首通奖励' : ' · 重复奖励30%'}`
        : '免费重开不限次数，或观看视频保留当前战场复活',
      WIDTH / 2,
      410,
      20,
      result.won ? COLORS.yellow : '#dbeafe',
      'center',
      800
    );
    if (result.reward.chapterReward) {
      drawText(this.ctx, `章节称号已解锁并装备：${result.reward.chapterReward}`, WIDTH / 2, 458, 18, '#9ff2d0', 'center', 800);
    }
    if (result.won) {
      const hasNext = stage.id < 15;
      this.button(
        'campaignNext',
        hasNext ? `进入第${stage.id + 1}关` : '返回章节地图',
        250,
        515,
        350,
        72,
        () => hasNext ? this.startCampaignStage(stage.id + 1) : this.setScreen('campaign'),
        { primary: true, size: 25 }
      );
      this.button('campaignReplay', '再次挑战', 680, 515, 350, 72, () => this.startCampaignStage(stage.id), {
        color: COLORS.orange,
        textColor: '#ffffff',
        size: 25
      });
    } else {
      this.button('campaignRetry', '免费重新挑战', 170, 515, 300, 72, () => this.startCampaignStage(stage.id), {
        primary: true,
        size: 24
      });
      this.button(
        'campaignRevive',
        this.battle && this.battle.revived ? '本关已使用复活' : '看视频原地复活',
        490,
        515,
        300,
        72,
        () => this.reviveCampaign(),
        {
          color: COLORS.green,
          textColor: COLORS.ink,
          size: 22,
          disabled: Boolean(this.battle && this.battle.revived)
        }
      );
      this.button('campaignBack', '返回关卡', 810, 515, 300, 72, () => this.setScreen('campaign'), {
        size: 22
      });
    }
    this.button('campaignHome', '返回首页', 500, 625, 280, 50, () => this.setScreen('home'), { size: 19 });
  }

  renderCoreResult() {
    const result = this.result;
    const moments = this.resultMoments(result);
    const goal = this.nextResultGoal(result);
    const actionCopy = this.resultActionCopy(result, goal);
    this.drawBackground(result.won ? '#163f51' : '#392f50', result.won ? '#3d8068' : '#71475c');
    drawText(this.ctx, result.won ? '胜利！' : '惜败', WIDTH / 2, 105, 68, result.won ? COLORS.yellow : '#ffffff', 'center', 900);
    drawText(this.ctx, result.won ? '分享战绩，邀请好友来复仇' : '调整角度，再来一局就能翻盘', WIDTH / 2, 165, 22, '#dbeafe', 'center', 500);
    const badgeWidth = moments.length === 1 ? 220 : moments.length === 2 ? 190 : 170;
    const totalBadgeWidth = moments.length * badgeWidth + (moments.length - 1) * 16;
    const badgeStartX = WIDTH / 2 - totalBadgeWidth / 2;
    moments.forEach((label, index) => {
      const x = badgeStartX + index * (badgeWidth + 16);
      roundedRect(this.ctx, x, 182, badgeWidth, 34, 17);
      this.ctx.fillStyle = index === 0 ? 'rgba(255,210,63,0.2)' : 'rgba(66,200,255,0.14)';
      this.ctx.fill();
      this.ctx.strokeStyle = index === 0 ? 'rgba(255,224,102,0.78)' : 'rgba(130,210,255,0.38)';
      this.ctx.stroke();
      drawText(
        this.ctx,
        index === 0 ? `名场面 · ${label}` : label,
        x + badgeWidth / 2,
        199,
        15,
        index === 0 ? COLORS.yellow : '#dbeafe',
        'center',
        800
      );
    });
    const mastery = result.reward.weaponMastery && result.reward.weaponMastery.primary;
    const hasMastery = Boolean(mastery && mastery.mastery);
    this.panel(210, 210, 860, hasMastery ? 300 : 270, 0.9);
    const accuracy = result.shots ? Math.round(result.hits / result.shots * 100) : 0;
    const stats = [
      ['造成伤害', result.damage],
      ['命中率', `${accuracy}%`],
      ['最佳一击', result.bestHit],
      ['最高连击', `${Math.max(0, result.hitStreak || 0)}连`],
      ['对局回合', result.rounds]
    ];
    stats.forEach((item, index) => {
      const x = stats.length === 5 ? 285 + index * 168 : 285 + index * 205;
      drawText(this.ctx, item[0], x, 285, 17, '#bcd2eb', 'center', 500);
      drawText(this.ctx, String(item[1]), x, 340, stats.length === 5 ? 34 : 38, '#ffffff', 'center', 900);
    });
    roundedRect(this.ctx, 295, 374, 690, 42, 18);
    this.ctx.fillStyle = 'rgba(255,255,255,0.08)';
    this.ctx.fill();
    this.ctx.strokeStyle = `${goal.accent}aa`;
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
    drawText(this.ctx, `下局目标 · ${goal.title}`, 326, 395, 18, goal.accent, 'left', 900);
    drawText(this.ctx, goal.progress, 954, 395, 17, '#ffffff', 'right', 800);
    if (hasMastery) {
      const masteryStatus = mastery.mastery;
      const masteryY = 424;
      roundedRect(this.ctx, 338, masteryY, 604, 44, 10);
      this.ctx.fillStyle = 'rgba(255,255,255,0.07)';
      this.ctx.fill();
      this.ctx.strokeStyle = mastery.leveledUp ? 'rgba(255,224,102,0.82)' : 'rgba(159,242,208,0.58)';
      this.ctx.lineWidth = 1.5;
      this.ctx.stroke();
      drawText(
        this.ctx,
        mastery.leveledUp
          ? `${mastery.weaponName} 熟练升级 Lv.${masteryStatus.level}`
          : `${mastery.weaponName} 熟练 +${mastery.pointsGained}`,
        354,
        masteryY + 13,
        13,
        mastery.leveledUp ? COLORS.yellow : '#9ff2d0',
        'left',
        800
      );
      const label = masteryStatus.nextThreshold == null
        ? '已满级'
        : `${masteryStatus.points}/${masteryStatus.nextThreshold}`;
      drawText(this.ctx, label, 926, masteryY + 13, 13, '#ffffff', 'right', 700);
      roundedRect(this.ctx, 354, masteryY + 26, 572, 9, 4.5);
      this.ctx.fillStyle = 'rgba(255,255,255,0.12)';
      this.ctx.fill();
      roundedRect(this.ctx, 354, masteryY + 26, 572 * masteryStatus.progress, 9, 4.5);
      this.ctx.fillStyle = mastery.leveledUp ? COLORS.yellow : '#49e6d0';
      this.ctx.fill();
    }
    const rewardBonusLabels = [];
    if (result.reward.shareChallengeBonus) {
      rewardBonusLabels.push(`好友挑战 +${result.reward.shareChallengeBonus} 金币`);
    }
    (result.reward.resultBonusClaims || []).forEach((claim) => {
      rewardBonusLabels.push(`${claim.title} +${claim.coins} 金币`);
    });
    const hasRewardBonus = rewardBonusLabels.length > 0;
    const rewardY = hasMastery ? (hasRewardBonus ? 497 : 486) : (hasRewardBonus ? 462 : 452);
    drawText(
      this.ctx,
      `获得 ${result.reward.coins * (this.rewardDoubled ? 2 : 1)} 金币  +${result.reward.exp} 经验`,
      WIDTH / 2,
      rewardY,
      23,
      COLORS.yellow,
      'center',
      800
    );
    if (hasRewardBonus) {
      drawText(
        this.ctx,
        rewardBonusLabels.join('  ·  '),
        WIDTH / 2,
        hasMastery ? 475 : 442,
        16,
        '#9ff2d0',
        'center',
        800
      );
    }
    const showAd = this.canOfferDoubleReward();
    const rematchLayout = showAd ? RESULT_ACTION_LAYOUT.rematch : { x: 245, y: 520, w: 350, h: 78 };
    const shareLayout = showAd ? RESULT_ACTION_LAYOUT.share : { x: 685, y: 520, w: 350, h: 78 };
    this.button('rematch', actionCopy.rematch, rematchLayout.x, rematchLayout.y, rematchLayout.w, rematchLayout.h, () => {
      this.analytics.track('result_action', {
        action: 'rematch',
        mode: result.mode,
        goal: goal.title,
        cta: actionCopy.rematch
      });
      this.startBattle(result.mode);
    }, {
      primary: true,
      size: 29
    });
    this.button('shareResult', actionCopy.share, shareLayout.x, shareLayout.y, shareLayout.w, shareLayout.h, () => {
      this.analytics.track('result_action', {
        action: 'share',
        mode: result.mode,
        goal: goal.title,
        cta: actionCopy.share
      });
      this.shareResult();
    }, {
      color: COLORS.orange,
      textColor: '#ffffff',
      size: 29
    });
    if (showAd) {
      const adStatus = this.storage.getRewardedAdStatus();
      const ad = RESULT_ACTION_LAYOUT.ad;
      this.button(
        'doubleReward',
        `看视频金币翻倍 · 剩${adStatus.remaining}次`,
        ad.x,
        ad.y,
        ad.w,
        ad.h,
        () => this.doubleReward(),
        {
          color: COLORS.green,
          textColor: COLORS.ink,
          size: 19
        }
      );
    }
    this.button('resultHome', '返回首页', 500, 630, 280, 52, () => this.setScreen('home'), { size: 20 });
  }

  renderLegacyResult() {
    this.drawBackground(this.result.won ? '#163f51' : '#392f50', this.result.won ? '#3d8068' : '#71475c');
    const result = this.result;
    drawText(this.ctx, result.won ? '胜利！' : '惜败', WIDTH / 2, 95, 68, result.won ? COLORS.yellow : '#ffffff', 'center', 900);
    drawText(
      this.ctx,
      result.won ? '这一炮值得发到群里' : '失败也有奖励，再战一局就翻盘',
      WIDTH / 2,
      157,
      23,
      '#dbeafe',
      'center',
      500
    );
    this.panel(200, 205, 880, 260, 0.9);
    const accuracy = result.shots ? Math.round(result.hits / result.shots * 100) : 0;
    const stats = [
      ['造成伤害', result.damage],
      ['命中率', `${accuracy}%`],
      ['最佳一击', result.bestHit],
      ['对局回合', result.rounds]
    ];
    stats.forEach((item, index) => {
      const x = 270 + index * 205;
      drawText(this.ctx, item[0], x, 278, 17, '#bcd2eb', 'center', 500);
      drawText(this.ctx, String(item[1]), x, 335, 38, '#ffffff', 'center', 900);
    });
    drawText(this.ctx, `获得 ${result.reward.coins * (this.rewardDoubled ? 2 : 1)} 金币  +${result.reward.exp} 经验`, WIDTH / 2, 410, 22, COLORS.yellow, 'center', 800);
    this.button('rematch', '再来一局', 195, 515, 280, 72, () => this.startBattle(result.mode), { primary: true, size: 27 });
    this.button('shareResult', '分享战绩', 500, 515, 280, 72, () => this.shareResult(), {
      color: COLORS.orange,
      textColor: '#ffffff',
      size: 27
    });
    this.button('doubleReward', this.rewardDoubled ? '双倍奖励已领取' : '看视频金币翻倍', 805, 515, 280, 72, () => this.doubleReward(), {
      color: COLORS.green,
      textColor: COLORS.ink,
      size: 22,
      disabled: this.rewardDoubled
    });
    this.button('resultHome', '返回首页', 500, 620, 280, 54, () => this.setScreen('home'), { size: 20 });
  }

  renderArsenal() {
    this.drawBackground('#162a46', '#46526d');
    this.topBar('炮械库', () => this.setScreen('home'));
    drawText(this.ctx, '升级仅在闯关、人机和机器人匹配生效 · 好友/PVP统一基础属性', 55, 112, 17, '#bcd2eb', 'left', 600);
    const classNames = {
      light: '轻型炮',
      burst: '速射炮',
      rail: '穿甲炮',
      mortar: '迫击炮',
      rocket: '火箭炮'
    };
    const projectileNames = {
      shell: '稳定炮弹',
      pellet: '三发小炮弹',
      railSlug: '磁轨穿甲弹',
      bomb: '弹跳爆破弹',
      rocketShell: '雷霆火箭弹'
    };
    const specialNames = {
      pistol: '完整辅助线',
      rifle: '三连散布',
      sniper: '穿透掩体',
      grenade: '弹跳造坑',
      rocket: '大范围自伤'
    };
    WEAPON_ORDER.forEach((id, index) => {
      const weapon = WEAPONS[id];
      const elementFx = getElementEffect(weapon.element);
      const character = getCharacterForWeapon(id);
      const characterImage = this.assets.elementCharacters &&
        this.assets.elementCharacters[character.id];
      const x = 40 + (index % 3) * 405;
      const y = 130 + Math.floor(index / 3) * 215;
      const level = this.storage.profile.weaponLevels[id] || 1;
      const price = level * 120;
      const currentDamage = Math.round(weapon.damage * (1 + (level - 1) * 0.05));
      const nextDamage = Math.round(weapon.damage * (1 + level * 0.05));
      this.panel(x, y, 380, 205, 0.9);
      roundedRect(this.ctx, x + 20, y + 20, 118, 82, 18);
      this.ctx.fillStyle = 'rgba(255,255,255,0.08)';
      this.ctx.fill();
      this.ctx.strokeStyle = `${weapon.color}88`;
      this.ctx.lineWidth = 2;
      this.ctx.stroke();
      if (characterImage && characterImage.loaded && !characterImage.failed) {
        this.ctx.save();
        this.ctx.shadowColor = character.color;
        this.ctx.shadowBlur = 9;
        this.ctx.drawImage(characterImage, x + 38, y + 20, 78, 78);
        this.ctx.restore();
      } else {
        this.drawWeapon(this.ctx, id, x + 34, y + 38, id === 'rocket' ? 0.56 : 0.62);
      }
      drawText(this.ctx, character.name, x + 151, y + 39, 22, '#ffffff', 'left', 800);
      drawText(
        this.ctx,
        `${weapon.name} · ${elementFx ? elementFx.projectileName : projectileNames[weapon.projectileStyle]}`,
        x + 151,
        y + 68,
        14,
        weapon.color,
        'left',
        700
      );
      drawText(
        this.ctx,
        level >= 5
          ? `PVE伤害 ${currentDamage} · 已满级`
          : `PVE伤害 ${currentDamage} → ${nextDamage} · ${specialNames[id]}`,
        x + 151,
        y + 92,
        14,
        '#bcd2eb',
        'left',
        500
      );
      drawText(this.ctx, weapon.description, x + 24, y + 121, 14, '#dbeafe', 'left', 500);
      const mastery = this.storage.getWeaponMasteryStatus(id);
      const masteryProgress = mastery.nextThreshold == null
        ? '熟练满级'
        : `熟练 ${mastery.points}/${mastery.nextThreshold}`;
      drawText(this.ctx, `熟练 Lv.${mastery.level} · ${masteryProgress}`, x + 24, y + 143, 13, '#9ff2d0', 'left', 700);
      this.button(`upgrade-${id}`, level >= 5 ? `Lv.${level} 已满级` : `Lv.${level} · 升级 ${price} 金币`, x + 24, y + 164, 332, 28, () => {
        if (this.storage.upgradeWeapon(id)) this.showToast(`${weapon.name} 升级成功`);
        else this.showToast(level >= 5 ? '武器已满级' : '金币不足，可通过对战或任务获取');
      }, {
        primary: level < 5 && this.storage.profile.coins >= price,
        size: 15,
        radius: 12,
        disabled: level >= 5
      });
    });
    this.panel(445, 560, 790, 118, 0.88);
    drawText(this.ctx, '外观工坊（接口预留）', 475, 584, 18, COLORS.yellow, 'left', 900);
    const cosmetics = ['炮身皮肤', '炮弹皮肤', '尾迹', '爆炸特效', '胜利动作'];
    cosmetics.forEach((label, index) => {
      const x = 475 + index * 145;
      roundedRect(this.ctx, x, 607, 126, 42, 12);
      this.ctx.fillStyle = index === 0 ? 'rgba(114,221,247,0.18)' : 'rgba(255,255,255,0.07)';
      this.ctx.fill();
      this.ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      this.ctx.stroke();
      drawText(this.ctx, label, x + 63, 628, 14, '#dceafa', 'center', 700);
    });
    drawText(this.ctx, 'PVE有成长，PVP归一化；付费与外观不改变好友战伤害', 60, 632, 15, '#9ebbd8', 'left', 600);
    this.button('openShop', '进入真实外观商城', 60, 566, 330, 54, () => {
      this.analytics.track('shop_view', { source: 'arsenal' });
      this.setScreen('shop');
    }, {
      color: COLORS.orange,
      textColor: '#ffffff',
      size: 21
    });
  }

  renderLeaderboard() {
    this.drawBackground('#152640', '#384d68');
    this.topBar('好友胜场榜', () => this.setScreen('home'));
    const rows = this.service.buildLeaderboard(this.storage.profile);
    rows.forEach((row, index) => {
      const y = 125 + index * 94;
      this.panel(180, y, 920, 74, row.me ? 0.98 : 0.82);
      drawText(this.ctx, `${index + 1}`, 230, y + 37, 27, index < 3 ? COLORS.yellow : '#ffffff', 'center', 900);
      this.ctx.beginPath();
      this.ctx.arc(305, y + 37, 25, 0, Math.PI * 2);
      this.ctx.fillStyle = row.me ? COLORS.green : '#6685a6';
      this.ctx.fill();
      drawText(this.ctx, row.name.slice(0, 1), 305, y + 37, 18, COLORS.ink, 'center', 900);
      drawText(this.ctx, row.name, 360, y + 37, 22, row.me ? COLORS.yellow : '#ffffff', 'left', 800);
      drawText(this.ctx, `${row.wins} 胜`, 820, y + 37, 21, '#ffffff', 'right', 700);
      drawText(this.ctx, `最高 ${row.streak} 连胜`, 1035, y + 37, 17, '#bcd2eb', 'right', 500);
    });
    this.button('rankInvite', '邀请好友冲榜', 455, 620, 370, 62, () => {
      this.inviteFriend();
    }, { color: COLORS.orange, textColor: '#ffffff', size: 24 });
  }

  renderTasks() {
    this.storage.refreshTasksIfNeeded();
    this.drawBackground('#17334a', '#3c665d');
    this.topBar('每日任务', () => this.setScreen('home'));
    drawText(this.ctx, '完成任务得金币，好友邀请奖励最高', 55, 120, 17, '#cfe0f6', 'left', 500);
    const visibleTasks = this.storage.tasks.items.filter((task) => (
      task.id !== 'ad1' || this.platform.canShowRewardedAd()
    ));
    visibleTasks.forEach((task, index) => {
      const y = 150 + index * 112;
      this.panel(140, y, 1000, 90, 0.88);
      drawText(this.ctx, task.title, 190, y + 31, 22, '#ffffff', 'left', 800);
      drawText(this.ctx, `进度 ${task.current}/${task.target}`, 190, y + 63, 16, '#bcd2eb', 'left', 500);
      roundedRect(this.ctx, 560, y + 35, 250, 18, 9);
      this.ctx.fillStyle = 'rgba(255,255,255,0.12)';
      this.ctx.fill();
      roundedRect(this.ctx, 560, y + 35, 250 * task.current / task.target, 18, 9);
      this.ctx.fillStyle = COLORS.green;
      this.ctx.fill();
      drawText(this.ctx, `+${task.reward}`, 885, y + 45, 20, COLORS.yellow, 'center', 800);
      const ready = task.current >= task.target && !task.claimed;
      this.button(`claim-${task.id}`, task.claimed ? '已领取' : ready ? '领取' : '未完成', 965, y + 22, 135, 48, () => {
        if (this.storage.claimTask(task.id)) this.showToast(`领取 ${task.reward} 金币`);
      }, {
        primary: ready,
        size: 18,
        radius: 12,
        disabled: !ready
      });
    });
  }

  renderShop() {
    this.drawBackground('#2e2442', '#75425b');
    this.topBar('外观商城', () => this.setScreen('home'));
    drawText(this.ctx, '只展示已有素材、可真实装备的商品；好友/PVP不出售数值优势', WIDTH / 2, 125, 19, '#eadcf4', 'center', 600);
    CATALOG_ITEMS.forEach((item, index) => {
      const x = 195 + index * 450;
      const unlocked = this.storage.isSkinUnlocked(item.id);
      const equipped = this.storage.profile.equippedSkin === item.id;
      const eventEligible = !item.eventId ||
        (
          this.storage.profile.skinEvent &&
          this.storage.profile.skinEvent.firstWeekClaimed
        );
      this.panel(x, 165, 410, 405, 0.92);
      const preview = this.assets.skinPreviews && this.assets.skinPreviews[item.id];
      if (preview && preview.loaded && !preview.failed) {
        this.ctx.drawImage(preview, x + 80, 190, 250, 250);
      }
      drawText(this.ctx, item.name, x + 205, 455, 28, '#ffffff', 'center', 900);
      drawText(this.ctx, item.description, x + 205, 486, 15, '#d9c9e5', 'center', 600);
      this.button(`catalog-preview-${item.id}`, '试射效果', x + 70, 502, 118, 34, () => {
        this.startSkinTryFire(item);
      }, {
        color: 'rgba(75, 201, 255, 0.24)',
        border: '#72ddf7',
        textColor: '#dffaff',
        size: 15,
        radius: 11
      });
      const label = equipped
        ? '已装备'
        : unlocked
          ? '立即装备'
          : eventEligible
            ? `购买并装备 ${item.price}金币`
            : '先完成好友邀请';
      this.button(`catalog-${item.id}`, label, x + 198, 498, 142, 42, () => {
        this.analytics.track('catalog_click', {
          itemId: item.id,
          acquisition: item.acquisition,
          unlocked: unlocked ? 1 : 0
        });
        if (unlocked) {
          this.storage.equipSkin(item.id);
          this.analytics.track('catalog_equip', { itemId: item.id });
          this.showToast(`${item.name}已装备`);
          return;
        }
        if (!eventEligible) {
          this.showToast('先邀请好友真实进房，解锁购买资格');
          this.setScreen('event');
          return;
        }
        if (this.storage.unlockSkin(item.id, item.price)) {
          this.analytics.track('catalog_purchase', {
            itemId: item.id,
            currency: 'coins',
            price: item.price
          });
          this.showToast(`已消费${item.price}金币，${item.name}已装备`);
          return;
        }
        this.showToast(`金币不足，还需${Math.max(0, item.price - this.storage.profile.coins)}金币`);
      }, {
        primary: unlocked && !equipped,
        color: unlocked ? COLORS.green : eventEligible ? COLORS.yellow : COLORS.orange,
        textColor: unlocked ? COLORS.ink : '#ffffff',
        size: 15,
        disabled: equipped
      });
    });
    this.panel(270, 600, 740, 62, 0.82);
    drawText(this.ctx, '商品规则', 310, 631, 18, COLORS.yellow, 'left', 800);
    drawText(this.ctx, '先试射再购买；好友/PVP不增加数值伤害', 430, 631, 16, '#ffffff', 'left', 600);
    if (this.shopPreview) this.renderSkinTryFireModal();
  }

  startSkinTryFire(item) {
    if (!item) return;
    const spec = getSkinTryFireSpec(item.id);
    this.shopPreview = {
      itemId: item.id,
      startedAt: this.platform.now(),
      impactSoundPlayed: false
    };
    this.analytics.track('catalog_preview', {
      itemId: item.id,
      weaponId: spec.weaponId,
      element: spec.element
    });
    this.platform.playSound('fire', this.storage.profile.sound, {
      weaponId: spec.weaponId,
      element: spec.element,
      power: 86,
      vibration: this.storage.profile.vibration
    });
  }

  renderSkinTryFireModal() {
    const preview = this.shopPreview;
    const item = CATALOG_ITEMS.find((entry) => entry.id === preview.itemId);
    if (!item) {
      this.shopPreview = null;
      return;
    }
    const spec = getSkinTryFireSpec(item.id);
    const fx = getElementEffect(spec.element);
    const ctx = this.ctx;
    const now = this.platform.now();
    const elapsed = Math.max(0, now - preview.startedAt);
    const progress = (elapsed % 1800) / 1800;
    const impactProgress = clamp((progress - 0.64) / 0.3, 0, 1);
    const image = this.assets.elementCharacters && this.assets.elementCharacters[spec.character.id];
    const projectileX = 560 + Math.min(1, progress / 0.64) * 295;
    const projectileY = 368 - Math.sin(Math.min(1, progress / 0.64) * Math.PI) * 94;

    ctx.save();
    ctx.fillStyle = 'rgba(3, 11, 24, 0.72)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    this.panel(170, 96, 940, 520, 0.98);
    ctx.fillStyle = `${spec.character.color}1e`;
    roundedRect(ctx, 194, 120, 892, 58, 16);
    ctx.fill();
    ctx.strokeStyle = `${spec.character.color}aa`;
    ctx.lineWidth = 2;
    ctx.stroke();
    drawText(ctx, `${item.name} · 试射`, 230, 149, 27, '#ffffff', 'left', 900);
    drawText(ctx, '外观效果预览', 1052, 149, 16, spec.character.color, 'right', 800);

    roundedRect(ctx, 210, 198, 262, 326, 18);
    ctx.fillStyle = 'rgba(5, 17, 34, 0.72)';
    ctx.fill();
    ctx.strokeStyle = `${spec.character.color}88`;
    ctx.stroke();
    if (image && image.loaded && !image.failed) {
      ctx.save();
      ctx.shadowColor = spec.character.color;
      ctx.shadowBlur = 18;
      ctx.drawImage(image, 230, 218, 220, 220);
      ctx.restore();
    } else {
      const fallbackCharacter = spec.character.id === 'fire'
        ? 'spark'
        : spec.character.id === 'wood'
          ? 'emerald'
          : spec.character.id === 'metal' || spec.character.id === 'earth'
            ? 'iron'
            : 'frost';
      drawCharacterPreview(ctx, fallbackCharacter, 340, 450, 210, { expression: 'aim' });
    }
    drawText(ctx, spec.character.name, 341, 466, 24, '#ffffff', 'center', 900);
    drawText(ctx, spec.character.tag, 341, 496, 15, spec.character.color, 'center', 700);

    roundedRect(ctx, 498, 198, 588, 326, 18);
    const stage = ctx.createLinearGradient(498, 198, 1086, 524);
    stage.addColorStop(0, 'rgba(21, 59, 99, 0.9)');
    stage.addColorStop(1, 'rgba(88, 32, 85, 0.9)');
    ctx.fillStyle = stage;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(518, 454, 548, 4);
    const projectile = {
      x: projectileX,
      y: projectileY,
      vx: 300,
      vy: -42,
      trail: Array.from({ length: 12 }, (_, index) => ({
        x: projectileX - 16 - index * 11,
        y: projectileY + index * 4 + Math.sin(index + now / 170) * 3
      }))
    };
    const sprite = this.assets.projectileSprites && this.assets.projectileSprites[spec.element];
    const loadedSprite = sprite && sprite.loaded && !sprite.failed ? sprite : null;
    if (progress < 0.82) {
      drawElementTrail(ctx, projectile, { element: spec.element }, now, Boolean(loadedSprite));
      drawElementProjectile(ctx, projectile, { element: spec.element }, now, loadedSprite);
    }
    if (progress >= 0.64) {
      const impactSprite = this.assets.impactSprites && this.assets.impactSprites[spec.element];
      const loadedImpactSprite = impactSprite && impactSprite.loaded && !impactSprite.failed
        ? impactSprite
        : null;
      drawElementGroundMark(ctx, {
        element: spec.element,
        x: 880,
        y: 456,
        radius: 58,
        depth: 15,
        alpha: Math.min(1, impactProgress * 3),
        seed: item.id.length * 23
      });
      drawElementExplosion(ctx, {
        element: spec.element,
        x: 880,
        y: 430,
        radius: 96,
        life: Math.max(0.02, fx.explosionDuration * (1 - impactProgress)),
        maxLife: fx.explosionDuration,
        surface: 'ground'
      }, loadedImpactSprite);
      if (!preview.impactSoundPlayed) {
        preview.impactSoundPlayed = true;
        this.platform.playSound('explosion', this.storage.profile.sound, {
          weaponId: spec.weaponId,
          element: spec.element,
          vibration: this.storage.profile.vibration
        });
      }
    }
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = `${spec.character.color}99`;
    ctx.setLineDash([7, 8]);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(554, 430);
    ctx.quadraticCurveTo(690, 242, 880, 430);
    ctx.stroke();
    ctx.restore();
    drawText(ctx, spec.weapon.name, 530, 490, 18, '#ffffff', 'left', 800);
    drawText(ctx, `${fx.explosionName} · ${fx.groundMarkName}`, 1048, 490, 18, fx.highlight, 'right', 900);
    drawText(ctx, '好友/PVP不增加伤害', WIDTH / 2, 557, 16, '#bcd2eb', 'center', 700);
    this.button('closeSkinPreview', '返回商城', 470, 574, 160, 42, () => {
      this.shopPreview = null;
    }, { size: 17 });
    this.button('replaySkinPreview', '再试一炮', 650, 574, 160, 42, () => {
      this.startSkinTryFire(item);
    }, {
      color: spec.character.color,
      textColor: '#ffffff',
      size: 17
    });
    ctx.restore();
  }

  renderFirstWeekEvent() {
    const event = this.storage.profile.skinEvent || {
      firstWeekShares: 0,
      firstWeekClaimed: false
    };
    const target = 1;
    const progress = Math.min(target, event.firstWeekShares || 0);
    const canClaim = this.storage.canClaimFirstWeekSkin(target);
    const preview = this.assets.skinPreviews && this.assets.skinPreviews.frostRival;

    this.drawBackground('#17194a', '#7a245f');
    this.topBar('7日新兵计划 · 首周限定', () => this.setScreen('home'));
    drawText(this.ctx, '邀请一名好友进入挑战房，解锁限定皮肤购买资格', WIDTH / 2, 126, 22, '#ffffff', 'center', 800);
    this.panel(125, 165, 1030, 385, 0.9);

    if (preview && preview.loaded && !preview.failed) {
      this.ctx.drawImage(preview, 185, 205, 300, 300);
    } else {
      drawCharacterPreview(this.ctx, 'frost', 335, 500, 250, {
        expression: 'normal'
      });
    }

    drawText(this.ctx, '霜冻中尉', 610, 230, 38, '#8edcff', 'left', 900);
    drawText(this.ctx, '首周邀请限定外观 · 不增加伤害数值', 610, 278, 19, '#d8e7ff', 'left', 600);
    drawText(this.ctx, `好友加入进度  ${progress}/${target}`, 610, 345, 24, '#ffffff', 'left', 800);
    roundedRect(this.ctx, 610, 375, 410, 22, 11);
    this.ctx.fillStyle = 'rgba(255,255,255,0.14)';
    this.ctx.fill();
    roundedRect(this.ctx, 610, 375, 410 * progress / target, 22, 11);
    this.ctx.fillStyle = COLORS.green;
    this.ctx.fill();
    drawText(
      this.ctx,
      event.firstWeekClaimed ? '购买资格已解锁，前往商城消费后装备' : canClaim ? '资格已解锁，立即领取' : '好友真正加入房间后才计入进度',
      610,
      437,
      18,
      event.firstWeekClaimed || canClaim ? COLORS.yellow : '#c9d8ec',
      'left',
      700
    );

    this.button('firstWeekShare', '邀请好友挑战', 250, 590, 330, 70, () => this.shareFirstWeekEvent(), {
      primary: true,
      size: 26
    });
    this.button(
      'firstWeekClaim',
      event.firstWeekClaimed ? '购买资格已领取' : canClaim ? '领取购买资格' : '等待好友加入',
      700,
      590,
      330,
      70,
      () => {
        if (this.storage.claimFirstWeekSkin('frostRival', target)) {
          this.showToast('已解锁购买资格，前往商城消费后即可装备');
        }
      },
      {
        color: COLORS.green,
        textColor: COLORS.ink,
        size: 24,
        disabled: !canClaim || event.firstWeekClaimed
      }
    );
  }

  drawSettingSwitch(id, key, label, summary, y) {
    const enabled = Boolean(this.storage.profile[key]);
    const x = 190;
    this.panel(x, y, 900, 86, 0.86);
    drawText(this.ctx, label, x + 36, y + 34, 24, '#ffffff', 'left', 800);
    drawText(this.ctx, summary, x + 36, y + 63, 15, '#bcd2eb', 'left', 500);
    drawText(this.ctx, enabled ? '已开' : '已关', x + 682, y + 43, 18, enabled ? COLORS.green : '#9ebbd8', 'right', 800);

    const tx = x + 720;
    const ty = y + 24;
    const tw = 92;
    const th = 40;
    this.addButton(id, '', tx - 8, ty - 8, tw + 16, th + 16, () => this.toggleSetting(key), {
      sound: 'ui_confirm',
      radius: 26
    });
    roundedRect(this.ctx, tx, ty, tw, th, th / 2);
    this.ctx.fillStyle = enabled ? 'rgba(80,230,170,0.9)' : 'rgba(125,151,176,0.32)';
    this.ctx.fill();
    this.ctx.strokeStyle = enabled ? 'rgba(194,255,229,0.85)' : 'rgba(210,225,240,0.22)';
    this.ctx.lineWidth = 2;
    this.ctx.stroke();
    this.ctx.beginPath();
    this.ctx.arc(tx + (enabled ? tw - 21 : 21), ty + th / 2, 15, 0, Math.PI * 2);
    this.ctx.fillStyle = enabled ? '#05251f' : '#d9e6f2';
    this.ctx.fill();
  }

  renderSettings() {
    this.drawBackground('#121f35', '#314d63');
    this.topBar('设置', () => this.setScreen('home'));
    drawText(this.ctx, '声音反馈', WIDTH / 2, 128, 32, COLORS.yellow, 'center', 900);
    this.drawSettingSwitch('setting-sound', 'sound', '战斗音效', '开炮、命中、爆头、按钮反馈', 165);
    this.drawSettingSwitch('setting-music', 'music', '背景音乐', '大厅、战斗、结算自动切换氛围', 270);
    this.drawSettingSwitch('setting-vibration', 'vibration', '震动反馈', '微信端命中、暴击、胜利时触发', 375);
    this.button('settingsHome', '返回首页', 500, 620, 280, 54, () => this.setScreen('home'), {
      primary: true,
      size: 22
    });
  }

  renderToast() {
    this.ctx.save();
    this.ctx.globalAlpha = Math.min(1, this.toastTime * 2);
    const width = clamp(this.toast.length * 22 + 80, 260, 760);
    roundedRect(this.ctx, WIDTH / 2 - width / 2, 640, width, 50, 16);
    this.ctx.fillStyle = 'rgba(5,12,23,0.9)';
    this.ctx.fill();
    drawText(this.ctx, this.toast, WIDTH / 2, 665, 18, '#ffffff', 'center', 600);
    this.ctx.restore();
  }
}

function start() {
  const game = new FireArenaGame();
  game.loop();
  return game;
}

module.exports = {
  start,
  FireArenaGame,
  DandanWangzheGame: FireArenaGame,
  RESULT_ACTION_LAYOUT,
  getBattleCharacterForPlayer,
  getBattleWeaponLevels,
  getSkinTryFireSpec
};

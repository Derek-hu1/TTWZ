const { WEAPONS, WEAPON_ORDER } = require('../constants');

const DAY_MS = 24 * 60 * 60 * 1000;
const INVITE_TTL_MS = DAY_MS;
const REWARDED_AD_DAILY_LIMIT = 3;
const SHARE_CHALLENGE_ENTRY_BONUS = 30;
const SHARE_CHALLENGE_DAILY_LIMIT = 1;

const NEWBIE_PLAN_DAYS = [
  { day: 1, type: 'play', title: '完成 1 场对战', target: 1, reward: 80, cta: '去打一局' },
  { day: 2, type: 'win', title: '赢得 1 场胜利', target: 1, reward: 100, cta: '冲一场胜利' },
  { day: 3, type: 'invite', title: '邀请 1 名好友进房', target: 1, reward: 120, cta: '邀请好友' },
  { day: 4, type: 'play', title: '累计完成 2 场对战', target: 2, reward: 90, cta: '继续对战' },
  { day: 5, type: 'play', title: '累计完成 3 场对战', target: 3, reward: 140, cta: '继续对战' },
  { day: 6, type: 'win', title: '累计赢得 2 场胜利', target: 2, reward: 180, cta: '继续冲胜' },
  { day: 7, type: 'invite', title: '再邀请 1 名好友挑战', target: 1, reward: 240, cta: '拉好友复仇' }
];

const GROWTH_REWARD_MILESTONES = [
  { id: 'level2', level: 2, title: '青铜炮手补给', coins: 120 },
  { id: 'level4', level: 4, title: '白银炮手补给', coins: 180 },
  { id: 'level6', level: 6, title: '黄金炮手补给', coins: 260 }
];

const MASTERY_LEVEL_THRESHOLDS = [0, 80, 190, 360, 600];

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createWeaponMasteryDefaults() {
  return WEAPON_ORDER.reduce((map, id) => {
    map[id] = {
      uses: 0,
      shots: 0,
      hits: 0,
      wins: 0,
      damage: 0,
      level: 1,
      claimedMilestones: []
    };
    return map;
  }, {});
}

function masteryPoints(entry) {
  return Math.max(0, Number(entry.uses) || 0) * 8 +
    Math.max(0, Number(entry.hits) || 0) * 14 +
    Math.max(0, Number(entry.wins) || 0) * 26;
}

function resolveMasteryLevel(entry) {
  const points = masteryPoints(entry);
  let level = 1;
  MASTERY_LEVEL_THRESHOLDS.forEach((threshold, index) => {
    if (points >= threshold) level = index + 1;
  });
  return Math.min(5, level);
}

function buildMasteryStatus(entry) {
  const level = Math.max(1, Math.min(5, Number(entry && entry.level) || 1));
  const points = masteryPoints(entry || {});
  const previousThreshold = MASTERY_LEVEL_THRESHOLDS[Math.max(0, level - 1)] || 0;
  const nextThreshold = level >= 5 ? null : MASTERY_LEVEL_THRESHOLDS[level] || null;
  const progress = nextThreshold == null
    ? 1
    : Math.max(0, Math.min(1, (points - previousThreshold) / Math.max(1, nextThreshold - previousThreshold)));
  return {
    level,
    points,
    previousThreshold,
    nextThreshold,
    progress
  };
}

function growthRankForLevel(level) {
  if (level >= 10) return '王者炮手';
  if (level >= 7) return '黄金炮手';
  if (level >= 4) return '白银炮手';
  if (level >= 2) return '青铜炮手';
  return '新兵炮手';
}

function normalizeDateText(value, fallback) {
  const text = String(value || '').slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : fallback;
}

const DEFAULT_PROFILE = {
  nickname: '弹弹新兵',
  level: 1,
  exp: 0,
  coins: 300,
  wins: 0,
  losses: 0,
  streak: 0,
  bestStreak: 0,
  totalDamage: 0,
  shots: 0,
  hits: 0,
  games: 0,
  onboardingBattles: 0,
  campaignProgress: 1,
  stageStars: {},
  campaignWeaponUnlocks: ['pistol'],
  campaignFirstRewards: {},
  campaignChapterRewards: {},
  unlockedSkins: ['default'],
  skinPurchases: {},
  equippedSkin: 'default',
  unlockedTitles: ['新兵炮手'],
  equippedTitle: '新兵炮手',
  skinEvent: {
    firstWeekShares: 0,
    firstWeekClaimed: false,
    purchaseEligibleSkin: null
  },
  referrals: {
    pending: {},
    confirmedRoomIds: []
  },
  shareChallengeBonus: {
    date: null,
    count: 0,
    claimedRoomIds: []
  },
  newbiePlan: {
    startDate: null,
    claimedDays: [],
    dayProgress: {}
  },
  weaponMastery: createWeaponMasteryDefaults(),
  growthRewards: {
    claimed: []
  },
  rewardedAds: {
    date: null,
    count: 0
  },
  sound: true,
  music: true,
  vibration: false,
  weaponLevels: {
    pistol: 1,
    rifle: 1,
    sniper: 1,
    grenade: 1,
    rocket: 1
  }
};

class StorageService {
  constructor(platform) {
    this.platform = platform;
    this._cachedToday = null;
    const savedProfile = platform.getStorage('dandanWangzheProfile', {});
    this.profile = Object.assign(clone(DEFAULT_PROFILE), savedProfile || {});
    this.normalizeProfile();
    this.tasks = platform.getStorage('dandanWangzheTasks', this.createDailyTasks());
    this._taskMap = null;
    this.normalizeTasks();
    this._buildTaskMap();
  }

  _getTodayDate() {
    if (!this._cachedToday) {
      const now = new Date();
      const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
      this._cachedToday = local.toISOString().slice(0, 10);
    }
    return this._cachedToday;
  }

  normalizeProfile() {
    this.profile.nickname = this.profile.nickname || DEFAULT_PROFILE.nickname;
    this.profile.level = Math.max(1, Number(this.profile.level) || 1);
    this.profile.exp = Math.max(0, Number(this.profile.exp) || 0);
    this.profile.coins = Math.max(0, Number(this.profile.coins) || 0);
    this.profile.sound = this.profile.sound !== undefined ? Boolean(this.profile.sound) : true;
    this.profile.music = this.profile.music !== undefined ? Boolean(this.profile.music) : true;
    this.profile.vibration = Boolean(this.profile.vibration);
    this.profile.weaponLevels = Object.assign(
      {},
      DEFAULT_PROFILE.weaponLevels,
      this.profile.weaponLevels || {}
    );
    this.profile.stageStars = Object.assign({}, this.profile.stageStars || {});
    this.profile.campaignFirstRewards = Object.assign({}, this.profile.campaignFirstRewards || {});
    this.profile.campaignChapterRewards = Object.assign({}, this.profile.campaignChapterRewards || {});
    this.profile.unlockedSkins = Array.isArray(this.profile.unlockedSkins)
      ? Array.from(new Set(['default', ...this.profile.unlockedSkins]))
      : ['default'];
    this.profile.skinPurchases = Object.assign({}, this.profile.skinPurchases || {});
    this.profile.unlockedSkins.forEach((skinId) => {
      if (
        skinId !== 'default' &&
        skinId !== 'frostRival' &&
        !this.profile.skinPurchases[skinId]
      ) {
        this.profile.skinPurchases[skinId] = {
          price: null,
          purchasedAt: null,
          legacy: true
        };
      }
    });
    this.profile.equippedSkin = (
      this.profile.equippedSkin === 'default' ||
      Boolean(this.profile.skinPurchases[this.profile.equippedSkin])
    )
      ? this.profile.equippedSkin
      : 'default';
    this.profile.unlockedTitles = Array.isArray(this.profile.unlockedTitles)
      ? Array.from(new Set(['新兵炮手', ...this.profile.unlockedTitles]))
      : ['新兵炮手'];
    this.profile.equippedTitle = this.profile.unlockedTitles.includes(this.profile.equippedTitle)
      ? this.profile.equippedTitle
      : '新兵炮手';
    this.profile.skinEvent = Object.assign(
      {},
      DEFAULT_PROFILE.skinEvent,
      this.profile.skinEvent || {}
    );
    this.profile.referrals = Object.assign(
      {},
      DEFAULT_PROFILE.referrals,
      this.profile.referrals || {}
    );
    this.profile.referrals.pending = Object.assign({}, this.profile.referrals.pending || {});
    this.profile.referrals.confirmedRoomIds = Array.isArray(this.profile.referrals.confirmedRoomIds)
      ? this.profile.referrals.confirmedRoomIds.slice(-50)
      : [];
    this.profile.shareChallengeBonus = Object.assign(
      {},
      DEFAULT_PROFILE.shareChallengeBonus,
      this.profile.shareChallengeBonus || {}
    );
    this.profile.shareChallengeBonus.date = normalizeDateText(
      this.profile.shareChallengeBonus.date,
      this._getTodayDate()
    );
    this.profile.shareChallengeBonus.count = Math.max(
      0,
      Math.min(
        SHARE_CHALLENGE_DAILY_LIMIT,
        Number(this.profile.shareChallengeBonus.count) || 0
      )
    );
    this.profile.shareChallengeBonus.claimedRoomIds = Array.isArray(this.profile.shareChallengeBonus.claimedRoomIds)
      ? this.profile.shareChallengeBonus.claimedRoomIds.slice(-50)
      : [];
    this.profile.campaignWeaponUnlocks = Array.isArray(this.profile.campaignWeaponUnlocks)
      ? this.profile.campaignWeaponUnlocks.slice()
      : ['pistol'];
    this.profile.campaignProgress = Math.max(1, Number(this.profile.campaignProgress) || 1);
    this.profile.newbiePlan = Object.assign(
      {},
      DEFAULT_PROFILE.newbiePlan,
      this.profile.newbiePlan || {}
    );
    this.profile.newbiePlan.startDate = normalizeDateText(
      this.profile.newbiePlan.startDate,
      this._getTodayDate()
    );
    this.profile.newbiePlan.claimedDays = Array.isArray(this.profile.newbiePlan.claimedDays)
      ? this.profile.newbiePlan.claimedDays.map((day) => Number(day)).filter((day) => day >= 1 && day <= 7)
      : [];
    this.profile.newbiePlan.dayProgress = Object.assign({}, this.profile.newbiePlan.dayProgress || {});
    this.profile.weaponMastery = this.normalizeWeaponMastery(this.profile.weaponMastery);
    this.profile.growthRewards = Object.assign(
      {},
      DEFAULT_PROFILE.growthRewards,
      this.profile.growthRewards || {}
    );
    this.profile.growthRewards.claimed = Array.isArray(this.profile.growthRewards.claimed)
      ? this.profile.growthRewards.claimed.slice()
      : [];
    this.profile.rewardedAds = Object.assign(
      {},
      DEFAULT_PROFILE.rewardedAds,
      this.profile.rewardedAds || {}
    );
    this.normalizeRewardedAds();
  }

  normalizeWeaponMastery(saved) {
    const defaults = createWeaponMasteryDefaults();
    const input = saved || {};
    WEAPON_ORDER.forEach((id) => {
      const entry = Object.assign({}, defaults[id], input[id] || {});
      entry.uses = Math.max(0, Number(entry.uses) || 0);
      entry.shots = Math.max(0, Number(entry.shots) || 0);
      entry.hits = Math.max(0, Number(entry.hits) || 0);
      entry.wins = Math.max(0, Number(entry.wins) || 0);
      entry.damage = Math.max(0, Number(entry.damage) || 0);
      entry.claimedMilestones = Array.isArray(entry.claimedMilestones)
        ? entry.claimedMilestones.slice()
        : [];
      entry.level = resolveMasteryLevel(entry);
      defaults[id] = entry;
    });
    return defaults;
  }

  getWeaponMasteryStatus(weaponId) {
    const entry = this.profile.weaponMastery[weaponId] || createWeaponMasteryDefaults()[weaponId];
    return buildMasteryStatus(entry);
  }

  _buildTaskMap() {
    this._taskMap = {};
    for (const task of this.tasks.items) {
      this._taskMap[task.id] = task;
    }
  }

  createDailyTasks() {
    return {
      date: this._getTodayDate(),
      items: [
        { id: 'play3', title: '完成 3 场对战', current: 0, target: 3, reward: 80, claimed: false },
        { id: 'win1', title: '赢得 1 场胜利', current: 0, target: 1, reward: 100, claimed: false },
        { id: 'invite1', title: '邀请 1 名好友', current: 0, target: 1, reward: 120, claimed: false },
        { id: 'ad1', title: '观看 1 次奖励视频', current: 0, target: 1, reward: 60, claimed: false }
      ]
    };
  }

  normalizeTasks() {
    const today = this._getTodayDate();
    if (!this.tasks || !Array.isArray(this.tasks.items) || this.tasks.date !== today) {
      this.tasks = this.createDailyTasks();
      return;
    }
    const currentById = this.tasks.items.reduce((map, item) => {
      map[item.id] = item;
      return map;
    }, {});
    const defaults = this.createDailyTasks();
    this.tasks = {
      date: today,
      items: defaults.items.map((item) => {
        const saved = currentById[item.id] || {};
        return Object.assign({}, item, {
          current: Math.min(item.target, Math.max(0, Number(saved.current) || 0)),
          claimed: Boolean(saved.claimed)
        });
      })
    };
  }

  refreshTasksIfNeeded() {
    this.normalizeTasks();
    this._buildTaskMap();
  }

  save() {
    this.platform.setStorage('dandanWangzheProfile', this.profile);
    this.platform.setStorage('dandanWangzheTasks', this.tasks);
  }

  taskProgressSummary(task, before) {
    return {
      id: task.id,
      title: task.title,
      before,
      current: task.current,
      target: task.target,
      reward: task.reward,
      completed: task.current >= task.target,
      claimed: Boolean(task.claimed)
    };
  }

  progressTask(id, amount) {
    this.refreshTasksIfNeeded();
    const task = this._taskMap[id];
    if (!task) return null;
    const before = task.current;
    if (!task.claimed) task.current = Math.min(task.target, task.current + (amount || 1));
    this.save();
    return this.taskProgressSummary(task, before);
  }

  claimTask(id) {
    const task = this._taskMap[id];
    if (!task || task.claimed || task.current < task.target) return false;
    task.claimed = true;
    this.profile.coins += task.reward;
    this.save();
    return true;
  }

  daysSinceNewbieStart() {
    const start = normalizeDateText(this.profile.newbiePlan.startDate, this._getTodayDate());
    const today = this._getTodayDate();
    const startAt = new Date(`${start}T00:00:00`).getTime();
    const todayAt = new Date(`${today}T00:00:00`).getTime();
    if (!Number.isFinite(startAt) || !Number.isFinite(todayAt)) return 1;
    return Math.min(7, Math.max(1, Math.floor((todayAt - startAt) / DAY_MS) + 1));
  }

  getNewbiePlanStatus() {
    const day = this.daysSinceNewbieStart();
    const config = NEWBIE_PLAN_DAYS[day - 1] || NEWBIE_PLAN_DAYS[6];
    const progress = Math.min(
      config.target,
      Math.max(0, Number(this.profile.newbiePlan.dayProgress[String(day)]) || 0)
    );
    const claimed = this.profile.newbiePlan.claimedDays.includes(day);
    return {
      day,
      type: config.type,
      title: config.title,
      target: config.target,
      current: progress,
      reward: config.reward,
      cta: config.cta,
      completed: progress >= config.target,
      claimed,
      canClaim: progress >= config.target && !claimed,
      allComplete: this.profile.newbiePlan.claimedDays.length >= 7
    };
  }

  progressNewbiePlan(type, amount) {
    const status = this.getNewbiePlanStatus();
    if (status.claimed || status.type !== type) return status;
    const key = String(status.day);
    const before = Number(this.profile.newbiePlan.dayProgress[key]) || 0;
    this.profile.newbiePlan.dayProgress[key] = Math.min(
      status.target,
      before + Math.max(1, Number(amount) || 1)
    );
    this.save();
    return this.getNewbiePlanStatus();
  }

  claimNewbiePlanReward() {
    const status = this.getNewbiePlanStatus();
    if (!status.canClaim) return null;
    this.profile.newbiePlan.claimedDays.push(status.day);
    this.profile.newbiePlan.claimedDays = Array.from(new Set(this.profile.newbiePlan.claimedDays));
    this.profile.coins += status.reward;
    this.save();
    return Object.assign({}, status);
  }

  getGrowthSummary(before) {
    const level = this.profile.level || 1;
    const nextExp = Math.max(100, level * 100);
    const availableRewards = this.getAvailableGrowthRewards();
    return {
      level,
      exp: this.profile.exp || 0,
      nextExp,
      progress: Math.min(1, (this.profile.exp || 0) / nextExp),
      rank: growthRankForLevel(level),
      levelBefore: before && before.level,
      expBefore: before && before.exp,
      leveledUp: Boolean(before && level > before.level),
      availableRewards
    };
  }

  getAvailableGrowthRewards() {
    const claimed = this.profile.growthRewards.claimed || [];
    return GROWTH_REWARD_MILESTONES
      .filter((reward) => this.profile.level >= reward.level && !claimed.includes(reward.id))
      .map((reward) => Object.assign({}, reward));
  }

  claimGrowthReward(id) {
    const reward = GROWTH_REWARD_MILESTONES.find((item) => item.id === id);
    if (!reward || this.profile.level < reward.level || this.profile.growthRewards.claimed.includes(id)) {
      return null;
    }
    this.profile.growthRewards.claimed.push(id);
    this.profile.coins += reward.coins;
    this.save();
    return Object.assign({}, reward);
  }

  normalizeRewardedAds() {
    const today = this._getTodayDate();
    if (this.profile.rewardedAds.date !== today) {
      this.profile.rewardedAds.date = today;
      this.profile.rewardedAds.count = 0;
    }
    this.profile.rewardedAds.count = Math.max(0, Number(this.profile.rewardedAds.count) || 0);
  }

  getRewardedAdStatus() {
    this.normalizeRewardedAds();
    return {
      date: this.profile.rewardedAds.date,
      count: this.profile.rewardedAds.count,
      limit: REWARDED_AD_DAILY_LIMIT,
      remaining: Math.max(0, REWARDED_AD_DAILY_LIMIT - this.profile.rewardedAds.count),
      available: this.profile.rewardedAds.count < REWARDED_AD_DAILY_LIMIT
    };
  }

  recordRewardedAd() {
    const status = this.getRewardedAdStatus();
    if (!status.available) return null;
    this.profile.rewardedAds.count += 1;
    this.progressTask('ad1', 1);
    this.progressNewbiePlan('ad', 1);
    this.save();
    return this.getRewardedAdStatus();
  }

  getDailyTaskStatus() {
    this.refreshTasksIfNeeded();
    const items = this.tasks.items.map((task) => this.taskProgressSummary(task, task.current));
    const active = items.find((task) => task.completed && !task.claimed) ||
      items.find((task) => !task.completed) ||
      items[items.length - 1];
    return {
      date: this.tasks.date,
      items,
      active,
      claimableCount: items.filter((task) => task.completed && !task.claimed).length
    };
  }

  getRetentionSummary() {
    const newbiePlan = this.getNewbiePlanStatus();
    const dailyTasks = this.getDailyTaskStatus();
    const growth = this.getGrowthSummary();
    return {
      newbiePlan,
      dailyTasks,
      growth,
      hasClaimableReward: newbiePlan.canClaim ||
        dailyTasks.claimableCount > 0 ||
        growth.availableRewards.length > 0
    };
  }

  applyLevelProgress(exp) {
    this.profile.exp += Math.max(0, Number(exp) || 0);
    while (this.profile.exp >= this.profile.level * 100) {
      this.profile.exp -= this.profile.level * 100;
      this.profile.level += 1;
      this.profile.coins += 100;
    }
  }

  recordWeaponMastery(result) {
    const usage = Object.assign({}, result.weaponUsage || {});
    const ids = Object.keys(usage).filter((id) => WEAPON_ORDER.includes(id));
    if (ids.length === 0 && result.primaryWeaponId && WEAPON_ORDER.includes(result.primaryWeaponId)) {
      usage[result.primaryWeaponId] = {
        uses: 1,
        shots: result.shots || 1,
        hits: result.hits || 0,
        damage: result.damage || 0
      };
      ids.push(result.primaryWeaponId);
    }
    if (ids.length === 0) return null;

    const primaryWeaponId = result.primaryWeaponId && ids.includes(result.primaryWeaponId)
      ? result.primaryWeaponId
      : ids.slice().sort((a, b) => (usage[b].uses || 0) - (usage[a].uses || 0))[0];

    const changed = ids.map((id) => {
      const before = Object.assign({}, this.profile.weaponMastery[id]);
      const entry = this.profile.weaponMastery[id];
      const delta = usage[id] || {};
      entry.uses += Math.max(0, Number(delta.uses) || 0);
      entry.shots += Math.max(0, Number(delta.shots) || 0);
      entry.hits += Math.max(0, Number(delta.hits) || 0);
      entry.damage += Math.max(0, Number(delta.damage) || 0);
      if (result.won && id === primaryWeaponId) entry.wins += 1;
      entry.level = resolveMasteryLevel(entry);
      const mastery = this.getWeaponMasteryStatus(id);
      return {
        weaponId: id,
        weaponName: (WEAPONS[id] && WEAPONS[id].name) || id,
        levelBefore: before.level || 1,
        levelAfter: entry.level,
        usesAdded: Math.max(0, Number(delta.uses) || 0),
        hitsAdded: Math.max(0, Number(delta.hits) || 0),
        pointsBefore: masteryPoints(before),
        pointsAfter: masteryPoints(entry),
        pointsGained: Math.max(0, masteryPoints(entry) - masteryPoints(before)),
        leveledUp: entry.level > (before.level || 1),
        mastery
      };
    });

    return {
      primaryWeaponId,
      primary: changed.find((item) => item.weaponId === primaryWeaponId) || changed[0],
      changed
    };
  }

  recordMatch(result, authoritativeReward) {
    const reward = authoritativeReward ? authoritativeReward.coins : result.won ? 80 : 35;
    const exp = authoritativeReward ? authoritativeReward.exp : result.won ? 45 : 25;
    const growthBefore = { level: this.profile.level, exp: this.profile.exp };
    const taskProgress = [];

    this.profile.games += 1;
    if (result.onboardingStage) {
      this.profile.onboardingBattles = Math.max(
        this.profile.onboardingBattles || 0,
        result.onboardingStage
      );
    }
    this.profile.coins += reward;
    this.applyLevelProgress(exp);
    this.profile.totalDamage += result.damage || 0;
    this.profile.shots += result.shots || 0;
    this.profile.hits += result.hits || 0;
    if (result.won) {
      this.profile.wins += 1;
      this.profile.streak += 1;
      this.profile.bestStreak = Math.max(this.profile.bestStreak, this.profile.streak);
      taskProgress.push(this.progressTask('win1', 1));
      this.progressNewbiePlan('win', 1);
    } else {
      this.profile.losses += 1;
      this.profile.streak = 0;
    }
    taskProgress.push(this.progressTask('play3', 1));
    this.progressNewbiePlan('play', 1);
    const mastery = this.recordWeaponMastery(result);
    this.save();
    return {
      coins: reward,
      exp,
      growth: this.getGrowthSummary(growthBefore),
      weaponMastery: mastery,
      dailyTasks: taskProgress.filter(Boolean),
      newbiePlan: this.getNewbiePlanStatus(),
      availableGrowthRewards: this.getAvailableGrowthRewards()
    };
  }

  upgradeWeapon(id) {
    const level = this.profile.weaponLevels[id] || 1;
    const price = level * 120;
    if (this.profile.coins < price || level >= 5) return false;
    this.profile.coins -= price;
    this.profile.weaponLevels[id] = level + 1;
    this.save();
    return true;
  }

  isSkinUnlocked(id) {
    return id === 'default' || Boolean(this.profile.skinPurchases[id]);
  }

  unlockSkin(id, price) {
    if (!id || this.isSkinUnlocked(id)) return false;
    const cost = Math.max(0, Number(price) || 0);
    if (cost <= 0) return false;
    if (this.profile.coins < cost) return false;
    this.profile.coins -= cost;
    if (!this.profile.unlockedSkins.includes(id)) this.profile.unlockedSkins.push(id);
    this.profile.skinPurchases[id] = {
      price: cost,
      purchasedAt: Date.now()
    };
    this.profile.equippedSkin = id;
    this.save();
    return true;
  }

  equipSkin(id) {
    if (!this.isSkinUnlocked(id)) return false;
    this.profile.equippedSkin = id;
    this.save();
    return true;
  }

  progressSkinEventShare(amount) {
    this.profile.skinEvent.firstWeekShares = Math.max(
      0,
      (this.profile.skinEvent.firstWeekShares || 0) + (amount || 1)
    );
    this.save();
  }

  registerPendingInvite(roomId, source) {
    const id = String(roomId || '').trim();
    if (!id || this.profile.referrals.confirmedRoomIds.includes(id)) return false;
    this.profile.referrals.pending[id] = {
      source: String(source || 'invite'),
      createdAt: Date.now()
    };
    const pendingIds = Object.keys(this.profile.referrals.pending);
    if (pendingIds.length > 20) {
      pendingIds
        .sort((a, b) => (
          this.profile.referrals.pending[a].createdAt -
          this.profile.referrals.pending[b].createdAt
        ))
        .slice(0, pendingIds.length - 20)
        .forEach((pendingId) => {
          delete this.profile.referrals.pending[pendingId];
        });
    }
    this.save();
    return true;
  }

  confirmInviteJoin(roomId) {
    const id = String(roomId || '').trim();
    const pending = this.profile.referrals.pending[id];
    if (!pending || this.profile.referrals.confirmedRoomIds.includes(id)) return null;
    if (Date.now() - (Number(pending.createdAt) || 0) > INVITE_TTL_MS) {
      delete this.profile.referrals.pending[id];
      this.save();
      return null;
    }
    delete this.profile.referrals.pending[id];
    this.profile.referrals.confirmedRoomIds.push(id);
    this.profile.referrals.confirmedRoomIds = this.profile.referrals.confirmedRoomIds.slice(-50);
    this.refreshTasksIfNeeded();
    const inviteTask = this._taskMap.invite1;
    if (inviteTask && !inviteTask.claimed) {
      inviteTask.current = Math.min(inviteTask.target, inviteTask.current + 1);
    }
    this.progressNewbiePlan('invite', 1);
    this.profile.skinEvent.firstWeekShares = Math.max(
      0,
      (this.profile.skinEvent.firstWeekShares || 0) + 1
    );
    this.save();
    return Object.assign({ roomId: id }, pending);
  }

  claimShareChallengeEntryBonus(roomId) {
    const id = String(roomId || '').trim();
    if (!id) return null;
    const today = this._getTodayDate();
    const state = this.profile.shareChallengeBonus;
    if (state.date !== today) {
      state.date = today;
      state.count = 0;
    }
    if (
      state.count >= SHARE_CHALLENGE_DAILY_LIMIT ||
      state.claimedRoomIds.includes(id)
    ) return null;
    state.count += 1;
    state.claimedRoomIds.push(id);
    state.claimedRoomIds = state.claimedRoomIds.slice(-50);
    this.profile.coins += SHARE_CHALLENGE_ENTRY_BONUS;
    this.save();
    return {
      roomId: id,
      coins: SHARE_CHALLENGE_ENTRY_BONUS,
      remaining: Math.max(0, SHARE_CHALLENGE_DAILY_LIMIT - state.count)
    };
  }

  canClaimFirstWeekSkin(target) {
    return !this.profile.skinEvent.firstWeekClaimed &&
      (this.profile.skinEvent.firstWeekShares || 0) >= (target || 1);
  }

  claimFirstWeekSkin(skinId, target) {
    if (!this.canClaimFirstWeekSkin(target)) return false;
    this.profile.skinEvent.firstWeekClaimed = true;
    this.profile.skinEvent.purchaseEligibleSkin = skinId;
    this.save();
    return true;
  }

  unlockTitle(title) {
    const value = String(title || '').trim();
    if (!value) return false;
    if (!this.profile.unlockedTitles.includes(value)) this.profile.unlockedTitles.push(value);
    this.profile.equippedTitle = value;
    this.save();
    return true;
  }

  recordCampaignStage(stage, outcome) {
    const key = String(stage.id);
    const firstClear = Boolean(outcome.won && !this.profile.campaignFirstRewards[key]);
    const reward = outcome.won
      ? Math.round(stage.reward * (firstClear ? 1 : 0.3))
      : 0;
    const exp = outcome.won ? 35 : 15;
    const growthBefore = { level: this.profile.level, exp: this.profile.exp };
    const taskProgress = [];

    this.profile.games += 1;
    this.applyLevelProgress(exp);
    this.profile.totalDamage += outcome.damage || 0;
    this.profile.shots += outcome.shots || 0;
    this.profile.hits += outcome.hits || 0;
    taskProgress.push(this.progressTask('play3', 1));
    this.progressNewbiePlan('play', 1);

    if (outcome.won) {
      this.profile.wins += 1;
      this.profile.streak += 1;
      this.profile.bestStreak = Math.max(this.profile.bestStreak, this.profile.streak);
      taskProgress.push(this.progressTask('win1', 1));
      this.progressNewbiePlan('win', 1);
      this.profile.stageStars[key] = Math.max(
        this.profile.stageStars[key] || 0,
        outcome.stars || 1
      );
      this.profile.campaignFirstRewards[key] = true;
      this.profile.campaignProgress = Math.min(15, Math.max(
        this.profile.campaignProgress,
        stage.id < 15 ? stage.id + 1 : 15
      ));
      if (stage.unlockWeapon && !this.profile.campaignWeaponUnlocks.includes(stage.unlockWeapon)) {
        this.profile.campaignWeaponUnlocks.push(stage.unlockWeapon);
      }
      this.profile.coins += reward;
    } else {
      this.profile.losses += 1;
      this.profile.streak = 0;
    }

    const mastery = this.recordWeaponMastery(outcome);
    this.save();
    return {
      coins: reward,
      exp,
      stars: outcome.stars || 0,
      firstClear,
      nextStage: this.profile.campaignProgress,
      growth: this.getGrowthSummary(growthBefore),
      weaponMastery: mastery,
      dailyTasks: taskProgress.filter(Boolean),
      newbiePlan: this.getNewbiePlanStatus(),
      availableGrowthRewards: this.getAvailableGrowthRewards()
    };
  }
}

module.exports = {
  StorageService,
  DEFAULT_PROFILE,
  NEWBIE_PLAN_DAYS,
  GROWTH_REWARD_MILESTONES,
  INVITE_TTL_MS,
  REWARDED_AD_DAILY_LIMIT,
  MASTERY_LEVEL_THRESHOLDS
};

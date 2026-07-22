class RewardManager {
  constructor(storage) {
    this.storage = storage;
  }

  settle(result, authoritativeReward) {
    return this.storage.recordMatch(result, authoritativeReward);
  }

  getCommerceHooks() {
    return {
      rewardedAd: null,
      shop: null,
      leaderboard: null
    };
  }
}

module.exports = { RewardManager };

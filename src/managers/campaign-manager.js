const campaignConfig = require('../config/campaign');

class CampaignManager {
  constructor(storage) {
    this.storage = storage;
    this.chapters = campaignConfig.chapters;
    this.stages = this.chapters.flatMap((chapter) => (
      chapter.stages.map((stage) => Object.assign({ chapterId: chapter.id }, stage))
    ));
  }

  getStage(id) {
    return this.stages.find((stage) => stage.id === Number(id)) || this.stages[0];
  }

  isUnlocked(id) {
    return Number(id) <= (this.storage.profile.campaignProgress || 1);
  }

  starsFor(result, stage) {
    if (!result.won) return 0;
    return 1 +
      (result.playerHealth >= 50 ? 1 : 0) +
      (result.rounds <= stage.targetRounds ? 1 : 0);
  }

  settle(result, stage) {
    const stars = this.starsFor(result, stage);
    const reward = this.storage.recordCampaignStage(stage, {
      won: result.won,
      stars
    });
    const chapter = this.chapters.find((item) => item.id === stage.chapterId);
    if (
      result.won &&
      this.chapterStars(stage.chapterId) >= 15 &&
      !this.storage.profile.campaignChapterRewards[String(stage.chapterId)]
    ) {
      this.storage.profile.campaignChapterRewards[String(stage.chapterId)] = chapter.cosmeticReward;
      this.storage.unlockTitle(chapter.cosmeticReward);
      this.storage.save();
      reward.chapterReward = chapter.cosmeticReward;
    }
    return reward;
  }

  chapterStars(chapterId) {
    const chapter = this.chapters.find((item) => item.id === chapterId);
    return chapter.stages.reduce((total, stage) => (
      total + (this.storage.profile.stageStars[String(stage.id)] || 0)
    ), 0);
  }
}

module.exports = { CampaignManager };

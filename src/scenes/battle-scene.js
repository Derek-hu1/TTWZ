class BattleScene {
  constructor(game) {
    this.game = game;
    this.tutorialVisible = false;
  }

  enter() {
    this.tutorialVisible = Boolean(
      this.game.battle && this.game.battle.onboardingStage
    ) || !this.game.platform.getStorage('dandanWangzheBattleTutorialSeen', false);
  }

  dismissTutorial() {
    if (!this.tutorialVisible) return;
    this.tutorialVisible = false;
    this.game.platform.setStorage('dandanWangzheBattleTutorialSeen', true);
    this.game.analytics.track('tutorial_complete', { action: 'battle_drag' });
  }

  showTutorial() {
    this.tutorialVisible = true;
  }

  start(point) {
    this.dismissTutorial();
    return this.game.battle && this.game.battle.startDrag(point);
  }

  move(point) {
    if (this.game.battle) this.game.battle.updateDrag(point);
  }

  end(point) {
    if (this.game.battle) this.game.battle.endDrag(point);
  }

  render() {
    this.game.renderBattleContent();
    if (this.tutorialVisible) this.game.renderBattleTutorial();
  }
}

module.exports = { BattleScene };

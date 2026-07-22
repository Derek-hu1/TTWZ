class VisibilityRevealSystem {
  constructor(enabled) {
    this.enabled = Boolean(enabled);
    this.trails = [];
    this.lights = [];
    this.playerReveals = [0, 0];
  }

  update(dt) {
    this.trails.forEach((item) => { item.life -= dt; });
    this.lights.forEach((item) => { item.life -= dt; });
    this.trails = this.trails.filter((item) => item.life > 0);
    this.lights = this.lights.filter((item) => item.life > 0);
    this.playerReveals = this.playerReveals.map((life) => Math.max(0, life - dt));
  }

  recordTrail(start, end) {
    if (!this.enabled || !start || !end) return;
    this.trails.push({
      x1: start.x,
      y1: start.y,
      x2: end.x,
      y2: end.y,
      life: 1.6,
      maxLife: 1.6
    });
    if (this.trails.length > 90) this.trails.splice(0, this.trails.length - 90);
  }

  addImpactLight(x, y, options) {
    if (!this.enabled) return;
    const settings = options || {};
    const duration = settings.duration || 2;
    this.lights.push({
      x,
      y,
      radius: settings.radius || 135,
      life: duration,
      maxLife: duration,
      type: settings.type || 'impact'
    });
  }

  revealPlayer(index, duration) {
    if (!this.enabled || index < 0 || index > 1) return;
    this.playerReveals[index] = Math.max(this.playerReveals[index], duration || 1);
  }

  revealMuzzle(index, x, y) {
    if (!this.enabled) return;
    this.revealPlayer(index, 0.8);
    this.addImpactLight(x, y, { radius: 82, duration: 0.8, type: 'muzzle' });
  }

  isPlayerLit(index, player) {
    if (!this.enabled || index === 0) return true;
    if (this.playerReveals[index] > 0) return true;
    return this.lights.some((light) => (
      Math.hypot(player.x - light.x, player.y - 42 - light.y) <= light.radius
    ));
  }

  playerAlpha(index, player) {
    if (!this.enabled || index === 0) return 1;
    return this.isPlayerLit(index, player) ? 1 : 0;
  }
}

module.exports = { VisibilityRevealSystem };

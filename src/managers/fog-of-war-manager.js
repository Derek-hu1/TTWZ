class FogOfWarManager {
  constructor(map, revealSystem, battleMode) {
    this.enabled = battleMode === 'fog';
    this.density = this.enabled ? (map.mechanic.fogDensity || 0.48) : 0;
    this.revealSystem = revealSystem;
  }

  playerAlpha(index, player) {
    if (!this.enabled) return 1;
    return this.revealSystem.playerAlpha(index, player);
  }

  overlayAlpha() {
    return this.enabled ? this.density : 0;
  }
}

module.exports = { FogOfWarManager };

const { WEAPONS, WEAPON_ORDER } = require('../constants');

/**
 * 武器管理器
 * 支持读取 weaponLevels 并应用等级加成（伤害 +5%/级，爆炸半径 +3%/级）
 */
class WeaponManager {
  constructor() {
    this.weapons = WEAPONS;
    this.order = WEAPON_ORDER;
    // weaponLevels: { pistol: 1, rifle: 3, ... }
    this.weaponLevels = {};
  }

  /**
   * 注入玩家的武器等级数据
   * @param {Object} levels - storage.profile.weaponLevels
   */
  setWeaponLevels(levels) {
    this.weaponLevels = levels || {};
  }

  /**
   * 获取武器基础配置（无等级加成）
   */
  getBase(id) {
    return this.weapons[id] || this.weapons.pistol;
  }

  /**
   * 获取武器配置，应用等级加成
   * @param {string} id - 武器 ID
   * @returns {Object} 应用了等级加成的武器配置（浅拷贝，不污染原数据）
   */
  get(id) {
    const base = this.getBase(id);
    const level = Math.max(1, (this.weaponLevels[id] || 1));
    // 最高 5 级，每级 +5% 伤害，+3% 爆炸半径
    const damageBonus = 1 + (level - 1) * 0.05;
    const radiusBonus = 1 + (level - 1) * 0.03;
    return {
      ...base,
      damage: Math.round(base.damage * damageBonus),
      blastRadius: Math.round(base.blastRadius * radiusBonus),
      // 可选：在描述中体现等级
      level,
      damageBonus,
      radiusBonus
    };
  }

  /**
   * 按序号获取武器（应用等级加成）
   */
  getByIndex(index) {
    return this.get(this.order[(index + this.order.length) % this.order.length]);
  }

  getIndex(id) {
    return Math.max(0, this.order.indexOf(id));
  }

  /**
   * 检查玩家是否可以使用该武器（考虑弹药）
   * pistol 无限弹药，其余武器有弹药限制
   */
  canUse(player, id) {
    if (id === 'pistol') return true;
    if (id === 'rocket') return player.ammo.rocket > 0;
    if (id === 'flare') return player.ammo.flare > 0;
    if (player.ammo[id] != null) return player.ammo[id] > 0;
    return true;
  }

  /**
   * 消耗弹药
   */
  consume(player, id) {
    if (id === 'pistol') return;
    if (id === 'rocket') { player.ammo.rocket = 0; return; }
    if (id === 'flare') { player.ammo.flare = 0; return; }
    if (player.ammo[id] != null && player.ammo[id] > 0) player.ammo[id] -= 1;
  }

  /**
   * 获取某武器的当前等级
   */
  getLevel(id) {
    return Math.max(1, (this.weaponLevels[id] || 1));
  }

  /**
   * 获取某武器下一级升级价格
   */
  getUpgradePrice(id) {
    const level = this.getLevel(id);
    return level >= 5 ? 0 : level * 120;
  }
}

module.exports = { WeaponManager };

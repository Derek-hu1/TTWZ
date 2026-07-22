const ELEMENT_CHARACTERS = Object.freeze({
  fire: Object.freeze({
    id: 'fire',
    name: '雷霆突击员',
    tag: '火箭爆破',
    element: 'fire',
    weaponId: 'rocket',
    color: '#ff4a00',
    asset: 'assets/characters/character-striker-fire.png'
  }),
  metal: Object.freeze({
    id: 'metal',
    name: '磁轨突击员',
    tag: '精准穿透',
    element: 'metal',
    weaponId: 'sniper',
    color: '#ffd34d',
    asset: 'assets/characters/character-striker-metal.png'
  }),
  water: Object.freeze({
    id: 'water',
    name: '脉冲突击员',
    tag: '灵动控场',
    element: 'water',
    weaponId: 'pistol',
    color: '#168cff',
    asset: 'assets/characters/character-striker-water.png'
  }),
  wood: Object.freeze({
    id: 'wood',
    name: '荆棘突击员',
    tag: '三连压制',
    element: 'wood',
    weaponId: 'rifle',
    color: '#48c445',
    asset: 'assets/characters/character-striker-wood.png'
  }),
  earth: Object.freeze({
    id: 'earth',
    name: '岩爆突击员',
    tag: '弹跳破障',
    element: 'earth',
    weaponId: 'grenade',
    color: '#9b6333',
    asset: 'assets/characters/character-striker-earth.png'
  }),
  ice: Object.freeze({
    id: 'ice',
    name: '霜晶突击员',
    tag: '水系进阶外观',
    element: 'ice',
    weaponId: 'pistol',
    upgradeOf: 'water',
    color: '#47c9ff',
    asset: 'assets/characters/character-striker-water.png'
  })
});

const BASE_CHARACTER_ORDER = Object.freeze(['fire', 'metal', 'water', 'wood', 'earth']);

const WEAPON_CHARACTER = Object.freeze({
  pistol: 'water',
  rifle: 'wood',
  sniper: 'metal',
  grenade: 'earth',
  rocket: 'fire'
});

const SKIN_CHARACTER = Object.freeze({
  default: 'water',
  neonSpark: 'fire',
  frostRival: 'ice'
});

function getElementCharacter(id) {
  return ELEMENT_CHARACTERS[id] || ELEMENT_CHARACTERS.water;
}

function getCharacterForSkin(skinId) {
  return getElementCharacter(SKIN_CHARACTER[skinId] || SKIN_CHARACTER.default);
}

function getCharacterForWeapon(weaponId) {
  return getElementCharacter(WEAPON_CHARACTER[weaponId] || 'water');
}

module.exports = {
  ELEMENT_CHARACTERS,
  BASE_CHARACTER_ORDER,
  WEAPON_CHARACTER,
  SKIN_CHARACTER,
  getCharacterForSkin,
  getElementCharacter,
  getCharacterForWeapon
};

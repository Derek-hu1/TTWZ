const CATALOG_ITEMS = Object.freeze([
  Object.freeze({
    id: 'frostRival',
    type: 'skin',
    name: '霜晶突击员',
    description: '脉冲突击员水系进阶外观，不增加PVP伤害',
    acquisition: 'event_coin',
    eventId: 'firstWeekInvite',
    price: 520,
    asset: 'assets/characters/character-striker-water.png'
  })
]);

function getCatalogItem(id) {
  return CATALOG_ITEMS.find((item) => item.id === id) || null;
}

module.exports = { CATALOG_ITEMS, getCatalogItem };

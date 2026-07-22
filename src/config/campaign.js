module.exports = {
  "chapters": [
    {
      "id": 1,
      "name": "炮手训练",
      "description": "掌握瞄准、风力与基础走位",
      "cosmeticReward": "新兵炮手",
      "stages": [
        {
          "id": 1,
          "name": "第一炮",
          "mapId": "rooftop",
          "difficulty": "easy",
          "targetRounds": 5,
          "reward": 80,
          "unlockWeapon": "pistol",
          "type": "normal"
        },
        {
          "id": 2,
          "name": "风向修正",
          "mapId": "rooftop",
          "difficulty": "easy",
          "targetRounds": 5,
          "reward": 90,
          "type": "normal"
        },
        {
          "id": 3,
          "name": "移动靶",
          "mapId": "desert",
          "difficulty": "normal",
          "targetRounds": 6,
          "reward": 100,
          "unlockWeapon": "rifle",
          "type": "normal"
        },
        {
          "id": 4,
          "name": "油桶连爆",
          "mapId": "desert",
          "difficulty": "normal",
          "targetRounds": 5,
          "reward": 120,
          "type": "challenge"
        },
        {
          "id": 5,
          "name": "沙海炮长",
          "mapId": "desert",
          "difficulty": "hard",
          "targetRounds": 7,
          "reward": 160,
          "type": "boss",
          "enemyHealth": 130
        }
      ]
    },
    {
      "id": 2,
      "name": "环境战术",
      "description": "利用冰面、低重力和可破坏掩体",
      "cosmeticReward": "极光炮手",
      "stages": [
        {
          "id": 6,
          "name": "冰面滑行",
          "mapId": "snow",
          "difficulty": "normal",
          "targetRounds": 6,
          "reward": 120,
          "unlockWeapon": "sniper",
          "type": "normal"
        },
        {
          "id": 7,
          "name": "掩体穿透",
          "mapId": "snow",
          "difficulty": "normal",
          "targetRounds": 5,
          "reward": 130,
          "type": "normal"
        },
        {
          "id": 8,
          "name": "低重力预判",
          "mapId": "space",
          "difficulty": "normal",
          "targetRounds": 6,
          "reward": 140,
          "unlockWeapon": "grenade",
          "type": "normal"
        },
        {
          "id": 9,
          "name": "弹坑封路",
          "mapId": "space",
          "difficulty": "hard",
          "targetRounds": 6,
          "reward": 160,
          "type": "challenge"
        },
        {
          "id": 10,
          "name": "星环守卫",
          "mapId": "space",
          "difficulty": "hard",
          "targetRounds": 8,
          "reward": 210,
          "type": "boss",
          "enemyHealth": 140
        }
      ]
    },
    {
      "id": 3,
      "name": "王者试炼",
      "description": "综合运用风力、地形与武器特性完成终极挑战",
      "cosmeticReward": "王者炮手",
      "stages": [
        {
          "id": 11,
          "name": "霓虹追猎",
          "mapId": "rooftop",
          "difficulty": "easy",
          "targetRounds": 7,
          "reward": 150,
          "type": "normal"
        },
        {
          "id": 12,
          "name": "沙海伏击",
          "mapId": "desert",
          "difficulty": "normal",
          "targetRounds": 7,
          "reward": 160,
          "type": "normal"
        },
        {
          "id": 13,
          "name": "极寒突围",
          "mapId": "snow",
          "difficulty": "normal",
          "targetRounds": 6,
          "reward": 180,
          "type": "normal"
        },
        {
          "id": 14,
          "name": "陨石乱战",
          "mapId": "space",
          "difficulty": "hard",
          "targetRounds": 7,
          "reward": 220,
          "type": "challenge"
        },
        {
          "id": 15,
          "name": "藤蔓炮王",
          "mapId": "canopy",
          "difficulty": "hard",
          "targetRounds": 9,
          "reward": 300,
          "unlockWeapon": "rocket",
          "type": "boss",
          "enemyHealth": 150
        }
      ]
    }
  ]
};

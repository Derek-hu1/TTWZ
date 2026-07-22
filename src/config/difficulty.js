module.exports = {
  "easy": {
    "name": "简单",
    "description": "弹道误差较大，适合新手",
    "windFactor": 0.6,
    "obstacleFactor": 1,
    "botMoveChance": 0.5,
    "turnTimeLimit": 8,
    "botAccuracy": 18
  },
  "normal": {
    "name": "普通",
    "description": "会计算风力与落点",
    "windFactor": 1,
    "obstacleFactor": 1,
    "botMoveChance": 0.55,
    "turnTimeLimit": 7,
    "botAccuracy": 10
  },
  "hard": {
    "name": "困难",
    "description": "高精度机器人，挑战极限",
    "windFactor": 1.2,
    "obstacleFactor": 1.3,
    "botMoveChance": 0.7,
    "turnTimeLimit": 6,
    "botAccuracy": 5
  }
};

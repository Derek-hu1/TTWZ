module.exports = {
  "maps": [
    {
      "id": "rooftop",
      "name": "云巅霓虹断桥",
      "theme": "openArena",
      "weather": "neonDrift",
      "gravityScale": 1,
      "movementDrift": 1,
      "previewLabel": "高空桥战",
      "skyTop": "#10254e",
      "skyBottom": "#4e2e78",
      "ground": "#1b2948",
      "groundStyle": "skyBridge",
      "voidZones": [
        { "x": 614, "w": 52 }
      ],
      "accent": "#49e6d0",
      "backgroundAsset": "assets/maps/generated/map-sky-bridge-v3.png",
      "windMax": 2.4,
      "mechanic": {
        "type": "spring",
        "label": "弹簧跳台",
        "zones": [
          {
            "x": 315,
            "w": 90,
            "boost": 48
          },
          {
            "x": 875,
            "w": 90,
            "boost": 48
          }
        ]
      },
      "decorations": [
        "arenaScreen",
        "guideLights",
        "openRunway"
      ],
      "obstacles": [
        {
          "id": "roof-cover-left",
          "group": "wood",
          "x": 405,
          "y": 520,
          "w": 60,
          "h": 38,
          "type": "toyBlock",
          "hp": 42,
          "maxHp": 42
        },
        {
          "id": "roof-cover-right",
          "group": "wood",
          "x": 815,
          "y": 520,
          "w": 60,
          "h": 38,
          "type": "toyBlock",
          "hp": 42,
          "maxHp": 42
        }
      ]
    },
    {
      "id": "desert",
      "name": "沙海炮兵营",
      "theme": "toyDesert",
      "weather": "sandDrift",
      "gravityScale": 1,
      "movementDrift": 1,
      "previewLabel": "油桶连爆",
      "skyTop": "#45a6c8",
      "skyBottom": "#ffd476",
      "ground": "#c77836",
      "accent": "#ffe05d",
      "backgroundAsset": "assets/maps/generated/map-desert-camp-v2.png",
      "windMax": 3.2,
      "mechanic": {
        "type": "chainExplosion",
        "label": "油桶连爆",
        "chainRadius": 150,
        "chainDamage": 24
      },
      "decorations": [
        "radar",
        "toyTank",
        "dunes"
      ],
      "obstacles": [
        {
          "id": "desert-cover-left",
          "group": "wood",
          "x": 200,
          "y": 520,
          "w": 62,
          "h": 48,
          "type": "sandFort",
          "hp": 42,
          "maxHp": 42
        },
        {
          "id": "desert-bags",
          "group": "wood",
          "x": 460,
          "y": 500,
          "w": 118,
          "h": 58,
          "type": "sandFort",
          "hp": 52,
          "maxHp": 52
        },
        {
          "id": "desert-mid",
          "group": "metal",
          "x": 625,
          "y": 505,
          "w": 64,
          "h": 54,
          "type": "supplyCrate",
          "hp": 56,
          "maxHp": 56
        },
        {
          "id": "desert-barrel",
          "group": "metal",
          "x": 720,
          "y": 506,
          "w": 48,
          "h": 52,
          "type": "explosiveBarrel",
          "hp": 36,
          "maxHp": 36
        },
        {
          "id": "desert-barrel-chain",
          "group": "metal",
          "x": 786,
          "y": 506,
          "w": 48,
          "h": 52,
          "type": "explosiveBarrel",
          "hp": 36,
          "maxHp": 36
        },
        {
          "id": "desert-cover-right",
          "group": "wood",
          "x": 1018,
          "y": 520,
          "w": 62,
          "h": 48,
          "type": "sandFort",
          "hp": 42,
          "maxHp": 42
        }
      ]
    },
    {
      "id": "snow",
      "name": "极光冰港",
      "theme": "toyIcePort",
      "weather": "snow",
      "gravityScale": 1,
      "movementDrift": 1,
      "previewLabel": "冰面滑行",
      "skyTop": "#102746",
      "skyBottom": "#74b9d4",
      "ground": "#dff6fb",
      "accent": "#8fe8f1",
      "backgroundAsset": "assets/maps/generated/map-snow-outpost-v2.png",
      "windMax": 3.8,
      "skin": "aurora",
      "mechanic": {
        "type": "iceSlide",
        "label": "冰面滑行",
        "zones": [
          {
            "x": 270,
            "w": 250,
            "multiplier": 1.5
          },
          {
            "x": 760,
            "w": 250,
            "multiplier": 1.5
          }
        ]
      },
      "decorations": [
        "icePort",
        "containers",
        "searchlights"
      ],
      "spawnZones": [
        {
          "x": 45,
          "y": 560,
          "w": 230
        },
        {
          "x": 1005,
          "y": 560,
          "w": 230
        }
      ],
      "layers": [
        "background",
        "far",
        "ground",
        "obstacles",
        "effects"
      ],
      "features": {
        "wind": true,
        "craterDeformation": "enabled",
        "destructibleObstacles": true,
        "skins": true
      },
      "obstacles": [
        {
          "id": "ice-a",
          "group": "ice",
          "x": 382,
          "y": 497,
          "w": 66,
          "h": 62,
          "type": "ice",
          "hp": 50,
          "maxHp": 50
        },
        {
          "id": "ice-b",
          "group": "ice",
          "x": 445,
          "y": 518,
          "w": 54,
          "h": 42,
          "type": "ice",
          "hp": 42,
          "maxHp": 42
        },
        {
          "id": "metal-a",
          "group": "metal",
          "x": 594,
          "y": 496,
          "w": 82,
          "h": 64,
          "type": "metalCrate",
          "hp": 72,
          "maxHp": 72
        },
        {
          "id": "metal-b",
          "group": "metal",
          "x": 676,
          "y": 518,
          "w": 62,
          "h": 42,
          "type": "metalCrate",
          "hp": 56,
          "maxHp": 56
        },
        {
          "id": "wood-a",
          "group": "wood",
          "x": 786,
          "y": 518,
          "w": 58,
          "h": 42,
          "type": "woodCrate",
          "hp": 42,
          "maxHp": 42
        },
        {
          "id": "wood-b",
          "group": "wood",
          "x": 840,
          "y": 496,
          "w": 70,
          "h": 64,
          "type": "woodCrate",
          "hp": 50,
          "maxHp": 50
        }
      ]
    },
    {
      "id": "space",
      "name": "星环陨石带",
      "theme": "toySpace",
      "weather": "meteorDust",
      "gravityScale": 0.68,
      "movementDrift": 1.15,
      "previewLabel": "低重力炮战",
      "skyTop": "#08072c",
      "skyBottom": "#36116d",
      "ground": "#2b2052",
      "accent": "#b35cff",
      "backgroundAsset": "assets/maps/generated/map-space-ring-v2.png",
      "windMax": 1.8,
      "mechanic": {
        "type": "lowGravity",
        "label": "低重力 0.68G",
        "gravityScale": 0.68,
        "movementDrift": 1.15
      },
      "decorations": [
        "ringPlanets",
        "nebula",
        "spaceCannons",
        "asteroids"
      ],
      "obstacles": [
        {
          "id": "space-rock-left",
          "group": "rock",
          "x": 205,
          "y": 500,
          "w": 72,
          "h": 58,
          "type": "asteroidRock",
          "hp": 54,
          "maxHp": 54
        },
        {
          "id": "space-energy-left",
          "group": "energy",
          "x": 430,
          "y": 508,
          "w": 62,
          "h": 50,
          "type": "energyCrate",
          "hp": 48,
          "maxHp": 48
        },
        {
          "id": "space-platform-mid",
          "group": "rock",
          "x": 585,
          "y": 468,
          "w": 112,
          "h": 88,
          "type": "floatingRock",
          "hp": 68,
          "maxHp": 68
        },
        {
          "id": "space-cannon-wreck",
          "group": "metal",
          "x": 770,
          "y": 498,
          "w": 92,
          "h": 58,
          "type": "spaceCannon",
          "hp": 64,
          "maxHp": 64
        },
        {
          "id": "space-energy-right",
          "group": "energy",
          "x": 1005,
          "y": 508,
          "w": 62,
          "h": 50,
          "type": "energyCrate",
          "hp": 48,
          "maxHp": 48
        }
      ]
    },
    {
      "id": "canopy",
      "name": "藤蔓草丛",
      "theme": "toyCanopy",
      "weather": "leafDrift",
      "gravityScale": 1,
      "movementDrift": 1,
      "previewLabel": "上下草台",
      "skyTop": "#9fd2f2",
      "skyBottom": "#d7f2ff",
      "ground": "#26351f",
      "accent": "#75d64b",
      "backgroundAsset": "assets/maps/generated/map-canopy-ruins-v2.png",
      "windMax": 2.6,
      "skin": "canopy",
      "mechanic": {
        "type": "vineSwing",
        "label": "上下草台走位",
        "zones": [
          {
            "x": 190,
            "w": 118
          },
          {
            "x": 472,
            "w": 118
          }
        ]
      },
      "decorations": [
        "floatingIslands",
        "vines",
        "mountains",
        "collectibles"
      ],
      "spawnZones": [
        {
          "x": 45,
          "y": 570,
          "w": 135
        },
        {
          "x": 500,
          "y": 535,
          "w": 145
        }
      ],
      "layers": [
        "background",
        "far",
        "ground",
        "obstacles",
        "effects"
      ],
      "features": {
        "wind": true,
        "craterDeformation": "enabled",
        "destructibleObstacles": true,
        "skins": true
      },
      "obstacles": [
        {
          "id": "canopy-rock-left",
          "group": "rock",
          "x": 152,
          "y": 514,
          "w": 60,
          "h": 54,
          "type": "jungleRock",
          "hp": 50,
          "maxHp": 50
        },
        {
          "id": "canopy-vine-mid",
          "group": "wood",
          "x": 252,
          "y": 450,
          "w": 54,
          "h": 68,
          "type": "vineTotem",
          "hp": 54,
          "maxHp": 54
        },
        {
          "id": "canopy-gem-low",
          "group": "wood",
          "x": 375,
          "y": 538,
          "w": 62,
          "h": 52,
          "type": "gemCrate",
          "hp": 48,
          "maxHp": 48
        },
        {
          "id": "canopy-rock-right",
          "group": "rock",
          "x": 505,
          "y": 479,
          "w": 62,
          "h": 54,
          "type": "jungleRock",
          "hp": 50,
          "maxHp": 50
        },
        {
          "id": "canopy-vine-right",
          "group": "wood",
          "x": 620,
          "y": 512,
          "w": 50,
          "h": 60,
          "type": "vineTotem",
          "hp": 48,
          "maxHp": 48
        }
      ]
    }
  ]
};

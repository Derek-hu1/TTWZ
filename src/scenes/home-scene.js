const { WIDTH, HEIGHT, COLORS, MAPS } = require('../constants');
const { roundedRect, drawText, clamp } = require('../utils');

const LAYOUT = Object.freeze({
  header: Object.freeze({ x: 0, y: 0, w: WIDTH, h: 92 }),
  leftRail: Object.freeze({ x: 18, y: 112, w: 196, h: 504 }),
  stage: Object.freeze({ x: 230, y: 112, w: 820, h: 504 }),
  rightRail: Object.freeze({ x: 1066, y: 112, w: 196, h: 504 }),
  footer: Object.freeze({ x: 0, y: 636, w: WIDTH, h: 84 })
});

class HomeScene {
  constructor(game) {
    this.game = game;
  }

  render() {
    const ctx = this.game.ctx;
    const profile = this.game.storage.profile;
    const selectedMap = MAPS[this.game.selectedMap] || MAPS[0];

    this.drawBackground(ctx);
    this.drawHeader(ctx, profile);
    this.drawSettings(ctx);
    this.drawLeftRail(ctx, selectedMap);
    this.drawBattleStage(ctx, profile);
    this.drawRightRail(ctx);
    this.drawFooter(ctx, profile);
  }

  drawBackground(ctx) {
    const base = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    base.addColorStop(0, '#071f54');
    base.addColorStop(0.5, '#142e75');
    base.addColorStop(1, '#321454');
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const blueGlow = ctx.createRadialGradient(405, 335, 30, 405, 335, 440);
    blueGlow.addColorStop(0, 'rgba(27,193,255,0.34)');
    blueGlow.addColorStop(1, 'rgba(27,193,255,0)');
    ctx.fillStyle = blueGlow;
    ctx.fillRect(0, 80, 760, 570);

    const pinkGlow = ctx.createRadialGradient(920, 335, 30, 920, 335, 430);
    pinkGlow.addColorStop(0, 'rgba(255,49,196,0.32)');
    pinkGlow.addColorStop(1, 'rgba(255,49,196,0)');
    ctx.fillStyle = pinkGlow;
    ctx.fillRect(540, 80, 740, 570);

    ctx.save();
    ctx.globalAlpha = 0.2;
    for (let index = 0; index < 26; index += 1) {
      const x = (index * 173 + 47) % WIDTH;
      const y = 112 + ((index * 97) % 470);
      ctx.fillStyle = index % 3 === 0 ? '#ff8cdf' : '#79e7ff';
      ctx.fillRect(x, y, index % 4 === 0 ? 3 : 2, index % 4 === 0 ? 3 : 2);
    }
    ctx.restore();
  }

  drawHeader(ctx, profile) {
    const { x, y, w, h } = LAYOUT.header;
    const gradient = ctx.createLinearGradient(x, y, w, h);
    gradient.addColorStop(0, 'rgba(7,29,79,0.98)');
    gradient.addColorStop(1, 'rgba(37,22,82,0.98)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(125,190,255,0.42)';
    ctx.fillRect(0, h - 2, WIDTH, 2);

    ctx.save();
    ctx.beginPath();
    ctx.arc(36, 44, 13, 0, Math.PI * 2);
    const ballGrad = ctx.createRadialGradient(33, 41, 2, 36, 44, 13);
    ballGrad.addColorStop(0, '#5a6478');
    ballGrad.addColorStop(0.6, '#2a3040');
    ballGrad.addColorStop(1, '#15192a');
    ctx.fillStyle = ballGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(125,190,255,0.5)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(32, 40, 4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,210,63,0.7)';
    ctx.fill();
    ctx.restore();

    drawText(ctx, '弹弹王者', 58, 49, 36, '#ffffff', 'left', 900);

    ctx.save();
    ctx.beginPath();
    ctx.arc(232, 45, 34, 0, Math.PI * 2);
    ctx.fillStyle = '#ffcf3c';
    ctx.fill();
    ctx.clip();
    const avatar = this.game.assets && this.game.assets.characterSpark;
    if (avatar && avatar.loaded && !avatar.failed) {
      this.game.drawContainedImage(ctx, avatar, 198, 11, 68, 68, false);
    } else {
      drawText(ctx, '弹', 232, 45, 27, '#172033', 'center', 900);
    }
    ctx.restore();

    const growth = this.game.storage.getGrowthSummary();
    drawText(ctx, profile.nickname || '弹弹新兵', 278, 31, 22, '#ffffff', 'left', 900);
    drawText(ctx, `${profile.equippedTitle || growth.rank} Lv.${growth.level}`, 278, 61, 17, '#d5e8ff', 'left', 700);

    const progress = clamp(growth.progress || 0, 0, 1);
    roundedRect(ctx, 365, 52, 128, 12, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    roundedRect(ctx, 365, 52, Math.max(12, 128 * progress), 12, 6);
    ctx.fillStyle = '#44d8ff';
    ctx.fill();

    roundedRect(ctx, 1088, 22, 166, 48, 24);
    ctx.fillStyle = 'rgba(20,24,75,0.68)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(182,174,255,0.48)';
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(1118, 46, 18, 0, Math.PI * 2);
    ctx.fillStyle = '#ffbd2f';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffe58a';
    ctx.stroke();
    drawText(ctx, '¥', 1118, 46, 17, '#8b4c00', 'center', 900);
    drawText(ctx, `金币 ${profile.coins || 0}`, 1147, 46, 20, '#ffffff', 'left', 900);
  }

  drawSettings(ctx) {
    const x = 1066;
    const y = 45;
    const rOuter = 14;
    const rInner = 10;
    const rHole = 4;
    const teeth = 8;
    this.game.addButton('home-settings', '', x - rOuter - 2, y - rOuter - 2, (rOuter + 2) * 2, (rOuter + 2) * 2, () => this.game.analytics.track('settings_open', { source: 'home' }) || this.game.setScreen('settings'), { radius: 10 });
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < teeth * 2; i++) {
      const angle = (i / (teeth * 2)) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? rOuter : rInner;
      const px = x + Math.cos(angle) * r;
      const py = y + Math.sin(angle) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, rHole, 0, Math.PI * 2);
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fill();
    ctx.restore();
  }

  drawLeftRail(ctx, selectedMap) {
    this.drawRailSurface(ctx, LAYOUT.leftRail, '#2a73de');
    this.drawActionTile({
      id: 'mapChallenge',
      x: 32,
      y: 130,
      w: 168,
      h: 420,
      title: '开房间',
      subtitle: '选地图开局',
      image: this.game.assets && this.game.assets.mapBackgrounds
        ? this.game.assets.mapBackgrounds[selectedMap.id]
        : null,
      colors: ['#25a4e4', '#13579e'],
      action: () => this.game.openMapSelect('invite')
    });

    roundedRect(ctx, 32, 566, 168, 36, 18);
    ctx.fillStyle = 'rgba(4,33,91,0.76)';
    ctx.fill();
    drawText(ctx, '公平 1V1', 116, 584, 17, '#ffffff', 'center', 900);
  }

  drawRightRail(ctx) {
    this.drawRailSurface(ctx, LAYOUT.rightRail, '#7c3fe0');
    const skin = this.game.assets && this.game.assets.skinPreviews
      ? this.game.assets.skinPreviews.neonSpark
      : null;
    this.drawActionTile({
      id: 'shop',
      x: 1080,
      y: 130,
      w: 168,
      h: 420,
      title: '商城',
      subtitle: '武器与皮肤',
      image: skin,
      colors: ['#9d4be8', '#5822a7'],
      action: () => this.game.setScreen('shop')
    });
  }

  drawRailSurface(ctx, layout, accent) {
    const gradient = ctx.createLinearGradient(layout.x, layout.y, layout.x, layout.y + layout.h);
    gradient.addColorStop(0, `${accent}99`);
    gradient.addColorStop(1, 'rgba(9,31,86,0.9)');
    roundedRect(ctx, layout.x, layout.y, layout.w, layout.h, 24);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(133,190,255,0.38)';
    ctx.stroke();
  }

  drawActionTile(settings) {
    const ctx = this.game.ctx;
    const pressed = this.game.pressedButtonId === settings.id;
    this.game.addButton(
      settings.id,
      '',
      settings.x,
      settings.y,
      settings.w,
      settings.h,
      settings.action,
      { radius: 20 }
    );

    ctx.save();
    ctx.globalAlpha = pressed ? 0.75 : 1;
    const gradient = ctx.createLinearGradient(
      settings.x,
      settings.y,
      settings.x,
      settings.y + settings.h
    );
    gradient.addColorStop(0, settings.colors[0]);
    gradient.addColorStop(1, settings.colors[1]);
    roundedRect(ctx, settings.x, settings.y, settings.w, settings.h, 20);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(218,239,255,0.28)';
    ctx.stroke();

    const imageTop = settings.y + 12;
    const imageHeight = settings.h - 78;
    if (settings.image && settings.image.loaded && !settings.image.failed) {
      ctx.save();
      roundedRect(ctx, settings.x + 9, imageTop, settings.w - 18, imageHeight, 16);
      ctx.clip();
      ctx.drawImage(settings.image, settings.x + 9, imageTop, settings.w - 18, imageHeight);
      ctx.restore();
    } else {
      ctx.save();
      roundedRect(ctx, settings.x + 9, imageTop, settings.w - 18, imageHeight, 16);
      ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      ctx.fillRect(settings.x + 9, imageTop, settings.w - 18, imageHeight);
      ctx.strokeStyle = 'rgba(255,255,255,0.06)';
      ctx.lineWidth = 1;
      for (let lx = -imageHeight; lx < settings.w; lx += 16) {
        ctx.beginPath();
        ctx.moveTo(settings.x + 9 + lx, imageTop);
        ctx.lineTo(settings.x + 9 + lx + imageHeight, imageTop + imageHeight);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(settings.x + settings.w / 2, imageTop + imageHeight / 2 - 12, 26, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.15)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 2;
      ctx.stroke();
      drawText(ctx, settings.title.slice(0, 1), settings.x + settings.w / 2, imageTop + imageHeight / 2 - 12, 30, '#ffffff', 'center', 900);
      drawText(
        ctx,
        settings.fallbackLabel || '进入',
        settings.x + settings.w / 2,
        imageTop + imageHeight / 2 + 24,
        12,
        'rgba(255,255,255,0.5)',
        'center',
        700
      );
      ctx.restore();
    }

    drawText(ctx, settings.title, settings.x + settings.w / 2, settings.y + settings.h - 47, 23, '#ffffff', 'center', 900);
    drawText(ctx, settings.subtitle, settings.x + settings.w / 2, settings.y + settings.h - 20, 12, '#dbeafe', 'center', 700);
    ctx.restore();
  }

  drawBattleStage(ctx, profile) {
    const { x, y, w, h } = LAYOUT.stage;
    const stageGradient = ctx.createLinearGradient(x, y, x + w, y);
    stageGradient.addColorStop(0, 'rgba(10,115,231,0.78)');
    stageGradient.addColorStop(0.5, 'rgba(22,46,135,0.9)');
    stageGradient.addColorStop(1, 'rgba(203,34,156,0.78)');
    roundedRect(ctx, x, y, w, h, 24);
    ctx.fillStyle = stageGradient;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(122,190,255,0.46)';
    ctx.stroke();

    this.drawStageLights(ctx, x, y, w);
    this.drawStagePlatform(ctx, x, y, w);
    this.drawPlayers(ctx, profile);

    const vsLogo = this.game.assets && this.game.assets.vsLogo;
    if (vsLogo && vsLogo.loaded && !vsLogo.failed) {
      ctx.save();
      ctx.shadowColor = 'rgba(9,10,66,0.52)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(vsLogo, x + w / 2 - 112, y + 102, 224, 140);
      ctx.restore();
    } else {
      drawText(ctx, 'VS', x + w / 2, y + 194, 92, '#ffffff', 'center', 900);
    }
    drawText(ctx, '好友正在等你开炮', x + w / 2, y + 292, 25, '#ffffff', 'center', 900);
    drawText(ctx, '我方玩家', x + 250, y + 350, 18, '#d9f6ff', 'center', 900);
    drawText(ctx, '等待对手', x + w - 250, y + 350, 18, '#ffe0f6', 'center', 900);

    this.drawCta({
      id: 'quickMatch',
      x: x + 72,
      y: y + 386,
      w: 320,
      h: 92,
      title: '立即匹配',
      subtitle: '1分钟开局',
      colors: ['#ffe26c', '#ffae2f'],
      textColor: COLORS.ink,
      action: () => {
        this.game.analytics.track('quick_start_click', { source: 'home_command_center' });
        this.game.beginQuickMatch();
      }
    });

    this.drawCta({
      id: 'friend',
      x: x + 428,
      y: y + 386,
      w: 320,
      h: 92,
      title: '邀请好友',
      subtitle: '好友进房 · 双方得挑战奖励',
      colors: ['#c05cff', '#8425e8'],
      textColor: '#ffffff',
      action: () => {
        this.game.analytics.track('friend_invite_entry_click', { source: 'home_command_center' });
        this.game.openMapSelect('invite');
      }
    });
  }

  drawCta(settings) {
    const ctx = this.game.ctx;
    this.game.addButton(
      settings.id,
      '',
      settings.x,
      settings.y,
      settings.w,
      settings.h,
      settings.action,
      {}
    );
    const pressed = this.game.pressedButtonId === settings.id;
    ctx.save();
    ctx.globalAlpha = pressed ? 0.7 : 1;
    if (pressed) {
      ctx.translate(settings.x + settings.w / 2, settings.y + settings.h / 2);
      ctx.scale(0.96, 0.96);
      ctx.translate(-(settings.x + settings.w / 2), -(settings.y + settings.h / 2));
    }
    ctx.shadowColor = 'rgba(5,8,45,0.42)';
    ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    roundedRect(ctx, settings.x, settings.y, settings.w, settings.h, 22);
    const gradient = ctx.createLinearGradient(settings.x, settings.y, settings.x, settings.y + settings.h);
    gradient.addColorStop(0, settings.colors[0]);
    gradient.addColorStop(1, settings.colors[1]);
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.stroke();
    roundedRect(ctx, settings.x + 16, settings.y + 9, settings.w - 32, 16, 8);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fill();
    drawText(ctx, settings.title, settings.x + settings.w / 2, settings.y + 42, 33, settings.textColor, 'center', 900);
    drawText(ctx, settings.subtitle, settings.x + settings.w / 2, settings.y + 70, 15, settings.textColor, 'center', 800);
    ctx.restore();
  }

  drawStageLights(ctx, x, y, w) {
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const blue = ctx.createRadialGradient(x + 220, y + 165, 20, x + 220, y + 165, 270);
    blue.addColorStop(0, 'rgba(57,218,255,0.66)');
    blue.addColorStop(1, 'rgba(57,218,255,0)');
    ctx.fillStyle = blue;
    ctx.fillRect(x, y, w / 2, 360);
    const pink = ctx.createRadialGradient(x + w - 220, y + 165, 20, x + w - 220, y + 165, 270);
    pink.addColorStop(0, 'rgba(255,87,219,0.6)');
    pink.addColorStop(1, 'rgba(255,87,219,0)');
    ctx.fillStyle = pink;
    ctx.fillRect(x + w / 2, y, w / 2, 360);
    ctx.restore();
  }

  drawStagePlatform(ctx, x, y, w) {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + 350, 330, 58, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(15,17,72,0.76)';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(105,174,255,0.58)';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + 337, 285, 38, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(72,49,179,0.46)';
    ctx.fill();
    ctx.restore();
  }

  drawPlayers(ctx) {
    this.game.drawLobbyCharacter('characterSpark', 292, 132, 300, 345, {
      fallback: '#42d3ff',
      shadow: 'rgba(48,216,255,0.48)',
      shadowBlur: 24
    });

    const opponent = this.game.assets && this.game.assets.characterFrost;
    ctx.save();
    if (opponent && opponent.loaded && !opponent.failed) {
      ctx.shadowColor = '#ff55d4';
      ctx.shadowBlur = 30;
      const silhouette = this.getOpponentSilhouette(opponent);
      if (silhouette) ctx.drawImage(silhouette, 746, 152, 226, 320);
      else {
        ctx.globalAlpha = 0.28;
        ctx.drawImage(opponent, 746, 152, 226, 320);
      }
    } else {
      ctx.beginPath();
      ctx.arc(858, 292, 104, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(47,14,91,0.88)';
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(223,115,245,0.4)';
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    drawText(ctx, '?', 860, 265, 58, '#df73f5', 'center', 900);
    drawText(ctx, '等待对手', 860, 330, 16, 'rgba(223,115,245,0.7)', 'center', 700);
  }

  getOpponentSilhouette(image) {
    if (this.opponentSilhouette) return this.opponentSilhouette;
    try {
      const canvas = this.game.platform.isWechat
        ? wx.createCanvas()
        : document.createElement('canvas');
      canvas.width = 226;
      canvas.height = 320;
      const ctx = canvas.getContext('2d');
      this.game.drawContainedImage(ctx, image, 0, 0, 226, 320, false);
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#35105f';
      ctx.fillRect(0, 0, 226, 320);
      ctx.globalCompositeOperation = 'source-over';
      this.opponentSilhouette = canvas;
      return canvas;
    } catch (_) {
      return null;
    }
  }

  drawFooter(ctx) {
    const { x, y, w, h } = LAYOUT.footer;
    const summary = this.game.storage.getRetentionSummary();
    const newbie = summary.newbiePlan;
    const daily = summary.dailyTasks.active || { title: '完成 3 场对战', current: 0, target: 3 };
    const growth = summary.growth;
    const progress = clamp(newbie.current / Math.max(1, newbie.target), 0, 1);
    const primaryCopy = newbie.canClaim
      ? `新兵第${newbie.day}天奖励可领取：+${newbie.reward}金币`
      : `新兵第${newbie.day}天：${newbie.title}`;
    const secondaryCopy = newbie.canClaim
      ? '点击领取，领完继续打一局提升留存'
      : `进度 ${newbie.current}/${newbie.target} · 今日任务：${daily.title}`;

    const gradient = ctx.createLinearGradient(x, y, w, y);
    gradient.addColorStop(0, 'rgba(12,47,111,0.98)');
    gradient.addColorStop(1, 'rgba(48,26,92,0.98)');
    ctx.fillStyle = gradient;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(123,166,255,0.42)';
    ctx.fillRect(0, y, WIDTH, 2);

    roundedRect(ctx, 232, y + 12, 548, 60, 20);
    ctx.fillStyle = newbie.canClaim ? 'rgba(255,210,63,0.22)' : 'rgba(255,255,255,0.1)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = newbie.canClaim ? 'rgba(255,216,112,0.72)' : 'rgba(144,196,255,0.32)';
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(266, y + 42, 22, 0, Math.PI * 2);
    ctx.fillStyle = newbie.canClaim ? '#ffd23f' : '#3ed5ff';
    ctx.fill();
    drawText(ctx, newbie.canClaim ? '领' : String(newbie.day), 266, y + 42, 17, '#172033', 'center', 900);

    drawText(ctx, primaryCopy, 302, y + 33, 18, '#ffffff', 'left', 900);
    drawText(ctx, secondaryCopy, 302, y + 58, 13, '#cfe7ff', 'left', 700);

    roundedRect(ctx, 610, y + 42, 140, 12, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fill();
    if (progress > 0) {
      roundedRect(ctx, 610, y + 42, 140 * progress, 12, 6);
      ctx.fillStyle = '#ffd43f';
      ctx.fill();
    }

    roundedRect(ctx, 808, y + 12, 200, 60, 20);
    ctx.fillStyle = growth.availableRewards.length ? 'rgba(51,209,122,0.2)' : 'rgba(255,255,255,0.1)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = growth.availableRewards.length ? 'rgba(130,255,190,0.58)' : 'rgba(144,196,255,0.28)';
    ctx.stroke();
    drawText(ctx, growth.availableRewards.length ? '成长补给可领' : `${growth.rank} Lv.${growth.level}`, 908, y + 34, 17, '#ffffff', 'center', 900);
    drawText(ctx, `${growth.exp}/${growth.nextExp} 经验`, 908, y + 58, 13, '#cfe7ff', 'center', 700);

    this.game.addButton('footerRetention', '', 232, y + 12, 548, 60, () => {
      this.game.handleRetentionFooterAction();
    }, {});
    this.game.addButton('footerGrowthReward', '', 808, y + 12, 200, 60, () => {
      this.game.claimAvailableGrowthReward();
    }, {});
    this.game.addButton('footerEvent', '', 1040, y + 17, 150, 50, () => {
      this.game.setScreen('event');
    }, {});
    roundedRect(ctx, 1040, y + 17, 150, 50, 18);
    ctx.fillStyle = 'rgba(255,187,47,0.18)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(255,216,112,0.38)';
    ctx.stroke();
    drawText(ctx, '首周奖励', 1115, y + 42, 18, '#ffd861', 'center', 900);
  }

  getCoreEntries() {
    return ['quickMatch', 'friend', 'mapChallenge', 'shop'];
  }
}

module.exports = { HomeScene, HOME_LAYOUT: LAYOUT };

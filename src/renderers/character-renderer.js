/**
 * 角色渲染器 - Canvas 绘制的 4 个角色
 * 每个角色是"活体大炮"拟人化设计
 */

const { roundedRect, drawText } = require('../utils');

const CHARACTERS = {
  spark: {
    id: 'spark',
    name: '火花上尉',
    tag: '热血冲动',
    color: '#ffb830',
    colorDark: '#cc7a00',
    colorLight: '#ffe066',
    eyeColor: '#ff4444',
    description: '开场就轰，不留余地',
  },
  frost: {
    id: 'frost',
    name: '霜冻中尉',
    tag: '冷静精准',
    color: '#68c8ff',
    colorDark: '#2a8abf',
    colorLight: '#b8e8ff',
    eyeColor: '#4466ff',
    description: '一击必杀，冰封全场',
  },
  iron: {
    id: 'iron',
    name: '铁壁军士',
    tag: '稳重防御',
    color: '#8899aa',
    colorDark: '#556677',
    colorLight: '#bbccdd',
    eyeColor: '#ff8800',
    description: '不易打跑，坚如磐石',
  },
  emerald: {
    id: 'emerald',
    name: '翠影狙手',
    tag: '灵活隐蔽',
    color: '#44bb66',
    colorDark: '#227744',
    colorLight: '#88eeaa',
    eyeColor: '#ffff44',
    description: '角度刁钻，神出鬼没',
  },
};

/**
 * 绘制角色（活体大炮拟人化）
 * @param {CanvasRenderingContext2D} ctx
 * @param {string} characterId - spark|frost|iron|emerald
 * @param {number} x - 中心 X
 * @param {number} y - 底部 Y（角色站立位置）
 * @param {number} w - 总宽度
 * @param {number} h - 总高度
 * @param {object} options - { flip, expression, recoil, deathProgress, idleBob }
 */
function drawCharacter(ctx, characterId, x, y, w, h, options) {
  const opts = options || {};
  const ch = CHARACTERS[characterId] || CHARACTERS.spark;
  const flip = opts.flip ? -1 : 1;
  const expression = opts.expression || 'normal'; // normal, hurt, aim, victory, dead
  const recoil = opts.recoil || 0;
  const deathProgress = opts.deathProgress || 0;
  const idleBob = opts.idleBob || 0;

  ctx.save();
  ctx.translate(x, y + idleBob);

  // 死亡动画：旋转 + 倒地 + 变灰
  if (deathProgress > 0) {
    const angle = deathProgress * Math.PI / 2;
    const alpha = 1 - deathProgress * 0.6;
    ctx.rotate(angle * flip);
    ctx.globalAlpha = Math.max(0.1, alpha);
  }

  // 后坐力倾斜
  if (recoil > 0 && deathProgress <= 0) {
    ctx.rotate(recoil * flip * 0.08);
  }

  ctx.scale(flip, 1);

  // 按比例计算各部分尺寸
  const bodyH = h * 0.55;
  const bodyW = w * 0.5;
  const bodyTop = -h;
  const bodyBottom = -h + bodyH;
  const barrelLen = w * 0.65;
  const barrelH = h * 0.16;
  const barrelY = bodyTop + h * 0.15;
  const treadH = h * 0.22;
  const treadY = bodyBottom;

  // ── 底座/履带 ──
  drawTread(ctx, ch, -bodyW * 0.6, treadY, bodyW * 1.2, treadH, opts);

  // ── 身体主体 ──
  drawBody(ctx, ch, -bodyW * 0.45, bodyTop + h * 0.1, bodyW * 0.9, bodyH * 0.8, opts);

  // ── 炮管 ──
  drawBarrel(ctx, ch, bodyW * 0.2, barrelY, barrelLen, barrelH, opts);

  // ── 面部（眼睛 + 表情）──
  drawFace(ctx, ch, 0, bodyTop + h * 0.35, expression, opts);

  // ── 装饰细节 ──
  drawDetails(ctx, ch, -bodyW * 0.45, bodyTop + h * 0.1, bodyW * 0.9, bodyH * 0.8, opts);

  ctx.restore();
}

/**
 * 绘制履带/底座
 */
function drawTread(ctx, ch, x, y, w, h, opts) {
  // 梯形底座
  ctx.beginPath();
  ctx.moveTo(x - w * 0.1, y + h);
  ctx.lineTo(x + w * 1.1, y + h);
  ctx.lineTo(x + w * 0.95, y);
  ctx.lineTo(x - w * 0.05, y);
  ctx.closePath();

  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, ch.color);
  grad.addColorStop(1, ch.colorDark);
  ctx.fillStyle = grad;
  ctx.fill();

  // 高光线
  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.05, y + 2);
  ctx.lineTo(x + w * 0.95, y + 2);
  ctx.stroke();

  // 履带纹理 — 横线
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 1;
  const treadCount = 5;
  for (let i = 0; i < treadCount; i++) {
    const ty = y + (i + 1) * h / (treadCount + 1);
    ctx.beginPath();
    ctx.moveTo(x + w * 0.05, ty);
    ctx.lineTo(x + w * 0.95, ty);
    ctx.stroke();
  }

  // 底部阴影
  ctx.fillStyle = 'rgba(0,0,0,0.15)';
  roundedRect(ctx, x - 4, y + h - 4, w + 8, 5, 2);
  ctx.fill();
}

/**
 * 绘制身体主体
 */
function drawBody(ctx, ch, x, y, w, h, opts) {
  // 主体 — 圆角矩形
  roundedRect(ctx, x, y, w, h, 10);
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, ch.colorLight);
  grad.addColorStop(0.4, ch.color);
  grad.addColorStop(1, ch.colorDark);
  ctx.fillStyle = grad;
  ctx.fill();

  // 描边
  ctx.strokeStyle = 'rgba(0,0,0,0.2)';
  ctx.lineWidth = 2;
  roundedRect(ctx, x, y, w, h, 10);
  ctx.stroke();

  // 装甲板线条 — 横向
  ctx.strokeStyle = 'rgba(0,0,0,0.1)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x + 8, y + h * 0.35);
  ctx.lineTo(x + w - 8, y + h * 0.35);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + 10, y + h * 0.6);
  ctx.lineTo(x + w - 10, y + h * 0.6);
  ctx.stroke();
}

/**
 * 绘制炮管
 */
function drawBarrel(ctx, ch, x, y, len, h, opts) {
  // 炮管主体 — 长方形
  const barrelGrad = ctx.createLinearGradient(x, y, x, y + h);
  barrelGrad.addColorStop(0, lightenColor(ch.color, 30));
  barrelGrad.addColorStop(0.5, ch.color);
  barrelGrad.addColorStop(1, ch.colorDark);
  ctx.fillStyle = barrelGrad;

  roundedRect(ctx, x, y, len, h, 3);
  ctx.fill();

  // 炮管高光
  ctx.fillStyle = 'rgba(255,255,255,0.15)';
  roundedRect(ctx, x + 3, y + 2, len * 0.6, h * 0.35, 2);
  ctx.fill();

  // 炮口 — 深色圆形
  ctx.beginPath();
  ctx.arc(x + len, y + h / 2, h * 0.7, 0, Math.PI * 2);
  ctx.fillStyle = darkenColor(ch.color, 40);
  ctx.fill();

  // 炮口内圈
  ctx.beginPath();
  ctx.arc(x + len, y + h / 2, h * 0.4, 0, Math.PI * 2);
  ctx.fillStyle = darkenColor(ch.colorDark, 30);
  ctx.fill();

  // 炮管下方支撑
  ctx.fillStyle = ch.colorDark;
  roundedRect(ctx, x + len * 0.1, y + h, len * 0.25, h * 0.5, 2);
  ctx.fill();
}

/**
 * 绘制面部表情
 */
function drawFace(ctx, ch, x, y, expression, opts) {
  const eyeW = 10;
  const eyeH = 12;
  const eyeSpacing = 22;

  // 眉毛位置（不同表情不同）
  let browY = y - 18;
  let browAngle = 0;

  switch (expression) {
    case 'hurt':
      // X 眼
      drawXEyes(ctx, x - eyeSpacing / 2, y, eyeW, eyeH);
      drawXEyes(ctx, x + eyeSpacing / 2, y, eyeW, eyeH);
      browY = y - 22;
      browAngle = -0.3;
      break;
    case 'aim':
      // 眯眼 — 横线
      drawAimEyes(ctx, x - eyeSpacing / 2, y, eyeW, eyeH);
      drawAimEyes(ctx, x + eyeSpacing / 2, y, eyeW, eyeH);
      browY = y - 20;
      browAngle = 0.2;
      break;
    case 'victory':
      // 笑眼 — 弯弯
      drawSmileEyes(ctx, x - eyeSpacing / 2, y, eyeW, eyeH);
      drawSmileEyes(ctx, x + eyeSpacing / 2, y, eyeW, eyeH);
      // 笑嘴
      ctx.beginPath();
      ctx.arc(x, y + 22, 12, 0.1 * Math.PI, 0.9 * Math.PI);
      ctx.strokeStyle = '#26325d';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      browY = y - 22;
      browAngle = 0.15;
      break;
    case 'dead':
      // 叉眼 + 下垂嘴
      drawXEyes(ctx, x - eyeSpacing / 2, y, eyeW, eyeH);
      drawXEyes(ctx, x + eyeSpacing / 2, y, eyeW, eyeH);
      ctx.beginPath();
      ctx.arc(x, y + 24, 10, 1.1 * Math.PI, 1.9 * Math.PI);
      ctx.strokeStyle = '#26325d';
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    default:
      // 正常 — 圆眼
      drawNormalEyes(ctx, ch, x - eyeSpacing / 2, y, eyeW, eyeH);
      drawNormalEyes(ctx, ch, x + eyeSpacing / 2, y, eyeW, eyeH);
      // 小嘴
      ctx.beginPath();
      ctx.arc(x, y + 20, 6, 0, Math.PI);
      ctx.strokeStyle = '#26325d';
      ctx.lineWidth = 2;
      ctx.stroke();
      browY = y - 20;
      break;
  }

  // 眉毛
  drawBrow(ctx, x - eyeSpacing / 2, browY, browAngle);
  drawBrow(ctx, x + eyeSpacing / 2, browY, browAngle);
}

function drawNormalEyes(ctx, ch, x, y, w, h) {
  ctx.beginPath();
  ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.strokeStyle = '#26325d';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 瞳孔
  ctx.beginPath();
  ctx.arc(x + 1, y + 1, w * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = ch.eyeColor;
  ctx.fill();

  // 高光
  ctx.beginPath();
  ctx.arc(x - 1, y - 2, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
}

function drawXEyes(ctx, x, y, w, h) {
  ctx.strokeStyle = '#26325d';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h / 2);
  ctx.lineTo(x + w / 2, y + h / 2);
  ctx.moveTo(x + w / 2, y - h / 2);
  ctx.lineTo(x - w / 2, y + h / 2);
  ctx.stroke();
}

function drawAimEyes(ctx, x, y, w, h) {
  ctx.strokeStyle = '#26325d';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y);
  ctx.lineTo(x + w / 2, y);
  ctx.stroke();
}

function drawSmileEyes(ctx, x, y, w, h) {
  ctx.strokeStyle = '#26325d';
  ctx.lineWidth = 2.5;
  // 左眼弯
  ctx.beginPath();
  ctx.arc(x, y + 2, w / 2, 0.2 * Math.PI, 0.8 * Math.PI);
  ctx.stroke();
  // 右眼弯
  ctx.beginPath();
  ctx.arc(x, y + 2, w / 2, 1.2 * Math.PI, 1.8 * Math.PI);
  ctx.stroke();
}

function drawBrow(ctx, x, y, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = '#26325d';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-8, 0);
  ctx.lineTo(8, 0);
  ctx.stroke();
  ctx.restore();
}

/**
 * 绘制装饰细节
 */
function drawDetails(ctx, ch, x, y, w, h, opts) {
  // 身体上的铆钉/螺栓
  const boltPositions = [
    [x + w * 0.15, y + h * 0.2],
    [x + w * 0.85, y + h * 0.2],
    [x + w * 0.15, y + h * 0.75],
    [x + w * 0.85, y + h * 0.75],
  ];
  boltPositions.forEach(([bx, by]) => {
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fillStyle = ch.colorDark;
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  // 能量核心（身体中央发光点）
  const coreX = x + w / 2;
  const coreY = y + h * 0.45;
  const now = Date.now();
  const corePulse = 0.6 + Math.sin(now / 300) * 0.2;

  ctx.beginPath();
  ctx.arc(coreX, coreY, 5, 0, Math.PI * 2);
  ctx.fillStyle = ch.colorLight;
  ctx.globalAlpha = corePulse;
  ctx.fill();
  ctx.globalAlpha = 1;

  // 核心光晕
  ctx.beginPath();
  ctx.arc(coreX, coreY, 10, 0, Math.PI * 2);
  ctx.fillStyle = ch.color;
  ctx.globalAlpha = corePulse * 0.2;
  ctx.fill();
  ctx.globalAlpha = 1;
}

// ── 颜色工具函数 ──
function lightenColor(hex, amount) {
  const r = Math.min(255, parseInt(hex.slice(1, 3), 16) + amount);
  const g = Math.min(255, parseInt(hex.slice(3, 5), 16) + amount);
  const b = Math.min(255, parseInt(hex.slice(5, 7), 16) + amount);
  return `rgb(${r},${g},${b})`;
}

function darkenColor(hex, amount) {
  const r = Math.max(0, parseInt(hex.slice(1, 3), 16) - amount);
  const g = Math.max(0, parseInt(hex.slice(3, 5), 16) - amount);
  const b = Math.max(0, parseInt(hex.slice(5, 7), 16) - amount);
  return `rgb(${r},${g},${b})`;
}

function hexToRgb(hex) {
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16),
  };
}

// ── 角色选择界面的预览绘制 ──
function drawCharacterPreview(ctx, characterId, x, y, size, opts) {
  const ch = CHARACTERS[characterId];
  if (!ch) return;

  const half = size / 2;

  // 背景圆
  ctx.beginPath();
  ctx.arc(x, y, half, 0, Math.PI * 2);
  const bgGrad = ctx.createRadialGradient(x - half * 0.3, y - half * 0.3, 0, x, y, half);
  // 解析颜色为 rgb
  const lc = hexToRgb(ch.colorLight);
  const dc = hexToRgb(ch.color);
  bgGrad.addColorStop(0, `rgba(${lc.r},${lc.g},${lc.b},0.25)`);
  bgGrad.addColorStop(1, `rgba(${dc.r},${dc.g},${dc.b},0.12)`);
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // 绘制角色（居中）
  drawCharacter(ctx, characterId, x, y + half * 0.6, size * 0.7, size * 0.85, opts);

  // 名字
  drawText(ctx, ch.name, x, y + half + 20, 16, ch.color, 'center', 700);

  // 标签
  drawText(ctx, ch.tag, x, y + half + 38, 12, 'rgba(100,100,120,0.8)', 'center', 500);
}

// ── 导出 ──
if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CHARACTERS, drawCharacter, drawCharacterPreview };
}

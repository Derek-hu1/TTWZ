const { getElementEffect } = require('../config/element-effects');

function withAlpha(hex, alpha) {
  const value = Math.max(0, Math.min(255, Math.round(alpha * 255)))
    .toString(16)
    .padStart(2, '0');
  return `${hex}${value}`;
}

function polygon(ctx, points) {
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point[0], point[1]);
    else ctx.lineTo(point[0], point[1]);
  });
  ctx.closePath();
}

function drawPath(ctx, points) {
  if (points.length < 2) return;
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  });
}

function resolveElement(projectile, weapon) {
  return (projectile && projectile.element) || (weapon && weapon.element) || null;
}

function drawElementTrail(ctx, projectile, weapon, time, hasSprite) {
  const fx = getElementEffect(resolveElement(projectile, weapon));
  if (!fx || !projectile.trail || projectile.trail.length < 2) return false;
  const points = projectile.trail.slice(-18);
  const trailScale = hasSprite ? 0.62 : 1;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (fx.id === 'earth') {
    points.forEach((point, index) => {
      if (index % 2 !== 0) return;
      const progress = (index + 1) / points.length;
      ctx.globalAlpha = progress * 0.34 * trailScale;
      ctx.fillStyle = index % 4 ? fx.primary : fx.secondary;
      ctx.beginPath();
      ctx.arc(point.x, point.y, 3 + (1 - progress) * 7, 0, Math.PI * 2);
      ctx.fill();
    });
  } else {
    drawPath(ctx, points);
    ctx.globalAlpha = (fx.id === 'metal' ? 0.82 : 0.34) * trailScale;
    ctx.strokeStyle = fx.primary;
    ctx.lineWidth = fx.trailWidth * trailScale;
    ctx.stroke();

    drawPath(ctx, points.slice(Math.floor(points.length * 0.38)));
    ctx.globalAlpha = (fx.id === 'water' ? 0.74 : 0.88) * trailScale;
    ctx.strokeStyle = fx.highlight;
    ctx.lineWidth = Math.max(1, fx.trailWidth * 0.28 * trailScale);
    ctx.stroke();
  }

  points.forEach((point, index) => {
    if (index % 4 !== 0) return;
    const pulse = Math.sin(time / 120 + index * 1.7);
    ctx.save();
    ctx.translate(point.x, point.y);
    ctx.rotate(index + time / 650);
    ctx.globalAlpha = (0.28 + (index / points.length) * 0.45) * trailScale;
    if (fx.id === 'ice' || fx.id === 'metal') {
      polygon(ctx, [[0, -3], [2.4, 0], [0, 3], [-2.4, 0]]);
      ctx.fillStyle = fx.secondary;
      ctx.fill();
    } else if (fx.id === 'water') {
      ctx.beginPath();
      ctx.arc(0, pulse * 2, 2.2 + index % 3, 0, Math.PI * 2);
      ctx.strokeStyle = fx.highlight;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (fx.id === 'wood') {
      ctx.scale(1, 0.55);
      ctx.beginPath();
      ctx.ellipse(0, 0, 4, 2.6, 0, 0, Math.PI * 2);
      ctx.fillStyle = index % 8 ? fx.secondary : fx.highlight;
      ctx.fill();
    } else if (fx.id === 'fire') {
      ctx.beginPath();
      ctx.arc(0, pulse * 3, 1.8 + index % 3, 0, Math.PI * 2);
      ctx.fillStyle = index % 8 ? fx.secondary : fx.highlight;
      ctx.fill();
    }
    ctx.restore();
  });
  ctx.restore();
  return true;
}

function drawFireProjectile(ctx, fx, time) {
  const pulse = 1 + Math.sin(time / 70) * 0.08;
  ctx.scale(pulse, pulse);
  polygon(ctx, [[-16, 0], [-8, -9], [4, -12], [15, -5], [19, 0], [14, 7], [2, 12], [-9, 8]]);
  const gradient = ctx.createRadialGradient(5, -2, 1, 0, 0, 19);
  gradient.addColorStop(0, fx.highlight);
  gradient.addColorStop(0.38, fx.secondary);
  gradient.addColorStop(1, fx.primary);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = fx.shadow;
  ctx.lineWidth = 2;
  ctx.stroke();
  polygon(ctx, [[-13, 0], [-4, -4], [4, 0], [-4, 4]]);
  ctx.fillStyle = '#6f251b';
  ctx.fill();
}

function drawIceProjectile(ctx, fx) {
  polygon(ctx, [[-16, 0], [-6, -10], [7, -8], [19, 0], [7, 8], [-6, 10]]);
  ctx.fillStyle = fx.primary;
  ctx.fill();
  ctx.strokeStyle = fx.highlight;
  ctx.lineWidth = 2;
  ctx.stroke();
  polygon(ctx, [[-5, 0], [4, -6], [15, 0], [4, 3]]);
  ctx.fillStyle = fx.secondary;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-8, -6);
  ctx.lineTo(9, 4);
  ctx.strokeStyle = withAlpha(fx.highlight, 0.72);
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function drawMetalProjectile(ctx, fx) {
  polygon(ctx, [[-17, -7], [8, -7], [22, 0], [8, 7], [-17, 7], [-11, 0]]);
  const gradient = ctx.createLinearGradient(-18, -8, 20, 8);
  gradient.addColorStop(0, fx.shadow);
  gradient.addColorStop(0.42, fx.primary);
  gradient.addColorStop(0.68, fx.highlight);
  gradient.addColorStop(1, fx.secondary);
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.strokeStyle = '#5d431e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-8, -6);
  ctx.lineTo(-2, 0);
  ctx.lineTo(-8, 6);
  ctx.strokeStyle = fx.highlight;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function drawWaterProjectile(ctx, fx, time) {
  const wobble = Math.sin(time / 85) * 0.08;
  ctx.scale(1 + wobble, 1 - wobble);
  const gradient = ctx.createRadialGradient(5, -5, 2, 0, 0, 18);
  gradient.addColorStop(0, fx.highlight);
  gradient.addColorStop(0.38, fx.secondary);
  gradient.addColorStop(1, fx.primary);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.ellipse(0, 0, 18, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = fx.shadow;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(1, 0, 8, -0.8, 2.4);
  ctx.strokeStyle = fx.highlight;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-8, -8, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = fx.highlight;
  ctx.fill();
}

function drawWoodProjectile(ctx, fx) {
  polygon(ctx, [[-15, 0], [-9, -9], [6, -11], [16, -4], [19, 0], [14, 6], [5, 11], [-9, 8]]);
  ctx.fillStyle = '#7d4a27';
  ctx.fill();
  ctx.strokeStyle = fx.shadow;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(2, 0, 6, 0, Math.PI * 2);
  ctx.fillStyle = fx.primary;
  ctx.fill();
  ctx.strokeStyle = fx.secondary;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-13, -6);
  ctx.lineTo(14, 7);
  ctx.moveTo(-11, 7);
  ctx.lineTo(10, -8);
  ctx.strokeStyle = fx.primary;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  [[-7, -10], [4, -12], [13, -7], [13, 8], [-4, 11]].forEach(([x, y]) => {
    polygon(ctx, [[x, y - 3], [x + 3, y], [x, y + 3], [x - 2, y]]);
    ctx.fillStyle = fx.secondary;
    ctx.fill();
  });
}

function drawEarthProjectile(ctx, fx) {
  polygon(ctx, [[-17, -4], [-9, -13], [5, -11], [17, -5], [20, 4], [9, 12], [-6, 11], [-18, 5]]);
  ctx.fillStyle = fx.primary;
  ctx.fill();
  ctx.strokeStyle = fx.shadow;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  polygon(ctx, [[-4, -5], [5, -8], [10, 0], [4, 8], [-5, 5]]);
  ctx.fillStyle = fx.secondary;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-13, -2);
  ctx.lineTo(-5, 1);
  ctx.lineTo(0, -4);
  ctx.moveTo(6, -8);
  ctx.lineTo(4, 1);
  ctx.lineTo(12, 6);
  ctx.strokeStyle = fx.highlight;
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawElementProjectile(ctx, projectile, weapon, time, sprite) {
  const fx = getElementEffect(resolveElement(projectile, weapon));
  if (!fx) return false;
  const angle = Math.atan2(projectile.vy, projectile.vx);
  ctx.save();
  ctx.translate(projectile.x, projectile.y);
  ctx.rotate(angle);
  if (sprite && fx.spriteSize && fx.spriteAnchor) {
    const width = fx.spriteSize.width;
    const height = fx.spriteSize.height;
    ctx.drawImage(
      sprite,
      -width * fx.spriteAnchor.x,
      -height * fx.spriteAnchor.y,
      width,
      height
    );
    ctx.restore();
    return true;
  }
  ctx.shadowColor = fx.primary;
  ctx.shadowBlur = fx.id === 'metal' ? 8 : 13;
  ctx.lineJoin = 'round';
  if (fx.id === 'fire') drawFireProjectile(ctx, fx, time);
  if (fx.id === 'ice') drawIceProjectile(ctx, fx);
  if (fx.id === 'metal') drawMetalProjectile(ctx, fx);
  if (fx.id === 'water') drawWaterProjectile(ctx, fx, time);
  if (fx.id === 'wood') drawWoodProjectile(ctx, fx);
  if (fx.id === 'earth') drawEarthProjectile(ctx, fx);
  ctx.restore();
  return true;
}

function drawRadialLines(ctx, x, y, radius, count, startRadius) {
  for (let index = 0; index < count; index += 1) {
    const angle = index / count * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(
      x + Math.cos(angle) * radius * startRadius,
      y + Math.sin(angle) * radius * startRadius
    );
    ctx.lineTo(
      x + Math.cos(angle) * radius,
      y + Math.sin(angle) * radius
    );
    ctx.stroke();
  }
}

function drawElementExplosion(ctx, item, sprite) {
  const fx = getElementEffect(item.element);
  if (!fx) return false;
  const duration = item.maxLife || fx.explosionDuration;
  const progress = Math.max(0, Math.min(1, 1 - item.life / duration));
  const elapsed = progress * duration;
  const timeline = fx.impactTimeline;
  const flash = Math.max(0, 1 - elapsed / timeline.flashEnd);
  const expansion = Math.max(0, Math.min(
    1,
    (elapsed - timeline.flashEnd) / (timeline.expansionEnd - timeline.flashEnd)
  ));
  const easedExpansion = 1 - Math.pow(1 - expansion, 3);
  const fade = Math.max(0, 1 - progress * progress);
  const radius = item.radius * (0.2 + easedExpansion * 0.8);
  const isGround = item.surface === 'ground';
  if (sprite) {
    const width = Math.max(64, item.radius * 2.35);
    const height = width * 0.75;
    const scale = 0.3 + easedExpansion * 0.7;
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.scale(scale, scale);
    ctx.globalAlpha = fade * (0.55 + flash * 0.45);
    ctx.drawImage(sprite, -width / 2, -height * 0.72, width, height);
    ctx.restore();
    return true;
  }
  ctx.save();
  ctx.globalAlpha = fade;

  if (fx.id === 'fire') {
    const gradient = ctx.createRadialGradient(item.x, item.y, 1, item.x, item.y, radius);
    gradient.addColorStop(0, fx.highlight);
    gradient.addColorStop(0.24, fx.secondary);
    gradient.addColorStop(0.64, fx.primary);
    gradient.addColorStop(1, withAlpha(fx.shadow, 0));
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = fx.secondary;
    ctx.lineWidth = Math.max(2, 7 * (1 - expansion * 0.55));
    ctx.beginPath();
    ctx.arc(item.x, item.y, radius * 0.82, 0, Math.PI * 2);
    ctx.stroke();
    drawRadialLines(ctx, item.x, item.y, radius, 10, 0.38);
  } else if (fx.id === 'ice') {
    ctx.strokeStyle = fx.highlight;
    ctx.lineWidth = Math.max(2, radius * 0.055);
    drawRadialLines(ctx, item.x, item.y, radius, 6, 0.12);
    ctx.strokeStyle = fx.secondary;
    ctx.lineWidth = Math.max(2, radius * 0.035);
    for (let index = 0; index < 6; index += 1) {
      const angle = index / 6 * Math.PI * 2;
      const branchX = item.x + Math.cos(angle) * radius * 0.58;
      const branchY = item.y + Math.sin(angle) * radius * 0.58;
      ctx.beginPath();
      ctx.moveTo(branchX, branchY);
      ctx.lineTo(branchX + Math.cos(angle + 0.72) * radius * 0.2, branchY + Math.sin(angle + 0.72) * radius * 0.2);
      ctx.moveTo(branchX, branchY);
      ctx.lineTo(branchX + Math.cos(angle - 0.72) * radius * 0.2, branchY + Math.sin(angle - 0.72) * radius * 0.2);
      ctx.stroke();
    }
  } else if (fx.id === 'metal') {
    ctx.strokeStyle = fx.highlight;
    ctx.lineWidth = Math.max(3, radius * 0.1);
    drawRadialLines(ctx, item.x, item.y, radius * 1.06, 4, 0.08);
    ctx.strokeStyle = fx.secondary;
    ctx.lineWidth = Math.max(2, radius * 0.045);
    ctx.beginPath();
    if (isGround) ctx.ellipse(item.x, item.y, radius, radius * 0.3, 0, 0, Math.PI * 2);
    else ctx.arc(item.x, item.y, radius * 0.78, 0, Math.PI * 2);
    ctx.stroke();
  } else if (fx.id === 'water') {
    ctx.strokeStyle = fx.secondary;
    ctx.lineWidth = Math.max(2, radius * 0.12);
    ctx.beginPath();
    if (isGround) ctx.ellipse(item.x, item.y, radius, radius * 0.48, 0, 0, Math.PI * 2);
    else ctx.arc(item.x, item.y, radius * 0.74, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = fx.highlight;
    ctx.lineWidth = 3;
    drawRadialLines(ctx, item.x, item.y, radius * 0.9, 7, 0.35);
    for (let index = 0; index < 5; index += 1) {
      const angle = -Math.PI * 0.88 + index / 4 * Math.PI * 0.76;
      ctx.beginPath();
      ctx.arc(
        item.x + Math.cos(angle) * radius * 0.72,
        item.y + Math.sin(angle) * radius * 0.72,
        Math.max(2, radius * 0.07),
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }
  } else if (fx.id === 'wood') {
    ctx.strokeStyle = fx.primary;
    ctx.lineWidth = Math.max(3, radius * 0.08);
    for (let index = 0; index < 5; index += 1) {
      const angle = -Math.PI / 2 + index / 5 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(item.x, item.y);
      const midX = item.x + Math.cos(angle + 0.28) * radius * 0.55;
      const midY = item.y + Math.sin(angle + 0.28) * radius * 0.55;
      ctx.quadraticCurveTo(midX, midY, item.x + Math.cos(angle) * radius, item.y + Math.sin(angle) * radius);
      ctx.stroke();
    }
    ctx.strokeStyle = fx.highlight;
    ctx.lineWidth = 2;
    drawRadialLines(ctx, item.x, item.y, radius * 0.75, 7, 0.5);
  } else if (fx.id === 'earth') {
    ctx.strokeStyle = fx.shadow;
    ctx.lineWidth = Math.max(3, radius * 0.07);
    for (let index = 0; index < 7; index += 1) {
      const angle = index / 7 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(item.x, item.y);
      const verticalScale = isGround ? 0.42 : 1;
      ctx.lineTo(item.x + Math.cos(angle) * radius * 0.5, item.y + Math.sin(angle) * radius * 0.25 * verticalScale);
      ctx.lineTo(item.x + Math.cos(angle + 0.12) * radius, item.y + Math.sin(angle + 0.12) * radius * verticalScale);
      ctx.stroke();
    }
    ctx.strokeStyle = fx.secondary;
    ctx.lineWidth = 5;
    ctx.beginPath();
    if (isGround) ctx.ellipse(item.x, item.y, radius, radius * 0.34, 0, 0, Math.PI * 2);
    else ctx.arc(item.x, item.y, radius * 0.72, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = fx.highlight;
  ctx.globalAlpha = Math.min(1, flash + fade * 0.5);
  ctx.beginPath();
  ctx.arc(item.x, item.y, Math.max(2, radius * (0.22 - progress * 0.12)), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  return true;
}

function drawGroundMark(ctx, item, fx, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha * 0.58;
  ctx.translate(item.x, item.y);
  ctx.fillStyle = fx.id === 'fire'
    ? '#3c1813'
    : fx.id === 'ice'
      ? withAlpha(fx.secondary, 0.46)
      : fx.id === 'water'
        ? withAlpha(fx.primary, 0.34)
        : fx.id === 'wood'
          ? withAlpha(fx.shadow, 0.5)
          : fx.id === 'earth'
            ? withAlpha(fx.shadow, 0.62)
            : '#4b3b25';
  ctx.beginPath();
  ctx.ellipse(0, 0, item.size, item.size * 0.28, item.rotation || 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = fx.secondary;
  ctx.lineWidth = 1.5;
  if (fx.id === 'ice' || fx.id === 'earth' || fx.id === 'metal') {
    for (let index = 0; index < 6; index += 1) {
      const angle = index / 6 * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * item.size, Math.sin(angle) * item.size * 0.35);
      ctx.stroke();
    }
  } else if (fx.id === 'wood') {
    ctx.beginPath();
    ctx.arc(0, 0, item.size * 0.68, 0, Math.PI * 1.7);
    ctx.stroke();
  } else if (fx.id === 'water') {
    ctx.beginPath();
    ctx.ellipse(0, 0, item.size * 0.7, item.size * 0.18, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawElementParticle(ctx, item) {
  const fx = getElementEffect(item.element);
  if (!fx) return false;
  const alpha = Math.max(0, Math.min(1, item.life / (item.maxLife || item.life || 1)));
  if (item.type === 'shockwave') {
    ctx.save();
    ctx.globalAlpha = alpha * 0.78;
    ctx.strokeStyle = fx.secondary;
    ctx.lineWidth = Math.max(2, 5 * alpha);
    ctx.beginPath();
    if (item.ground) ctx.ellipse(item.x, item.y, item.size, Math.max(3, item.size * 0.28), 0, 0, Math.PI * 2);
    else ctx.arc(item.x, item.y, item.size, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    return true;
  }
  if (item.type === 'scorch') {
    drawGroundMark(ctx, item, fx, alpha);
    return true;
  }

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(item.x, item.y);
  ctx.rotate(item.rotation || 0);
  ctx.fillStyle = item.color || fx.primary;
  ctx.strokeStyle = fx.highlight;
  ctx.lineWidth = 1;
  const size = Math.max(1, item.size || 3);
  const shape = item.shape || fx.particleShape;
  if (shape === 'spark') {
    ctx.beginPath();
    ctx.moveTo(-size * 1.4, 0);
    ctx.lineTo(size * 1.4, 0);
    ctx.strokeStyle = item.color || fx.secondary;
    ctx.lineWidth = Math.max(1.2, size * 0.58);
    ctx.stroke();
  } else if (shape === 'iceShard') {
    polygon(ctx, [[0, -size], [size * 0.55, size * 0.65], [0, size], [-size * 0.45, size * 0.3]]);
    ctx.fill();
    ctx.stroke();
  } else if (shape === 'metalShard') {
    polygon(ctx, [[-size, -size * 0.45], [size, 0], [-size * 0.2, size * 0.7]]);
    ctx.fill();
    ctx.stroke();
  } else if (shape === 'waterDrop') {
    ctx.beginPath();
    ctx.ellipse(0, 0, size * 0.72, size, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (shape === 'leaf') {
    ctx.beginPath();
    ctx.ellipse(0, 0, size, size * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-size, 0);
    ctx.lineTo(size, 0);
    ctx.stroke();
  } else if (shape === 'rockChunk') {
    polygon(ctx, [[-size, -size * 0.45], [-size * 0.25, -size], [size, -size * 0.3], [size * 0.62, size], [-size * 0.72, size * 0.6]]);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
  return true;
}

function drawElementGroundMark(ctx, item) {
  const fx = getElementEffect(item && item.element);
  if (!fx || !ctx) return false;
  const x = item.x || 0;
  const y = item.y || 0;
  const radius = Math.max(10, item.radius || 30);
  const depth = Math.max(5, item.depth || radius * 0.22);
  const alpha = Math.max(0, Math.min(1, item.alpha == null ? 1 : item.alpha));
  const seed = Math.abs(item.seed || 0);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (fx.groundMarkStyle === 'emberCrack') {
    ctx.globalAlpha = alpha * 0.92;
    ctx.strokeStyle = fx.secondary;
    ctx.lineWidth = Math.max(2, radius * 0.075);
    for (let index = 0; index < 7; index += 1) {
      const angle = index / 7 * Math.PI * 2 + 0.12;
      const startX = x + Math.cos(angle) * radius * 0.2;
      const startY = y + Math.sin(angle) * depth * 0.32;
      const midX = x + Math.cos(angle + 0.12) * radius * 0.56;
      const midY = y + Math.sin(angle + 0.12) * depth * 0.72;
      const endX = x + Math.cos(angle) * radius * (0.82 + (index % 2) * 0.1);
      const endY = y + Math.sin(angle) * depth;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(midX, midY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }
    ctx.fillStyle = fx.highlight;
    for (let index = 0; index < 4; index += 1) {
      const offset = ((seed + index * 17) % 9 - 4) / 5;
      ctx.beginPath();
      ctx.arc(x + offset * radius * 0.7, y - depth * (0.2 + (index % 2) * 0.45), 1.6 + index % 2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (fx.groundMarkStyle === 'frostShard') {
    ctx.globalAlpha = alpha * 0.82;
    ctx.strokeStyle = fx.highlight;
    ctx.fillStyle = withAlpha(fx.secondary, 0.56);
    ctx.lineWidth = 1.6;
    for (let index = 0; index < 7; index += 1) {
      const angle = index / 7 * Math.PI * 2;
      const px = x + Math.cos(angle) * radius * 0.7;
      const py = y + Math.sin(angle) * depth * 0.72;
      const shard = radius * (0.16 + (index % 3) * 0.035);
      polygon(ctx, [
        [px, py - shard * 0.7],
        [px + shard * 0.34, py + shard * 0.18],
        [px, py + shard * 0.44],
        [px - shard * 0.3, py + shard * 0.1]
      ]);
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.ellipse(x, y, radius * 0.82, depth * 0.86, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else if (fx.groundMarkStyle === 'hexPierce') {
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = fx.highlight;
    ctx.lineWidth = Math.max(2, radius * 0.065);
    const points = Array.from({ length: 6 }, (_, index) => {
      const angle = index / 6 * Math.PI * 2;
      return [x + Math.cos(angle) * radius * 0.76, y + Math.sin(angle) * depth * 0.82];
    });
    polygon(ctx, points);
    ctx.stroke();
    ctx.strokeStyle = fx.primary;
    for (let index = 0; index < 4; index += 1) {
      const angle = Math.PI * (0.25 + index * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * radius * 0.18, y + Math.sin(angle) * depth * 0.18);
      ctx.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * depth);
      ctx.stroke();
    }
    ctx.fillStyle = fx.highlight;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(2.5, radius * 0.1), 0, Math.PI * 2);
    ctx.fill();
  } else if (fx.groundMarkStyle === 'tideRipple') {
    ctx.globalAlpha = alpha * 0.82;
    ctx.strokeStyle = fx.highlight;
    ctx.lineWidth = Math.max(2, radius * 0.06);
    [0.46, 0.72, 0.94].forEach((scale, index) => {
      ctx.globalAlpha = alpha * (0.9 - index * 0.18);
      ctx.beginPath();
      ctx.ellipse(x, y - index, radius * scale, depth * scale, 0, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.fillStyle = fx.secondary;
    for (let index = 0; index < 3; index += 1) {
      const side = index - 1;
      ctx.beginPath();
      ctx.ellipse(x + side * radius * 0.52, y - depth * (0.7 + index * 0.18), 2.6, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (fx.groundMarkStyle === 'vineRoot') {
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = fx.secondary;
    ctx.lineWidth = Math.max(2, radius * 0.07);
    for (let index = 0; index < 5; index += 1) {
      const side = index % 2 === 0 ? -1 : 1;
      const endX = x + side * radius * (0.38 + index * 0.11);
      const endY = y - depth * (0.2 + (index % 3) * 0.34);
      ctx.beginPath();
      ctx.moveTo(x + side * radius * 0.12, y);
      ctx.quadraticCurveTo(x + side * radius * 0.38, y - depth * 0.9, endX, endY);
      ctx.stroke();
      ctx.fillStyle = fx.highlight;
      ctx.beginPath();
      ctx.ellipse(endX, endY - 2, radius * 0.11, depth * 0.34, side * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (fx.groundMarkStyle === 'rockFracture') {
    ctx.globalAlpha = alpha * 0.88;
    ctx.strokeStyle = fx.secondary;
    ctx.fillStyle = withAlpha(fx.primary, 0.54);
    ctx.lineWidth = Math.max(2.2, radius * 0.075);
    const points = Array.from({ length: 12 }, (_, index) => {
      const angle = index / 12 * Math.PI * 2;
      const variance = 0.68 + ((seed + index * 5) % 5) * 0.07;
      return [x + Math.cos(angle) * radius * variance, y + Math.sin(angle) * depth * variance];
    });
    polygon(ctx, points);
    ctx.fill();
    ctx.stroke();
    for (let index = 0; index < 5; index += 1) {
      const angle = index / 5 * Math.PI * 2 + 0.18;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(angle) * radius * 0.26, y + Math.sin(angle) * depth * 0.26);
      ctx.lineTo(x + Math.cos(angle + 0.1) * radius * 0.94, y + Math.sin(angle + 0.1) * depth * 0.94);
      ctx.stroke();
    }
  }

  ctx.restore();
  return true;
}

module.exports = {
  drawElementTrail,
  drawElementProjectile,
  drawElementExplosion,
  drawElementParticle,
  drawElementGroundMark
};

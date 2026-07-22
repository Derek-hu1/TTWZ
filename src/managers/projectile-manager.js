class ProjectileManager {
  radius(weaponId) {
    if (weaponId === 'rocket') return 10;
    if (weaponId === 'grenade') return 8;
    return 6;
  }

  create({ id, weaponId, owner, element, shooter, angle, speed, gravity, delay, bounces }) {
    const vx = Math.cos(angle) * speed * shooter.facing;
    const vy = -Math.sin(angle) * speed;
    return {
      id,
      weaponId,
      owner,
      element: element || null,
      x: shooter.x,
      y: shooter.y,
      vx,
      vy,
      gravity,
      delay,
      bounces: bounces || 0,
      bounceCount: 0,
      age: 0,
      alive: true,
      trail: [{ x: shooter.x, y: shooter.y, speed: Math.hypot(vx, vy) }],
      guideTrail: [{ x: shooter.x, y: shooter.y }]
    };
  }

  step(projectile, dt, wind, windFactor) {
    const previous = { x: projectile.x, y: projectile.y };
    projectile.vx += wind * 7.8 * (windFactor == null ? 1 : windFactor) * dt;
    projectile.vy += projectile.gravity * dt;
    projectile.x += projectile.vx * dt;
    projectile.y += projectile.vy * dt;
    return previous;
  }
}

module.exports = { ProjectileManager };

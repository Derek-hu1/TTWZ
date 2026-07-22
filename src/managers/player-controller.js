const {
  SHOT_ANGLE_MIN,
  SHOT_ANGLE_MAX,
  AIM_DEAD_ZONE,
  AIM_RELEASE_MIN,
  AIM_MAX_DISTANCE
} = require('../constants');
const { clamp } = require('../utils');

class PlayerController {
  constructor(battle) {
    this.battle = battle;
  }

  startDrag(point) {
    const battle = this.battle;
    if (
      battle.phase !== 'aim' ||
      battle.turn !== 0 ||
      point.y < 105 ||
      point.y > 575
    ) return false;

    const worldPoint = battle.screenToWorldPoint ? battle.screenToWorldPoint(point) : point;
    battle.aimStartPoint = worldPoint;
    battle.dragPoint = worldPoint;
    battle.dragDistance = 0;
    battle.dragging = false;
    battle.aimStartedAt = Date.now();
    if (battle.resetChargeFeedback) battle.resetChargeFeedback();
    battle.turnTimerStarted = true;
    battle.onEvent('aim_start', {
      weaponId: battle.weapon.id,
      round: battle.round
    });
    return true;
  }

  updateDrag(point) {
    const battle = this.battle;
    if (!battle.aimStartPoint) return false;

    const worldPoint = battle.screenToWorldPoint ? battle.screenToWorldPoint(point) : point;
    const dx = worldPoint.x - battle.aimStartPoint.x;
    const dy = worldPoint.y - battle.aimStartPoint.y;
    const distance = Math.hypot(dx, dy);
    battle.dragPoint = worldPoint;
    battle.dragDistance = distance;

    if (distance < AIM_DEAD_ZONE) return false;
    if (!battle.dragging) {
      battle.dragging = true;
    }

    const player = battle.players[0];
    const forwardPull = -dx * player.facing;
    const upwardPull = Math.max(0, dy);
    const localDistance = clamp(
      Math.hypot(Math.max(0, forwardPull), upwardPull),
      0,
      AIM_MAX_DISTANCE
    );
    const ratio = clamp(localDistance / AIM_MAX_DISTANCE, 0, 1);
    battle.angle = clamp(
      Math.atan2(upwardPull, Math.max(1, forwardPull)) * 180 / Math.PI,
      SHOT_ANGLE_MIN,
      SHOT_ANGLE_MAX
    );
    battle.power = clamp(
      20 + 80 * Math.pow(ratio, 0.85),
      20,
      100
    );
    battle.aimValid = forwardPull >= 0 && distance >= AIM_RELEASE_MIN;
    player.aimAngle = battle.angle;
    if (battle.updateChargeFeedback) battle.updateChargeFeedback();
    return true;
  }

  endDrag(point) {
    const battle = this.battle;
    if (!battle.aimStartPoint) return false;
    this.updateDrag(point);

    const distance = battle.dragDistance || 0;
    const shouldFire = Boolean(
      battle.dragging &&
      battle.aimValid &&
      distance >= AIM_RELEASE_MIN
    );
    const aimDuration = Math.max(0, Date.now() - (battle.aimStartedAt || Date.now()));

    battle.aimStartPoint = null;
    battle.dragging = false;
    battle.dragPoint = null;
    battle.dragDistance = 0;
    battle.aimValid = false;
    if (battle.resetChargeFeedback) battle.resetChargeFeedback();

    if (!shouldFire) {
      battle.onEvent('aim_cancel', {
        weaponId: battle.weapon.id,
        distance: Math.round(distance),
        durationMs: aimDuration
      });
      return false;
    }

    battle.applyGuaranteedTrainingAim();

    battle.onEvent('aim_release', {
      weaponId: battle.weapon.id,
      angle: Math.round(battle.angle * 10) / 10,
      power: Math.round(battle.power * 10) / 10,
      durationMs: aimDuration,
      isFirstShot: battle.players[0].stats.shots === 0 ? 1 : 0,
      firstShotMs: battle.players[0].stats.shots === 0
        ? Math.max(0, Date.now() - (battle.startedAt || Date.now()))
        : 0
    });
    battle.fire();
    return true;
  }
}

module.exports = { PlayerController };

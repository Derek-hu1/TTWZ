/**
 * 通用对象池 —— 减少垃圾回收、提升性能
 *
 * 适用于高频创建/销毁的对象：
 *   粒子 (impactParticles, obstacleParticles)
 *   爆炸效果 (explosions)
 *   浮动文字 (floatingTexts)
 *   弹坑 (craters)
 */

class ObjectPool {
  constructor(factory, reset, initialSize) {
    this._factory = factory;
    this._reset = reset;
    this._pool = [];
    this._activeCount = 0;
    if (initialSize > 0) {
      for (let i = 0; i < initialSize; i += 1) {
        this._pool.push(this._factory());
      }
    }
  }

  /** 从池中获取一个对象。池为空时自动创建。 */
  acquire() {
    const obj = this._pool.length > 0
      ? this._pool.pop()
      : this._factory();
    this._activeCount += 1;
    return obj;
  }

  /** 归还对象到池中。resetFn 会重置对象状态。 */
  release(obj) {
    if (!obj) return;
    this._reset(obj);
    this._pool.push(obj);
    this._activeCount -= 1;
  }

  /** 批量归还 */
  releaseAll(objs) {
    for (let i = 0; i < objs.length; i += 1) {
      this.release(objs[i]);
    }
  }

  /** 当前活跃对象数 */
  get activeCount() {
    return this._activeCount;
  }

  /** 当前池中可用对象数 */
  get availableCount() {
    return this._pool.length;
  }
}

// ── 预置工厂函数 ────────────────────────────────────────────

/** 通用粒子工厂 */
function createParticle() {
  return { x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 0.6, size: 5, color: '#ffffff', type: 'debris', rotation: 0, ground: false, radius: 0 };
}

function resetParticle(p) {
  p.x = 0; p.y = 0; p.vx = 0; p.vy = 0;
  p.life = 0; p.maxLife = 0.6; p.size = 5; p.color = '#ffffff';
  p.type = 'debris'; p.rotation = 0; p.ground = false; p.radius = 0;
}

/** 爆炸效果工厂 */
function createExplosion() {
  return { x: 0, y: 0, life: 0, radius: 0, color: '#ffffff', style: 'burst', assetKey: null };
}

function resetExplosion(e) {
  e.x = 0; e.y = 0; e.life = 0; e.radius = 0;
  e.color = '#ffffff'; e.style = 'burst'; e.assetKey = null;
}

/** 浮动文字工厂 */
function createFloatingText() {
  return { x: 0, y: 0, text: '', life: 0, maxLife: 1.2, color: '#ffffff', size: 18, vy: 0 };
}

function resetFloatingText(ft) {
  ft.x = 0; ft.y = 0; ft.text = ''; ft.life = 0;
  ft.maxLife = 1.2; ft.color = '#ffffff'; ft.size = 18; ft.vy = 0;
}

module.exports = {
  ObjectPool,
  createParticle,
  resetParticle,
  createExplosion,
  resetExplosion,
  createFloatingText,
  resetFloatingText
};

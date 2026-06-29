import { aabbIntersect } from './util.js';

const BEST_KEY = 'templeRun.best';

export function createGame({ scene3d, player, world, hud }) {
  let state = 'menu';
  let score = 0, coins = 0, distance = 0, speed = 16, last = 0;

  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { best = 0; }
  hud.setBest(best);

  function start() {
    state = 'playing';
    score = 0; coins = 0; distance = 0; speed = 16;
    player.reset(); world.reset();
    hud.setScore(0); hud.setCoins(0); hud.setDistance(0);
    hud.showPlaying();
  }

  function over() {
    state = 'over';
    const final = Math.floor(score);
    if (final > best) { best = final; try { localStorage.setItem(BEST_KEY, String(best)); } catch {} }
    hud.setBest(best);
    hud.showGameOver(final, coins);
  }

  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    if (state === 'playing') {
      speed = Math.min(40, 16 + distance * 0.01);
      distance += speed * dt;
      // 按位移分子步推进 + 每子步检测碰撞,避免高速/卡顿帧下穿过障碍或漏吃金币
      const steps = Math.min(5, Math.max(1, Math.ceil((speed * dt) / 0.4)));
      const subDt = dt / steps;
      for (let s = 0; s < steps && state === 'playing'; s++) {
        world.update(subDt, speed);
        player.update(subDt);
        const pbox = player.getBox();
        for (const c of world.getColliders()) {
          if (!aabbIntersect(pbox, c.box)) continue;
          if (c.type === 'coin') { coins += 1; score += 10; world.collect(c); hud.setCoins(coins); }
          else { over(); break; }
        }
      }
      score += speed * dt * 0.1;
      hud.setScore(Math.floor(score));
      hud.setDistance(Math.floor(distance));
    }
    scene3d.renderer.render(scene3d.scene, scene3d.camera);
  }

  function input() {
    return {
      left: () => { if (state === 'playing') player.moveLeft(); },
      right: () => { if (state === 'playing') player.moveRight(); },
      jump: () => { if (state === 'playing') player.jump(); },
      slide: () => { if (state === 'playing') player.slide(); },
    };
  }

  return {
    start, input,
    get state() { return state; },
    startLoop() { last = performance.now(); requestAnimationFrame(loop); },
  };
}

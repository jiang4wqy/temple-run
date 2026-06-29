import { aabbIntersect, worldHalfExtents, yawForDir } from './util.js';

const BEST_KEY = 'templeRun.best';

export function createGame({ scene3d, player, track, camera, hud, effects, audio }) {
  let state = 'menu';
  let score = 0, coins = 0, distance = 0, speed = 16, last = 0;
  let viewMode = 'third';

  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { best = 0; }
  hud.setBest(best);

  function start() {
    state = 'playing';
    score = 0; coins = 0; distance = 0; speed = 16; viewMode = 'third';
    player.reset(); track.reset(); player.setVisible(true);
    hud.setScore(0); hud.setCoins(0); hud.setDistance(0);
    hud.showPlaying();
    audio.unlock(); audio.startBgm();
  }

  function over() {
    state = 'over';
    const final = Math.floor(score);
    if (final > best) { best = final; try { localStorage.setItem(BEST_KEY, String(best)); } catch {} }
    hud.setBest(best);
    hud.showGameOver(final, coins);
    camera.shake(0.8);
    audio.sfx('crash');
  }

  function placePlayer() {
    const wc = track.worldCenter(player.getLateralOffset());
    const lb = player.getLocalBox();
    const g = player.getGroup();
    g.position.x = wc.x; g.position.z = wc.z; g.rotation.y = yawForDir(wc.dir);
    const he = worldHalfExtents(wc.dir, lb.alongHalf, lb.latHalf);
    const box = { minX: wc.x - he.hx, maxX: wc.x + he.hx, minY: lb.yMin, maxY: lb.yMax, minZ: wc.z - he.hz, maxZ: wc.z + he.hz };
    return { wc, box };
  }

  function loop(t) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, (t - last) / 1000 || 0); last = t;
    if (state === 'playing') {
      speed = Math.min(40, 16 + distance * 0.01);
      distance += speed * dt;
      const steps = Math.min(5, Math.max(1, Math.ceil((speed * dt) / 0.4)));
      const subDt = dt / steps;
      for (let s = 0; s < steps && state === 'playing'; s++) {
        track.advance(speed * subDt);
        player.update(subDt);
        const { box } = placePlayer();
        for (const c of track.getColliders()) {
          if (!aabbIntersect(box, c.box)) continue;
          if (c.type === 'coin') {
            coins += 1; score += 10; track.collect(c); hud.setCoins(coins); hud.popCoin();
            effects.coinPickup(c.box.minX, 1.2, c.box.minZ); audio.sfx('coin');
          } else { over(); break; }
        }
      }
      score += speed * dt * 0.1;
      hud.setScore(Math.floor(score));
      hud.setDistance(Math.floor(distance));
      hud.showTurnPrompt(track.getTurnPrompt());
    } else {
      placePlayer();
    }
    const wc = track.worldCenter(player.getLateralOffset());
    camera.update(dt, wc, wc.dir, viewMode);
    effects.update(dt);
    hud.tick(dt);
    scene3d.render();
  }

  function toggleView() {
    viewMode = viewMode === 'third' ? 'first' : 'third';
    player.setVisible(viewMode === 'third');
  }

  function input() {
    return {
      left: () => {
        if (state !== 'playing') return;
        const st = track.getTurnState();
        if (st.inZone && st.dir === 'left') { if (track.turn('left')) { player.centerLane(); audio.sfx('turn'); } }
        else player.moveLeft();
      },
      right: () => {
        if (state !== 'playing') return;
        const st = track.getTurnState();
        if (st.inZone && st.dir === 'right') { if (track.turn('right')) { player.centerLane(); audio.sfx('turn'); } }
        else player.moveRight();
      },
      jump: () => { if (state === 'playing') { player.jump(); audio.sfx('jump'); } },
      slide: () => { if (state === 'playing') { player.slide(); audio.sfx('slide'); } },
      toggleView,
      toggleMute: () => { audio.unlock(); const m = audio.toggleMute(); hud.setMuteIcon(m); },
    };
  }

  return {
    start, input,
    get state() { return state; },
    startLoop() { last = performance.now(); requestAnimationFrame(loop); },
  };
}

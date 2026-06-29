import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { createWorld } from './world.js';

const canvas = document.getElementById('game');
const { renderer, scene, camera } = createScene(canvas);
const player = createPlayer(scene);
const world = createWorld(scene);

window.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowLeft') player.moveLeft();
  if (e.code === 'ArrowRight') player.moveRight();
  if (e.code === 'ArrowUp' || e.code === 'Space') player.jump();
  if (e.code === 'ArrowDown') player.slide();
});

let last = performance.now();
function loop(t) {
  requestAnimationFrame(loop);
  const dt = Math.min(0.05, (t - last) / 1000); last = t;
  world.update(dt, 18);
  player.update(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);

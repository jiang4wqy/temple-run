import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import * as THREE from 'three';

const canvas = document.getElementById('game');
const { renderer, scene, camera } = createScene(canvas);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(8, 200),
  new THREE.MeshStandardMaterial({ color: 0xc9a06a }),
);
ground.rotation.x = -Math.PI / 2; ground.position.z = -80; scene.add(ground);

const player = createPlayer(scene);

// 临时:按键直接驱动,验证动作。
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
  player.update(dt);
  renderer.render(scene, camera);
}
requestAnimationFrame(loop);

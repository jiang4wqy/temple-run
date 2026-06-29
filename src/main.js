import { createScene } from './scene.js';
import * as THREE from 'three';

const canvas = document.getElementById('game');
const { renderer, scene, camera } = createScene(canvas);

// 临时占位地面,确认渲染通路正常(Task 4 会被真正的 world 取代)。
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(8, 200),
  new THREE.MeshStandardMaterial({ color: 0xc9a06a }),
);
ground.rotation.x = -Math.PI / 2;
ground.position.z = -80;
scene.add(ground);

function loop() {
  requestAnimationFrame(loop);
  renderer.render(scene, camera);
}
loop();

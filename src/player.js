import * as THREE from 'three';
import { laneToX } from './util.js';

// 默认脸:画布画一张简笔表情。
export function makeDefaultFaceTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#e7b48a'; g.fillRect(0, 0, 128, 128);
  g.fillStyle = '#222';
  g.beginPath(); g.arc(44, 54, 9, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.arc(84, 54, 9, 0, Math.PI * 2); g.fill();
  g.lineWidth = 5; g.strokeStyle = '#7a3b2b';
  g.beginPath(); g.arc(64, 78, 22, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlayer(scene) {
  const group = new THREE.Group();
  scene.add(group);
  const mat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85 });

  // 带枢轴的肢体（绕髋/肩摆动）。
  const makeLimb = (geo, m, px, py) => {
    const pivot = new THREE.Group();
    pivot.position.set(px, py, 0);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.y = -geo.parameters.height / 2;
    pivot.add(mesh);
    group.add(pivot);
    return pivot;
  };

  const legGeo = new THREE.BoxGeometry(0.32, 0.9, 0.34);
  const legL = makeLimb(legGeo, mat(0x33414f), -0.22, 0.95);
  const legR = makeLimb(legGeo, mat(0x33414f), 0.22, 0.95);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.05, 0.55), mat(0xcc4b37));
  torso.position.y = 1.5; group.add(torso);

  const armGeo = new THREE.BoxGeometry(0.24, 0.85, 0.26);
  const armL = makeLimb(armGeo, mat(0xcc4b37), -0.62, 1.95);
  const armR = makeLimb(armGeo, mat(0xcc4b37), 0.62, 1.95);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), mat(0xe7b48a));
  head.position.y = 2.5; group.add(head);

  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.5, 4), mat(0x6b4f2a));
  hat.position.set(0, 3.05, 0); hat.rotation.y = Math.PI / 4; group.add(hat);

  // 脸贴图：放在头部 +Z 面（朝相机），默认 transparent 关掉以免被当透明排序。
  const faceMat = new THREE.MeshBasicMaterial({ map: makeDefaultFaceTexture() });
  const face = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), faceMat);
  face.position.set(0, 2.5, 0.45); group.add(face);

  let targetLane = 0, currentX = 0, jumpY = 0, vy = 0;
  let airborne = false, sliding = false, slideTimer = 0, phase = 0;

  function moveLeft() { targetLane = Math.max(-1, targetLane - 1); }
  function moveRight() { targetLane = Math.min(1, targetLane + 1); }
  function jump() { if (!airborne && !sliding) { vy = 11; airborne = true; } }
  function slide() { if (!airborne && !sliding) { sliding = true; slideTimer = 0.6; } }
  function reset() {
    targetLane = 0; currentX = 0; jumpY = 0; vy = 0;
    airborne = false; sliding = false; slideTimer = 0; phase = 0;
    group.position.set(0, 0, 0); group.scale.y = 1;
  }

  function update(dt) {
    currentX += (laneToX(targetLane) - currentX) * Math.min(1, dt * 12);
    group.position.x = currentX;

    if (airborne) {
      jumpY += vy * dt; vy -= 32 * dt;
      if (jumpY <= 0) { jumpY = 0; vy = 0; airborne = false; }
    }
    group.position.y = jumpY;

    if (sliding) { slideTimer -= dt; if (slideTimer <= 0) sliding = false; }
    group.scale.y = sliding ? 0.5 : 1;

    phase += dt * 12;
    const sw = airborne ? 0.4 : Math.sin(phase) * 0.8;
    legL.rotation.x = sw; legR.rotation.x = -sw;
    armL.rotation.x = -sw; armR.rotation.x = sw;
  }

  function getBox() {
    const hx = 0.5, hz = 0.4;
    let minY, maxY;
    if (sliding) { minY = 0.1; maxY = 1.3; }
    else { minY = 0.1 + jumpY; maxY = 3.0 + jumpY; }
    return {
      minX: currentX - hx, maxX: currentX + hx,
      minY, maxY, minZ: -hz, maxZ: hz,
    };
  }

  function setFaceTexture(tex) {
    if (faceMat.map) faceMat.map.dispose(); // 释放旧贴图,避免反复换脸时显存泄漏
    faceMat.map = tex; faceMat.needsUpdate = true;
  }

  return { update, moveLeft, moveRight, jump, slide, reset, getBox, setFaceTexture, getGroup: () => group };
}

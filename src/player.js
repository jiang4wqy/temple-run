import * as THREE from 'three';
import { LANE_WIDTH } from './util.js';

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

  const makeLimb = (geo, m, px, py) => {
    const pivot = new THREE.Group();
    pivot.position.set(px, py, 0);
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.y = -geo.parameters.height / 2;
    pivot.add(mesh); group.add(pivot);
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

  // 脸贴图:前(+Z)后(-Z)两面共用同一材质,保证第三人称也能看到脸
  const faceMat = new THREE.MeshBasicMaterial({ map: makeDefaultFaceTexture() });
  const faceFront = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), faceMat);
  faceFront.position.set(0, 2.5, 0.45); group.add(faceFront);
  const faceBack = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), faceMat);
  faceBack.position.set(0, 2.5, -0.45); faceBack.rotation.y = Math.PI; group.add(faceBack);

  let targetLat = 0, lat = 0, jumpY = 0, vy = 0;
  let airborne = false, sliding = false, slideTimer = 0, phase = 0;

  function moveLeft() { targetLat = Math.max(-LANE_WIDTH, targetLat - LANE_WIDTH); }
  function moveRight() { targetLat = Math.min(LANE_WIDTH, targetLat + LANE_WIDTH); }
  function centerLane() { targetLat = 0; lat = 0; } // 转弯时立即归中:避免残留横向偏移把人物卡进旧封墙
  function jump() { if (!airborne && !sliding) { vy = 11; airborne = true; return true; } return false; }
  function slide() { if (!airborne && !sliding) { sliding = true; slideTimer = 0.6; return true; } return false; }
  function reset() {
    targetLat = 0; lat = 0; jumpY = 0; vy = 0;
    airborne = false; sliding = false; slideTimer = 0; phase = 0;
    group.position.set(0, 0, 0); group.scale.y = 1; group.visible = true;
  }

  function update(dt) {
    lat += (targetLat - lat) * Math.min(1, dt * 12);
    if (airborne) { jumpY += vy * dt; vy -= 32 * dt; if (jumpY <= 0) { jumpY = 0; vy = 0; airborne = false; } }
    group.position.y = jumpY;
    if (sliding) { slideTimer -= dt; if (slideTimer <= 0) sliding = false; }
    group.scale.y = sliding ? 0.5 : 1;
    phase += dt * 12;
    const sw = Math.sin(phase) * 0.8; // 空中也继续摆动(修 v1 冻结)
    legL.rotation.x = sw; legR.rotation.x = -sw; armL.rotation.x = -sw; armR.rotation.x = sw;
  }

  function getLateralOffset() { return lat; }
  function getLocalBox() {
    let yMin, yMax;
    if (sliding) { yMin = 0.1; yMax = 1.3; } else { yMin = 0.1 + jumpY; yMax = 3.0 + jumpY; }
    return { alongHalf: 0.4, latHalf: 0.5, yMin, yMax };
  }
  function setFaceTexture(tex) {
    if (faceMat.map) faceMat.map.dispose();
    faceMat.map = tex; faceMat.needsUpdate = true;
  }
  function setVisible(b) { group.visible = b; }

  return {
    update, moveLeft, moveRight, centerLane, jump, slide, reset,
    getLateralOffset, getLocalBox, setFaceTexture, setVisible, getGroup: () => group,
  };
}

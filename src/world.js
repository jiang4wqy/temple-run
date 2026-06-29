import * as THREE from 'three';
import { laneToX, CHUNK_LENGTH, generateChunk } from './util.js';

const RECYCLE_Z = 14;     // 滚到相机身后即回收
const SPAWN_DISTANCE = 200; // 始终向 -Z 方向铺满到这个距离

function makeGround() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c9a06a'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(80,50,20,.5)'; g.lineWidth = 4;
  for (const lx of [85, 171]) { g.beginPath(); g.moveTo(lx, 0); g.lineTo(lx, 256); g.stroke(); }
  g.fillStyle = 'rgba(150,110,60,.35)';
  for (let i = 0; i < 8; i++) g.fillRect(0, i * 32, 256, 16);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 40); tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 250),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }),
  );
  mesh.rotation.x = -Math.PI / 2; mesh.position.set(0, 0, -100);
  return {
    mesh,
    scroll(dz) { tex.offset.y -= dz * 0.04; }, // 若视觉方向反了就把符号反过来
    reset() { tex.offset.y = 0; },
  };
}

function makeSideWalls() {
  const grp = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 1 });
  for (const sx of [-5, 5]) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(1.5, 4, 250), wallMat);
    w.position.set(sx, 2, -100); grp.add(w);
  }
  return grp;
}

export function createWorld(scene) {
  const group = new THREE.Group(); scene.add(group);
  const ground = makeGround(); scene.add(ground.mesh);
  scene.add(makeSideWalls());

  const jumpGeo = new THREE.BoxGeometry(1.6, 1.0, 0.8);
  const jumpMat = new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.9 });
  const barGeo = new THREE.BoxGeometry(1.9, 0.5, 0.8);
  const postGeo = new THREE.BoxGeometry(0.2, 1.7, 0.2);
  const barMat = new THREE.MeshStandardMaterial({ color: 0x556677, roughness: 0.7 });
  const coinGeo = new THREE.CylinderGeometry(0.35, 0.35, 0.1, 18);
  const coinMat = new THREE.MeshStandardMaterial({
    color: 0xffcc33, metalness: 0.6, roughness: 0.3, emissive: 0x553300,
  });

  let items = [];
  let chunkIndex = 0;
  let frontierZ = -20;

  function makeMesh(type) {
    if (type === 'jump') {
      return { mesh: new THREE.Mesh(jumpGeo, jumpMat), y: 0.5, boxCenterY: 0.5, half: { x: 0.8, y: 0.5, z: 0.4 } };
    }
    if (type === 'slide') {
      const grp = new THREE.Group();
      const bar = new THREE.Mesh(barGeo, barMat); bar.position.y = 2.2; grp.add(bar);
      const p1 = new THREE.Mesh(postGeo, barMat); p1.position.set(-0.85, 1.05, 0); grp.add(p1);
      const p2 = new THREE.Mesh(postGeo, barMat); p2.position.set(0.85, 1.05, 0); grp.add(p2);
      return { mesh: grp, y: 0, boxCenterY: 2.2, half: { x: 0.95, y: 0.4, z: 0.4 } };
    }
    const coin = new THREE.Mesh(coinGeo, coinMat); coin.rotation.x = Math.PI / 2;
    return { mesh: coin, y: 1.2, boxCenterY: 1.2, half: { x: 0.35, y: 0.35, z: 0.35 } };
  }

  function spawnChunk() {
    const chunk = generateChunk(chunkIndex++);
    for (const it of chunk.items) {
      const made = makeMesh(it.type);
      const x = laneToX(it.lane);
      const z = frontierZ - it.zOffset;
      made.mesh.position.set(x, made.y, z);
      group.add(made.mesh);
      items.push({ type: it.type, x, z, mesh: made.mesh, half: made.half, boxCenterY: made.boxCenterY });
    }
    frontierZ -= CHUNK_LENGTH;
  }

  function update(dt, speed) {
    const dz = speed * dt;
    frontierZ += dz;
    for (const it of items) {
      it.z += dz; it.mesh.position.z = it.z;
      if (it.type === 'coin') it.mesh.rotation.z += dt * 4;
    }
    for (let i = items.length - 1; i >= 0; i--) {
      if (items[i].z > RECYCLE_Z) { group.remove(items[i].mesh); items.splice(i, 1); }
    }
    let guard = 0;
    while (frontierZ > -SPAWN_DISTANCE && guard++ < 60) spawnChunk();
    ground.scroll(dz);
  }

  function getColliders() {
    return items.map((it) => ({
      type: it.type, ref: it,
      box: {
        minX: it.x - it.half.x, maxX: it.x + it.half.x,
        minY: it.boxCenterY - it.half.y, maxY: it.boxCenterY + it.half.y,
        minZ: it.z - it.half.z, maxZ: it.z + it.half.z,
      },
    }));
  }

  function collect(c) {
    const i = items.indexOf(c.ref);
    if (i >= 0) { group.remove(c.ref.mesh); items.splice(i, 1); }
  }

  function reset() {
    for (const it of items) group.remove(it.mesh);
    items = []; chunkIndex = 0; frontierZ = -20; ground.reset();
    let guard = 0;
    while (frontierZ > -SPAWN_DISTANCE && guard++ < 60) spawnChunk();
  }

  reset();
  return { update, getColliders, collect, reset };
}

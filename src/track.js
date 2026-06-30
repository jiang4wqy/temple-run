import * as THREE from 'three';
import {
  SEG_LEN, TURN_ZONE, SPAWN_AHEAD, RECYCLE_BEHIND, LANE_WIDTH,
  headingToVec, rightOf, applyTurn, yawForDir, localToWorld, worldHalfExtents, makeBox, generateSegment,
} from './util.js';

const CORRIDOR_HALF = LANE_WIDTH * 1.5 + 1; // 4

export function createTrack(scene, opts = {}) {
  const noItems = !!opts.noItems; // 测试期跳过障碍/金币(保留转弯/封墙/装饰)
  // 共享几何/材质
  const groundTex = makeGroundTexture();
  const groundMat = new THREE.MeshStandardMaterial({ map: groundTex, roughness: 1 });
  const wallMat = new THREE.MeshStandardMaterial({ color: 0x6a4a2c, roughness: 1 });
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.9 });
  const blockWallMat = new THREE.MeshStandardMaterial({ color: 0x402a18, roughness: 1 });
  const torchMat = new THREE.MeshStandardMaterial({ color: 0xff7722, emissive: 0xff5500, emissiveIntensity: 2.0 });
  const pillarGeo = new THREE.BoxGeometry(0.8, 4.2, 0.8);
  const wallGeo = new THREE.BoxGeometry(0.6, 4, SEG_LEN);
  const groundGeo = new THREE.BoxGeometry(CORRIDOR_HALF * 2 + 1, 0.1, SEG_LEN + 2);
  const blockWallGeo = new THREE.BoxGeometry(CORRIDOR_HALF * 2 + 1, 4, 0.8); // 封墙(尺寸恒定,共享避免每段泄漏)
  const torchGeo = new THREE.SphereGeometry(0.35, 10, 10);
  // 障碍/金币网格统一走底部 makeItemMesh(once 单例),此处只声明段装饰所需 geo/mat

  let segMap = new Map(); // index -> { index, dir, start, turn, group, items:[], coins/obstacles colliders source }
  let curIdx = 0;
  let distAlong = 0;
  // 生成 frontier
  let nextIndex = 0;
  let nextStart = { x: 0, z: 0 };
  let nextDir = 0;

  function buildSegment() {
    const index = nextIndex;
    const dir = nextDir;
    const start = { x: nextStart.x, z: nextStart.z };
    const data = generateSegment(index);
    const turn = data.turn;
    const group = new THREE.Group(); scene.add(group);
    const yaw = yawForDir(dir);

    // 地面(沿段中线,薄盒,绕 Y 对齐朝向 —— 避免平面双轴旋转的歧义)
    const mid = localToWorld(start, dir, SEG_LEN / 2, 0);
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.y = yaw;
    ground.position.set(mid.x, -0.05, mid.z); group.add(ground);

    // 两侧墙
    for (const side of [-1, 1]) {
      const wp = localToWorld(start, dir, SEG_LEN / 2, side * (CORRIDOR_HALF + 0.3));
      const wall = new THREE.Mesh(wallGeo, wallMat);
      wall.position.set(wp.x, 2, wp.z); wall.rotation.y = yaw; group.add(wall);
    }

    // 柱子装饰(沿途两侧)
    for (let f = 6; f < SEG_LEN; f += 12) {
      for (const side of [-1, 1]) {
        const pp = localToWorld(start, dir, f, side * (CORRIDOR_HALF - 0.2));
        const pillar = new THREE.Mesh(pillarGeo, pillarMat);
        pillar.position.set(pp.x, 2.1, pp.z); group.add(pillar);
      }
    }

    const items = [];
    for (const it of (noItems ? [] : data.items)) {
      const made = makeItemMesh(it.type, it.sub);
      const w = localToWorld(start, dir, it.fwd, it.lane * LANE_WIDTH);
      made.mesh.position.set(w.x, made.y, w.z);
      made.mesh.rotation.y = yaw;
      group.add(made.mesh);
      items.push({ type: it.type, sub: it.sub, dir, cx: w.x, cz: w.z, yCenter: made.yCenter, half: made.half, mesh: made.mesh });
    }

    // 转弯段:末端封墙 + 路口火把
    if (turn !== 'straight') {
      const wpos = localToWorld(start, dir, SEG_LEN + 1.5, 0);
      const bw = new THREE.Mesh(blockWallGeo, blockWallMat);
      bw.position.set(wpos.x, 2, wpos.z); bw.rotation.y = yaw; group.add(bw);
      items.push({ type: 'wall', dir, cx: wpos.x, cz: wpos.z, yCenter: 2, half: { along: 0.5, lat: CORRIDOR_HALF + 0.5, y: 2 }, mesh: bw });

      const cpos = localToWorld(start, dir, SEG_LEN - 2, 0);
      const torch = new THREE.Mesh(torchGeo, torchMat);
      torch.position.set(cpos.x, 3.2, cpos.z); group.add(torch);
      const light = new THREE.PointLight(0xff7733, 6, 20, 2);
      light.position.set(cpos.x, 3.2, cpos.z); group.add(light);
    }

    const rec = { index, dir, start, turn, group, items };
    segMap.set(index, rec);

    // 推进 frontier
    const endStart = localToWorld(start, dir, SEG_LEN, 0);
    nextStart = { x: endStart.x, z: endStart.z };
    nextDir = applyTurn(dir, turn);
    nextIndex += 1;
    return rec;
  }

  function ensureAhead() {
    while (nextIndex <= curIdx + SPAWN_AHEAD) buildSegment();
  }
  function recycleBehind() {
    for (const [idx, rec] of segMap) {
      if (idx < curIdx - RECYCLE_BEHIND) { scene.remove(rec.group); segMap.delete(idx); }
    }
  }

  function curSeg() { return segMap.get(curIdx); }

  function advance(d) {
    const seg = curSeg();
    distAlong += d;
    if (seg.turn === 'straight' && distAlong >= SEG_LEN) {
      distAlong -= SEG_LEN; curIdx += 1; ensureAhead(); recycleBehind();
    }
    // 转弯段不自动过弯:distAlong 可超过 SEG_LEN(直冲封墙),由碰撞结束
  }

  function getTurnState() {
    const seg = curSeg();
    if (seg.turn !== 'straight' && distAlong >= SEG_LEN - TURN_ZONE && distAlong <= SEG_LEN + 2) {
      return { inZone: true, dir: seg.turn };
    }
    return { inZone: false, dir: null };
  }
  function getTurnPrompt() {
    const seg = curSeg();
    if (seg.turn !== 'straight' && distAlong >= SEG_LEN - TURN_ZONE - 12) return seg.turn;
    return null;
  }

  function turn(dir) {
    const st = getTurnState();
    if (!st.inZone || st.dir !== dir) return false;
    curIdx += 1; distAlong = 0; ensureAhead(); recycleBehind();
    return true;
  }

  function worldCenter(lat) {
    const seg = curSeg();
    const w = localToWorld(seg.start, seg.dir, distAlong, lat);
    return { x: w.x, z: w.z, dir: seg.dir };
  }

  function getColliders() {
    const out = [];
    for (const [, rec] of segMap) {
      for (const it of rec.items) {
        const he = worldHalfExtents(it.dir, it.half.along, it.half.lat);
        out.push({
          type: it.type, sub: it.sub, ref: it,
          box: makeBox(it.cx, it.cz, it.yCenter - it.half.y, it.yCenter + it.half.y, he.hx, he.hz),
        });
      }
    }
    return out;
  }

  function collect(c) {
    if (c.ref.mesh && c.ref.mesh.parent) c.ref.mesh.parent.remove(c.ref.mesh);
    for (const [, r] of segMap) {
      const i = r.items.indexOf(c.ref);
      if (i >= 0) { r.items.splice(i, 1); return; }
    }
  }

  function reset() {
    for (const [, rec] of segMap) scene.remove(rec.group);
    segMap = new Map();
    curIdx = 0; distAlong = 0;
    nextIndex = 0; nextStart = { x: 0, z: 0 }; nextDir = 0;
    ensureAhead();
  }

  function magnet(px, pz, dt) {
    const R2 = 49; // 7^2
    for (const [, rec] of segMap) {
      for (const it of rec.items) {
        if (it.type !== 'coin') continue;
        const dx = px - it.cx, dz = pz - it.cz;
        const d2 = dx * dx + dz * dz;
        if (d2 > R2) continue;
        const d = Math.sqrt(d2) || 1;
        const step = Math.min(d, 14 * dt);
        it.cx += (dx / d) * step; it.cz += (dz / d) * step;
        it.mesh.position.x = it.cx; it.mesh.position.z = it.cz;
      }
    }
  }

  reset();
  return { advance, turn, getTurnState, getTurnPrompt, worldCenter, getColliders, collect, reset, magnet };
}

function makeItemMesh(type, sub) {
  if (type === 'jump') {
    return { mesh: new THREE.Mesh(JUMP_GEO(), JUMP_MAT()), y: 0.5, yCenter: 0.5, half: { along: 0.4, lat: 0.8, y: 0.5 } };
  }
  if (type === 'slide') {
    const g = new THREE.Group();
    const bar = new THREE.Mesh(BAR_GEO(), BAR_MAT()); bar.position.y = 2.2; g.add(bar);
    const p1 = new THREE.Mesh(POST_GEO(), BAR_MAT()); p1.position.set(-0.85, 1.05, 0); g.add(p1);
    const p2 = new THREE.Mesh(POST_GEO(), BAR_MAT()); p2.position.set(0.85, 1.05, 0); g.add(p2);
    return { mesh: g, y: 0, yCenter: 2.2, half: { along: 0.4, lat: 0.95, y: 0.4 } };
  }
  if (type === 'power') {
    return { mesh: new THREE.Mesh(POWER_GEO(), POWER_MAT(sub)), y: 1.3, yCenter: 1.3, half: { along: 0.5, lat: 0.5, y: 0.5 } };
  }
  const coin = new THREE.Mesh(COIN_GEO(), COIN_MAT()); coin.rotation.x = Math.PI / 2;
  return { mesh: coin, y: 1.2, yCenter: 1.2, half: { along: 0.35, lat: 0.35, y: 0.35 } };
}

function makeGroundTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#c9a06a'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(80,50,20,.5)'; g.lineWidth = 4;
  for (const lx of [85, 171]) { g.beginPath(); g.moveTo(lx, 0); g.lineTo(lx, 256); g.stroke(); }
  g.fillStyle = 'rgba(150,110,60,.3)';
  for (let i = 0; i < 8; i++) g.fillRect(0, i * 32, 256, 14);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 共享几何/材质(惰性单例,避免每段新建)
let _g = {};
function once(k, f) { return (_g[k] || (_g[k] = f())); }
function JUMP_GEO() { return once('jg', () => new THREE.BoxGeometry(1.6, 1.0, 0.8)); }
function JUMP_MAT() { return once('jm', () => new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.9 })); }
function BAR_GEO() { return once('bg', () => new THREE.BoxGeometry(1.9, 0.5, 0.8)); }
function POST_GEO() { return once('pg', () => new THREE.BoxGeometry(0.2, 1.7, 0.2)); }
function BAR_MAT() { return once('bm', () => new THREE.MeshStandardMaterial({ color: 0x556677, roughness: 0.7 })); }
function COIN_GEO() { return once('cg', () => new THREE.CylinderGeometry(0.35, 0.35, 0.1, 18)); }
function COIN_MAT() { return once('cm', () => new THREE.MeshStandardMaterial({ color: 0xffcc33, metalness: 0.6, roughness: 0.3, emissive: 0xffaa00, emissiveIntensity: 1.1 })); }
function POWER_GEO() { return once('powg', () => new THREE.OctahedronGeometry(0.5)); }
function POWER_MAT(sub) {
  const colors = { shield: 0x3aa0ff, magnet: 0xff4466, double: 0xffcc33 };
  const c = colors[sub] || 0xffffff;
  return once('powm_' + sub, () => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4, roughness: 0.4 }));
}

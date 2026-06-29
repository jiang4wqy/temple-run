# 神庙逃亡 Lite v2 Implementation Plan（第一人称 / 真路口转弯 / 润色）

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在 v1 基础上加入可切换的第一/第三人称视角、神庙逃亡式 90° 真路口转弯(漏转撞墙结束)、以及动作/金币特效/神庙装饰的润色。

**Architecture:** 把"世界向固定原点滚动"改为"玩家+相机沿路径行进":朝向锁 4 个正方向(N/E/S/W)、转角固定 90°,因此所有碰撞盒仍轴对齐、`aabbIntersect` 照用。赛道由确定性生成的"段(segment)"链接而成,段末可左/右转;到转弯区按对方向→�R快照式拐入下一段,漏转则撞上正前方封墙→结束。相机为独立 rig(两套位姿,缓动跟随)。泛光走 Three.js 官方后处理 addon(同 CDN,无构建)。

**Tech Stack:** Three.js r160 + `three/addons`(EffectComposer/RenderPass/UnrealBloomPass)经 importmap CDN;原生 ES Modules;Node `--test`(纯函数);无头 Chromium(puppeteer,scratchpad 工装)做真机验证。

## Global Constraints

- Three.js 固定 `three@0.160.0`;importmap 增加 addons 映射:`"three": "https://unpkg.com/three@0.160.0/build/three.module.js"`,`"three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"`。仍是纯静态站点、无构建、经 http 访问。
- 所有源码在 `src/`,ES Module,import 全部置顶。`src/util.js` 不依赖 DOM/three,保持纯函数可单测。
- 朝向编码:`0=N(0,0,-1)`,`1=E(1,0,0)`,`2=S(0,0,1)`,`3=W(-1,0,0)`。右转 `(dir+1)%4`,左转 `(dir+3)%4`。
- 常量:`LANE_WIDTH=2`、`LANES=[-1,0,1]`、`SEG_LEN=60`、`TURN_ZONE=14`、`SPAWN_AHEAD=4`(段)、`RECYCLE_BEHIND=2`(段)。
- 局部坐标约定:段内点 `(fwd, lat)` → 世界 = `start + headingToVec(dir)*fwd + headingToVec((dir+1)%4)*lat`(lat 正方向=朝向的右手边)。车道 `lane` 的 lat = `lane*LANE_WIDTH`。
- 碰撞盒半长随朝向轴向交换:N/S(dir 偶)→ 前后沿 Z、左右沿 X;E/W(dir 奇)→ 前后沿 X、左右沿 Z。
- 持久化键沿用:`localStorage['templeRun.face']`、`templeRun.best`。
- 视角:默认第三人称(身后斜上看);`V` 键 / 👁按钮切第一人称(隐藏角色模型);切换缓动。脸贴图贴在头部**前后两面**(保证第三人称也看得到脸;第一人称隐藏模型不受影响)。
- UI 中文。每个 Task 末提交,提交信息结尾加 `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`。
- 不做实时阴影贴图(用脚下半透明圆盘代替);不引入重型框架。

---

### Task 1: util.js v2 —— 朝向/坐标/段生成 纯函数 (TDD)

**Files:**
- Modify: `src/util.js`
- Test: `tests/util.test.js`(在现有用例后追加 v2 用例)

**Interfaces:**
- Consumes: 现有 `mulberry32`、`LANE_WIDTH`、`LANES`、`laneToX`、`aabbIntersect`(保留不变)。
- Produces:
  - `SEG_LEN=60`、`TURN_ZONE=14`、`SPAWN_AHEAD=4`、`RECYCLE_BEHIND=2`(导出常量)
  - `headingToVec(dir) -> {x,z}`
  - `rightOf(dir) -> number`
  - `applyTurn(dir, turn:'straight'|'left'|'right') -> number`
  - `yawForDir(dir) -> number`(模型/网格绕 Y 的旋转弧度)
  - `localToWorld(start:{x,z}, dir, fwd, lat) -> {x,z}`
  - `worldHalfExtents(dir, alongHalf, latHalf) -> {hx,hz}`
  - `makeBox(cx, cz, yMin, yMax, hx, hz) -> {minX,maxX,minY,maxY,minZ,maxZ}`
  - `generateSegment(index) -> { index, turn:'straight'|'left'|'right', items:[{type:'jump'|'slide'|'coin', lane, fwd}] }`(确定性;`index<2` 为空直道;`index>=3 且 index%3===0` 为转弯段;转弯段障碍只摆在 `fwd<=SEG_LEN-TURN_ZONE-4`;同一 fwd 障碍永不堵满 3 道)

- [ ] **Step 1: 追加失败测试到 `tests/util.test.js`**

```js
import {
  SEG_LEN, TURN_ZONE,
  headingToVec, rightOf, applyTurn, yawForDir,
  localToWorld, worldHalfExtents, makeBox, generateSegment,
} from '../src/util.js';

test('headingToVec maps 4 cardinal dirs and wraps', () => {
  assert.deepEqual(headingToVec(0), { x: 0, z: -1 });
  assert.deepEqual(headingToVec(1), { x: 1, z: 0 });
  assert.deepEqual(headingToVec(2), { x: 0, z: 1 });
  assert.deepEqual(headingToVec(3), { x: -1, z: 0 });
  assert.deepEqual(headingToVec(4), { x: 0, z: -1 });
});

test('applyTurn rotates right/left/straight', () => {
  assert.equal(applyTurn(0, 'right'), 1);
  assert.equal(applyTurn(0, 'left'), 3);
  assert.equal(applyTurn(3, 'right'), 0);
  assert.equal(applyTurn(1, 'left'), 0);
  assert.equal(applyTurn(2, 'straight'), 2);
  assert.equal(rightOf(3), 0);
});

test('localToWorld places points along heading + right offset', () => {
  // facing North (-Z) from origin, 10 forward, no lateral
  assert.deepEqual(localToWorld({ x: 0, z: 0 }, 0, 10, 0), { x: 0, z: -10 });
  // facing North, lateral +2 (to the right = +X)
  assert.deepEqual(localToWorld({ x: 0, z: 0 }, 0, 10, 2), { x: 2, z: -10 });
  // facing East (+X) from (5,5), 10 forward, lateral +2 (right of East = +Z/South)
  assert.deepEqual(localToWorld({ x: 5, z: 5 }, 1, 10, 2), { x: 15, z: 7 });
});

test('worldHalfExtents swaps axes by heading', () => {
  assert.deepEqual(worldHalfExtents(0, 0.4, 0.5), { hx: 0.5, hz: 0.4 }); // N/S
  assert.deepEqual(worldHalfExtents(2, 0.4, 0.5), { hx: 0.5, hz: 0.4 });
  assert.deepEqual(worldHalfExtents(1, 0.4, 0.5), { hx: 0.4, hz: 0.5 }); // E/W
  assert.deepEqual(worldHalfExtents(3, 0.4, 0.5), { hx: 0.4, hz: 0.5 });
});

test('makeBox builds a valid AABB', () => {
  const b = makeBox(2, -10, 0, 1, 0.5, 0.4);
  assert.deepEqual(b, { minX: 1.5, maxX: 2.5, minY: 0, maxY: 1, minZ: -10.4, maxZ: -9.6 });
});

test('generateSegment is deterministic and respects warmup/turn cadence', () => {
  assert.equal(JSON.stringify(generateSegment(9)), JSON.stringify(generateSegment(9)));
  assert.equal(generateSegment(0).turn, 'straight');
  assert.deepEqual(generateSegment(1).items, []);
  assert.notEqual(generateSegment(3).turn, 'straight'); // index%3===0 after warmup turns
  assert.equal(generateSegment(4).turn, 'straight');
});

test('generated items are valid and turn segments keep the turn zone clear', () => {
  for (let i = 2; i < 90; i++) {
    const seg = generateSegment(i);
    const limit = seg.turn === 'straight' ? SEG_LEN : SEG_LEN - TURN_ZONE - 4;
    const byF = new Map();
    for (const it of seg.items) {
      assert.ok([-1, 0, 1].includes(it.lane));
      assert.ok(it.fwd >= 0 && it.fwd < SEG_LEN);
      assert.ok(it.fwd <= limit, `seg ${i} item fwd ${it.fwd} > ${limit}`);
      assert.ok(['jump', 'slide', 'coin'].includes(it.type));
      if (it.type !== 'coin') {
        const s = byF.get(it.fwd) || new Set(); s.add(it.lane); byF.set(it.fwd, s);
      }
    }
    for (const [, lanes] of byF) assert.ok(lanes.size < 3, `seg ${i} blocks all lanes`);
  }
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test`
Expected: FAIL —— v2 导出未定义。

- [ ] **Step 3: 在 `src/util.js` 末尾追加实现(保留现有导出不变)**

```js
// ---- v2: 朝向 / 段 / 坐标变换 ----
export const SEG_LEN = 60;
export const TURN_ZONE = 14;
export const SPAWN_AHEAD = 4;
export const RECYCLE_BEHIND = 2;

const DIRS = [
  { x: 0, z: -1 }, // 0 N
  { x: 1, z: 0 },  // 1 E
  { x: 0, z: 1 },  // 2 S
  { x: -1, z: 0 }, // 3 W
];
const YAWS = [0, -Math.PI / 2, Math.PI, Math.PI / 2]; // 模型/网格绕Y,使其"前"对齐朝向

export function headingToVec(dir) { const d = DIRS[((dir % 4) + 4) % 4]; return { x: d.x, z: d.z }; }
export function rightOf(dir) { return ((dir % 4) + 4 + 1) % 4; }
export function yawForDir(dir) { return YAWS[((dir % 4) + 4) % 4]; }
export function applyTurn(dir, turn) {
  if (turn === 'left') return ((dir % 4) + 4 + 3) % 4;
  if (turn === 'right') return ((dir % 4) + 4 + 1) % 4;
  return ((dir % 4) + 4) % 4;
}

export function localToWorld(start, dir, fwd, lat) {
  const f = headingToVec(dir);
  const r = headingToVec(rightOf(dir));
  return { x: start.x + f.x * fwd + r.x * lat, z: start.z + f.z * fwd + r.z * lat };
}

export function worldHalfExtents(dir, alongHalf, latHalf) {
  const ns = (((dir % 4) + 4) % 4) % 2 === 0; // N/S => forward along Z
  return ns ? { hx: latHalf, hz: alongHalf } : { hx: alongHalf, hz: latHalf };
}

export function makeBox(cx, cz, yMin, yMax, hx, hz) {
  return { minX: cx - hx, maxX: cx + hx, minY: yMin, maxY: yMax, minZ: cz - hz, maxZ: cz + hz };
}

export function generateSegment(index) {
  if (index < 2) return { index, turn: 'straight', items: [] };
  const rng = mulberry32((index * 2654435761) >>> 0);
  const turn = (index % 3 === 0) ? (rng() < 0.5 ? 'left' : 'right') : 'straight';
  const items = [];
  const limit = turn === 'straight' ? SEG_LEN - 4 : SEG_LEN - TURN_ZONE - 4;
  for (let fwd = 10; fwd <= limit; fwd += 10) {
    if (rng() < 0.3) continue;
    const blockCount = rng() < 0.7 ? 1 : 2;
    const lanes = [-1, 0, 1];
    for (let i = lanes.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }
    for (const lane of lanes.slice(0, blockCount)) items.push({ type: rng() < 0.5 ? 'jump' : 'slide', lane, fwd });
    const free = lanes.slice(blockCount);
    if (free.length && rng() < 0.8) { const lane = free[Math.floor(rng() * free.length)]; for (let k = 0; k < 3; k++) items.push({ type: 'coin', lane, fwd: fwd - 2 + k }); }
  }
  return { index, turn, items };
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test`
Expected: PASS —— 原 7 + 新 7 = 14 用例全绿。

- [ ] **Step 5: 提交**

```bash
git add src/util.js tests/util.test.js
git commit -m "feat(v2): util 朝向/坐标变换/段生成纯函数+单测

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: scene.js v2 —— 后处理泛光 + importmap

**Files:**
- Modify: `index.html`(importmap 加 `three/addons/` 映射)
- Modify: `src/scene.js`(加 EffectComposer/RenderPass/UnrealBloomPass + `render()`,失败回退)

**Interfaces:**
- Produces: `createScene(canvas) -> { renderer, scene, camera, render(), resize }`(新增 `render()` 方法;调用方今后用 `scene3d.render()` 而非直接 `renderer.render`)

- [ ] **Step 1: 改 `index.html` importmap**

把 `<script type="importmap">` 内容替换为:

```html
<script type="importmap">
{ "imports": {
  "three": "https://unpkg.com/three@0.160.0/build/three.module.js",
  "three/addons/": "https://unpkg.com/three@0.160.0/examples/jsm/"
} }
</script>
```

- [ ] **Step 2: 改写 `src/scene.js`**

完整 `src/scene.js`(整份照抄):

```js
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

function buildComposer(renderer, scene, camera) {
  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight),
    0.7, 0.4, 0.85, // strength, radius, threshold(只让高亮的金币/火把发光)
  );
  composer.addPass(bloom);
  composer.setSize(window.innerWidth, window.innerHeight);
  return composer;
}

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x6b4a2f);
  scene.fog = new THREE.Fog(0x6b4a2f, 40, 110);

  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.1, 400);
  camera.position.set(0, 5, 9);
  camera.lookAt(0, 1.5, -10);

  const hemi = new THREE.HemisphereLight(0xfff0d0, 0x402810, 0.85);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe6b0, 1.05);
  sun.position.set(6, 16, 4);
  scene.add(sun);

  let composer = null;
  try { composer = buildComposer(renderer, scene, camera); }
  catch (e) { console.warn('[scene] bloom 不可用,回退直渲染', e); composer = null; }

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (composer) composer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', resize);

  function render() {
    if (composer) composer.render();
    else renderer.render(scene, camera);
  }

  return { renderer, scene, camera, render, resize };
}
```

- [ ] **Step 3: 静态校验**

Run: `node --check src/scene.js`
Expected: 无语法错误。确认 importmap 含 `three/addons/`。(addon 的导入在浏览器经 CDN 解析,`node --check` 不解析 import,正常。)

- [ ] **Step 4: 提交**

```bash
git add index.html src/scene.js
git commit -m "feat(v2): scene 加 UnrealBloom 泛光后处理(失败回退)+render()

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: camera.js —— 相机 rig(第一/三人称 + 缓动跟随 + 抖动)

**Files:**
- Create: `src/camera.js`

**Interfaces:**
- Consumes: `headingToVec` from `./util.js`;`THREE`。
- Produces: `createCameraRig(camera) -> { update(dt, pos:{x,z}, dir, mode:'third'|'first'), setMode(m), shake(amt) }`
  - `pos` 是玩家路径中心世界坐标;`dir` 朝向;`mode` 视角。内部对相机位置/朝向做指数缓动;`shake` 叠加随时间衰减的抖动。

- [ ] **Step 1: 写 `src/camera.js`**

```js
import * as THREE from 'three';
import { headingToVec } from './util.js';

export function createCameraRig(camera) {
  const desiredPos = new THREE.Vector3();
  const desiredLook = new THREE.Vector3();
  const curLook = new THREE.Vector3(0, 1.5, -10);
  let shakeAmt = 0;

  function setMode() {} // 模式由 update 的入参驱动,这里保留以备扩展

  function update(dt, pos, dir, mode) {
    const f = headingToVec(dir);
    if (mode === 'first') {
      // 眼睛位置,略前于头部,朝前看
      desiredPos.set(pos.x - f.x * 0.1, 2.45, pos.z - f.z * 0.1);
      desiredLook.set(pos.x + f.x * 10, 2.2, pos.z + f.z * 10);
    } else {
      // 身后斜上方
      desiredPos.set(pos.x - f.x * 8.5, 5.2, pos.z - f.z * 8.5);
      desiredLook.set(pos.x + f.x * 6, 1.6, pos.z + f.z * 6);
    }
    const k = Math.min(1, dt * 6); // 缓动系数(帧率无关近似)
    camera.position.lerp(desiredPos, k);
    curLook.lerp(desiredLook, k);

    if (shakeAmt > 0.0001) {
      const s = shakeAmt;
      camera.position.x += (Math.sin(curLook.z * 13.1 + s * 40) ) * s * 0.25;
      camera.position.y += (Math.sin(curLook.x * 9.7 + s * 55)) * s * 0.25;
      shakeAmt = Math.max(0, shakeAmt - dt * 2.2);
    }
    camera.lookAt(curLook);
  }

  function shake(amt) { shakeAmt = Math.max(shakeAmt, amt); }

  return { update, setMode, shake };
}
```

- [ ] **Step 2: 静态校验**

Run: `node --check src/camera.js`
Expected: 无语法错误。确认导出 `createCameraRig` 且返回 `{update,setMode,shake}`。

- [ ] **Step 3: 提交**

```bash
git add src/camera.js
git commit -m "feat(v2): 相机 rig(第一/三人称+缓动跟随+撞击抖动)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: player.js v2 —— 朝向行进解耦 + 前后双面脸 + 动作修正

**Files:**
- Modify: `src/player.js`(整份改写)

**Interfaces:**
- Consumes: `LANE_WIDTH` from `./util.js`;`THREE`。
- Produces: `makeDefaultFaceTexture()`(不变);`createPlayer(scene) -> player`:
  - `update(dt)` —— 推进 lateralOffset→目标车道、跳跃/下滑、动画;设置 `group.position.y`(跳跃)与 `group.scale.y`(下滑);**不设置 group 的 x/z/rotation(由 game 按世界坐标/朝向设置)**
  - `moveLeft()`,`moveRight()`,`centerLane()`,`jump()`,`slide()`,`reset()`
  - `getLateralOffset() -> number`(已缓动的横向世界偏移)
  - `getLocalBox() -> {alongHalf:0.4, latHalf:0.5, yMin, yMax}`(随跳/滑变化)
  - `setFaceTexture(tex)`,`setVisible(b)`,`getGroup()`

- [ ] **Step 1: 整份改写 `src/player.js`**

```js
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
  function centerLane() { targetLat = 0; }
  function jump() { if (!airborne && !sliding) { vy = 11; airborne = true; } }
  function slide() { if (!airborne && !sliding) { sliding = true; slideTimer = 0.6; } }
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
```

- [ ] **Step 2: 静态校验**

Run: `node --check src/player.js`
Expected: 无语法错误。确认导出与接口齐全(update/moveLeft/moveRight/centerLane/jump/slide/reset/getLateralOffset/getLocalBox/setFaceTexture/setVisible/getGroup)。

- [ ] **Step 3: 提交**

```bash
git add src/player.js
git commit -m "feat(v2): 角色解耦为横向偏移+本地盒;前后双面脸;空中动作修正

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: track.js —— 段/路径/转弯/碰撞/装饰(原 world.js 重写)

**Files:**
- Create: `src/track.js`
- Delete: `src/world.js`(被 track.js 取代;Task 8 的 main.js 不再引用 world)

**Interfaces:**
- Consumes: `SEG_LEN, TURN_ZONE, SPAWN_AHEAD, RECYCLE_BEHIND, LANE_WIDTH, headingToVec, rightOf, applyTurn, yawForDir, localToWorld, worldHalfExtents, makeBox, generateSegment` from `./util.js`;`THREE`。
- Produces: `createTrack(scene) -> track`:
  - `advance(d:number)` —— 沿当前段推进 `d`;直道段走满则滚入下一段;转弯段不自动过弯(漏转会撞末端封墙)。按需生成/回收段。
  - `turn(dir:'left'|'right') -> boolean` —— 若当前处于转弯区且方向匹配,快照拐入下一段(归中道由 game 调 player.centerLane),返回 true;否则 false。
  - `getTurnState() -> { inZone:boolean, dir:'left'|'right'|null }`
  - `getTurnPrompt() -> 'left'|'right'|null`(接近路口时给 HUD 提示,比 inZone 略早)
  - `worldCenter(lat:number) -> {x, z, dir}` —— 玩家路径中心世界坐标 + 当前朝向
  - `getColliders() -> [{type, ref, box}]`(障碍/金币/封墙的世界 AABB)
  - `collect(c)`、`reset()`

- [ ] **Step 1: 写 `src/track.js`**

```js
import * as THREE from 'three';
import {
  SEG_LEN, TURN_ZONE, SPAWN_AHEAD, RECYCLE_BEHIND, LANE_WIDTH,
  headingToVec, rightOf, applyTurn, yawForDir, localToWorld, worldHalfExtents, makeBox, generateSegment,
} from './util.js';

const CORRIDOR_HALF = LANE_WIDTH * 1.5 + 1; // 4

export function createTrack(scene) {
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
    for (const it of data.items) {
      const made = makeItemMesh(it.type);
      const w = localToWorld(start, dir, it.fwd, it.lane * LANE_WIDTH);
      made.mesh.position.set(w.x, made.y, w.z);
      made.mesh.rotation.y = yaw;
      group.add(made.mesh);
      items.push({ type: it.type, dir, cx: w.x, cz: w.z, yCenter: made.yCenter, half: made.half, mesh: made.mesh });
    }

    // 转弯段:末端封墙 + 路口火把
    if (turn !== 'straight') {
      const wpos = localToWorld(start, dir, SEG_LEN + 1.5, 0);
      const bw = new THREE.Mesh(new THREE.BoxGeometry(CORRIDOR_HALF * 2 + 1, 4, 0.8), blockWallMat);
      bw.position.set(wpos.x, 2, wpos.z); bw.rotation.y = yaw; group.add(bw);
      items.push({ type: 'wall', dir, cx: wpos.x, cz: wpos.z, yCenter: 2, half: { along: 0.5, lat: CORRIDOR_HALF + 0.5, y: 2 }, mesh: bw });

      const cpos = localToWorld(start, dir, SEG_LEN - 2, 0);
      const torch = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 10), torchMat);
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
    if (seg.turn !== 'straight' && distAlong >= SEG_LEN - TURN_ZONE - 8) return seg.turn;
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
          type: it.type, ref: it,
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

  reset();
  return { advance, turn, getTurnState, getTurnPrompt, worldCenter, getColliders, collect, reset };
}

function makeItemMesh(type) {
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
```

> 实现说明:段装饰(ground/wall/pillar/blockWall/torch)用 `createTrack` 顶部的 geo/mat;障碍/金币网格统一走文件底部的 `makeItemMesh`(经 `once()` 单例复用,避免每段重复 new)。金币本期不强制自转(留作后续);如需自转可在 game 循环里对可见金币统一 `rotation` 增量,不影响碰撞。直接落地本份代码即可,无需再删改。

- [ ] **Step 2: 静态校验**

Run: `node --check src/track.js`
Expected: 无语法错误。确认导出 `createTrack`,返回 `{advance,turn,getTurnState,getTurnPrompt,worldCenter,getColliders,collect,reset}`。

- [ ] **Step 3: 删除旧文件并提交**

```bash
git rm src/world.js
git add src/track.js
git commit -m "feat(v2): track 段/路径/90°转弯/封墙/碰撞/神庙装饰(取代 world.js)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: effects.js —— 金币粒子/脚下软阴影/火把闪烁

**Files:**
- Create: `src/effects.js`

**Interfaces:**
- Consumes: `THREE`。
- Produces: `createEffects(scene) -> { coinPickup(x,y,z), update(dt), attachShadow(group) }`
  - `coinPickup`:在世界坐标爆一小簇金色粒子(短寿命)。
  - `attachShadow(group)`:给玩家 group 挂一块半透明圆盘软阴影(始终贴地)。
  - `update(dt)`:推进粒子寿命/淡出、阴影跟随。

- [ ] **Step 1: 写 `src/effects.js`**

```js
import * as THREE from 'three';

export function createEffects(scene) {
  const bursts = [];
  const partMat = new THREE.PointsMaterial({ color: 0xffd24a, size: 0.25, transparent: true, depthWrite: false });
  let shadow = null, shadowTarget = null;

  function coinPickup(x, y, z) {
    const n = 10;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const vel = [];
    for (let i = 0; i < n; i++) {
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel.push({ x: (i / n - 0.5) * 4, y: 2 + (i % 3), z: ((i * 7) % 5 - 2) });
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, partMat.clone());
    scene.add(pts);
    bursts.push({ pts, geo, vel, life: 0.5, max: 0.5 });
  }

  function attachShadow(group) {
    shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.7, 20),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.02;
    scene.add(shadow); shadowTarget = group;
  }

  function update(dt) {
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i]; b.life -= dt;
      const arr = b.geo.attributes.position.array;
      for (let j = 0; j < b.vel.length; j++) {
        arr[j * 3] += b.vel[j].x * dt;
        arr[j * 3 + 1] += b.vel[j].y * dt; b.vel[j].y -= 9 * dt;
        arr[j * 3 + 2] += b.vel[j].z * dt;
      }
      b.geo.attributes.position.needsUpdate = true;
      b.pts.material.opacity = Math.max(0, b.life / b.max);
      if (b.life <= 0) { scene.remove(b.pts); b.geo.dispose(); b.pts.material.dispose(); bursts.splice(i, 1); }
    }
    if (shadow && shadowTarget) { shadow.position.x = shadowTarget.position.x; shadow.position.z = shadowTarget.position.z; }
  }

  return { coinPickup, update, attachShadow };
}
```

- [ ] **Step 2: 静态校验**

Run: `node --check src/effects.js`
Expected: 无语法错误。确认导出 `createEffects` 返回 `{coinPickup,update,attachShadow}`。

- [ ] **Step 3: 提交**

```bash
git add src/effects.js
git commit -m "feat(v2): effects 金币粒子+脚下软阴影

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: input.js v2 + hud.js v2 —— 转弯消歧/视角键 + 转向提示/视角按钮/金币飘字

**Files:**
- Modify: `src/input.js`
- Modify: `src/hud.js`
- Modify: `index.html`(加 👁 视角按钮 + 转向提示元素 + 金币飘字容器)

**Interfaces:**
- Produces:
  - `createInput(handlers)`:handlers 增 `toggleView()`;键盘加 `KeyV`→toggleView;其余不变(left/right/jump/slide 的"切道 vs 转弯"语义由 game 在 handler 内分派,input 只负责触发 left/right)。
  - hud 增:`showTurnPrompt(dir|null)`、`onToggleView(cb)`、`popCoin()`;沿用 v1 其余方法。

- [ ] **Step 1: 改 `index.html`** —— 在 `#hud` 后、`#controls` 内分别加元素

在 `#hud` 这个 div 之后插入转向提示 + 金币飘字容器:

```html
  <div id="turnPrompt" style="position:fixed;top:40%;left:0;right:0;display:none;text-align:center;
       font-size:64px;font-weight:900;color:#ffd24a;text-shadow:0 3px 10px rgba(0,0,0,.6);pointer-events:none;"></div>
  <div id="coinPop" style="position:fixed;top:46%;left:0;right:0;display:none;text-align:center;
       font-size:36px;font-weight:800;color:#ffe066;text-shadow:0 2px 8px rgba(0,0,0,.6);pointer-events:none;">+10</div>
```

在 `#controls` 里(四个方向按钮之后)加一个视角按钮:

```html
    <button id="btnView">👁</button>
```

- [ ] **Step 2: 改 `src/input.js`** —— 整份替换

```js
export function createInput(handlers) {
  const onKey = (e) => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': handlers.left(); break;
      case 'ArrowRight': case 'KeyD': handlers.right(); break;
      case 'ArrowUp': case 'KeyW': case 'Space': handlers.jump(); break;
      case 'ArrowDown': case 'KeyS': handlers.slide(); break;
      case 'KeyV': handlers.toggleView(); break;
      default: return;
    }
    e.preventDefault();
  };

  let sx = 0, sy = 0, tracking = false;
  const onStart = (e) => { const t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY; tracking = true; };
  const onEnd = (e) => {
    if (!tracking) return; tracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) (dx > 0 ? handlers.right() : handlers.left());
    else (dy > 0 ? handlers.slide() : handlers.jump());
  };

  window.addEventListener('keydown', onKey);
  window.addEventListener('touchstart', onStart, { passive: true });
  window.addEventListener('touchend', onEnd, { passive: true });

  return {
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    },
  };
}
```

- [ ] **Step 3: 改 `src/hud.js`** —— 整份替换

```js
export function createHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    score: $('score'), coins: $('coins'), distance: $('distance'),
    best: $('best'), bestMenu: $('bestMenu'),
    menu: $('menu'), gameover: $('gameover'), hud: $('hud'), controls: $('controls'),
    finalScore: $('finalScore'), finalCoins: $('finalCoins'), file: $('faceInput'),
    turnPrompt: $('turnPrompt'), coinPop: $('coinPop'),
  };
  let coinPopTimer = 0;

  const setScore = (v) => { el.score.textContent = v; };
  const setCoins = (v) => { el.coins.textContent = v; };
  const setDistance = (v) => { el.distance.textContent = v; };
  const setBest = (v) => { el.best.textContent = v; el.bestMenu.textContent = v; };

  const showMenu = () => { el.menu.style.display = 'flex'; el.gameover.style.display = 'none'; el.hud.style.display = 'none'; el.controls.style.display = 'none'; el.turnPrompt.style.display = 'none'; };
  const showPlaying = () => { el.menu.style.display = 'none'; el.gameover.style.display = 'none'; el.hud.style.display = 'flex'; el.controls.style.display = 'flex'; };
  const showGameOver = (score, coins) => { el.gameover.style.display = 'flex'; el.hud.style.display = 'none'; el.controls.style.display = 'none'; el.turnPrompt.style.display = 'none'; el.finalScore.textContent = score; el.finalCoins.textContent = coins; };

  const showTurnPrompt = (dir) => {
    if (!dir) { el.turnPrompt.style.display = 'none'; return; }
    el.turnPrompt.textContent = dir === 'left' ? '⬅️ 左转!' : '➡️ 右转!';
    el.turnPrompt.style.display = 'block';
  };
  const popCoin = () => { el.coinPop.style.display = 'block'; el.coinPop.style.opacity = '1'; coinPopTimer = 0.6; };
  const tick = (dt) => { if (coinPopTimer > 0) { coinPopTimer -= dt; el.coinPop.style.opacity = String(Math.max(0, coinPopTimer / 0.6)); if (coinPopTimer <= 0) el.coinPop.style.display = 'none'; } };

  const onStart = (cb) => $('startBtn').addEventListener('click', cb);
  const onRestart = (cb) => $('restartBtn').addEventListener('click', cb);
  const onToggleView = (cb) => $('btnView').addEventListener('click', cb);
  const onUploadFace = (cb) => {
    for (const id of ['uploadBtn', 'uploadBtn2']) $(id).addEventListener('click', () => el.file.click());
    el.file.addEventListener('change', (e) => { if (e.target.files[0]) cb(e.target.files[0]); e.target.value = ''; });
  };
  const onControl = (h) => {
    $('btnLeft').addEventListener('click', h.left);
    $('btnRight').addEventListener('click', h.right);
    $('btnJump').addEventListener('click', h.jump);
    $('btnSlide').addEventListener('click', h.slide);
  };

  return { setScore, setCoins, setDistance, setBest, showMenu, showPlaying, showGameOver, showTurnPrompt, popCoin, tick, onStart, onRestart, onToggleView, onUploadFace, onControl };
}
```

- [ ] **Step 4: 静态校验**

Run: `node --check src/input.js && node --check src/hud.js`
Expected: 无语法错误。确认 `#turnPrompt/#coinPop/#btnView` 已在 index.html;hud 暴露 `showTurnPrompt/onToggleView/popCoin/tick`。

- [ ] **Step 5: 提交**

```bash
git add src/input.js src/hud.js index.html
git commit -m "feat(v2): 输入加视角键;HUD 加转向提示/视角按钮/金币飘字

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: game.js v2 + main.js v2 —— 整合(转弯分派/漏转判定/视角/计分)

**Files:**
- Modify: `src/game.js`(整份改写)
- Modify: `src/main.js`(整份改写,装配新模块)

**Interfaces:**
- Consumes: `aabbIntersect, worldHalfExtents, yawForDir` from `./util.js`;`player`(getLateralOffset/getLocalBox/update/move*/centerLane/jump/slide/setVisible/getGroup/reset);`track`(advance/turn/getTurnState/getTurnPrompt/worldCenter/getColliders/collect/reset);`camera`(update/shake);`hud`;`effects`;`scene3d.render`。
- Produces: `createGame({scene3d, player, track, camera, hud, effects}) -> { start, input, get state, startLoop }`

- [ ] **Step 1: 整份改写 `src/game.js`**

```js
import { aabbIntersect, worldHalfExtents, yawForDir } from './util.js';

const BEST_KEY = 'templeRun.best';

export function createGame({ scene3d, player, track, camera, hud, effects }) {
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
  }

  function over() {
    state = 'over';
    const final = Math.floor(score);
    if (final > best) { best = final; try { localStorage.setItem(BEST_KEY, String(best)); } catch {} }
    hud.setBest(best);
    hud.showGameOver(final, coins);
    camera.shake(0.8);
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
            effects.coinPickup(c.box.minX, 1.2, c.box.minZ);
          } else { over(); break; } // 障碍 或 封墙(漏转)
        }
      }
      score += speed * dt * 0.1;
      hud.setScore(Math.floor(score));
      hud.setDistance(Math.floor(distance));
      hud.showTurnPrompt(track.getTurnPrompt());
    } else {
      placePlayer(); // 菜单/结束也摆好玩家(看脸)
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
      left: () => { if (state !== 'playing') return; const st = track.getTurnState(); if (st.inZone && st.dir === 'left') { if (track.turn('left')) player.centerLane(); } else player.moveLeft(); },
      right: () => { if (state !== 'playing') return; const st = track.getTurnState(); if (st.inZone && st.dir === 'right') { if (track.turn('right')) player.centerLane(); } else player.moveRight(); },
      jump: () => { if (state === 'playing') player.jump(); },
      slide: () => { if (state === 'playing') player.slide(); },
      toggleView,
    };
  }

  return {
    start, input,
    get state() { return state; },
    startLoop() { last = performance.now(); requestAnimationFrame(loop); },
  };
}
```

- [ ] **Step 2: 整份改写 `src/main.js`**

```js
import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { createTrack } from './track.js';
import { createCameraRig } from './camera.js';
import { createEffects } from './effects.js';
import { createGame } from './game.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createFaceEditor } from './faceEditor.js';

const canvas = document.getElementById('game');

if (!window.WebGLRenderingContext) {
  document.getElementById('nowebgl').style.display = 'flex';
} else {
  const scene3d = createScene(canvas);
  const player = createPlayer(scene3d.scene);
  const track = createTrack(scene3d.scene);
  const camera = createCameraRig(scene3d.camera);
  const effects = createEffects(scene3d.scene);
  effects.attachShadow(player.getGroup());
  const hud = createHud();
  const game = createGame({ scene3d, player, track, camera, hud, effects });

  const faceEditor = createFaceEditor((tex) => player.setFaceTexture(tex));
  faceEditor.loadFromStorage();

  const handlers = game.input();
  createInput(handlers);
  hud.onControl(handlers);
  hud.onStart(() => game.start());
  hud.onRestart(() => game.start());
  hud.onToggleView(() => handlers.toggleView());
  hud.onUploadFace((file) => faceEditor.handleFile(file));

  hud.showMenu();
  game.startLoop();
}
```

- [ ] **Step 3: 静态校验**

Run: `node --check src/game.js && node --check src/main.js`
Expected: 无语法错误。imports 全置顶。

- [ ] **Step 4: 提交**

```bash
git add src/game.js src/main.js
git commit -m "feat(v2): 整合主循环——转弯分派/漏转撞墙结束/视角切换/特效计分

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 9: 真机验证(无头 Chromium)+ README v2

**Files:**
- Modify: `README.md`
- (验证脚本放在 scratchpad,不入库)

**Interfaces:** 无新接口。

- [ ] **Step 1: 起静态服务器**

```bash
python -m http.server 8124 --bind 127.0.0.1 --directory "F:/claude-output/temple-run"
```
(若 8124 占用换端口。)

- [ ] **Step 2: 跑无头验证脚本**

在 scratchpad 的 puppeteer 工装目录写 `verify2.js`(参考 v1 的 verify.js),覆盖:
1. 加载无报错、WebGL true、菜单可见且能看到角色脸。
2. 开始→HUD 显示,直道前进(distance 增长)。
3. 模拟按键:ArrowUp 跳、ArrowDown 滑、ArrowLeft/Right 切道,均不崩溃。
4. **转弯成功**:持续运行,当 `#turnPrompt` 显示时按对应方向键(读取 `#turnPrompt` 文本含"左转/右转"决定按 ArrowLeft/ArrowRight),之后确认游戏**未结束**(`#gameover` 仍隐藏)且 distance 继续增长 → 截图。
5. **漏转撞墙**:另起一局,到 `#turnPrompt` 出现也不转,确认随后 `#gameover` 显示 → 截图。
6. `KeyV` 切第一人称:确认切换后不崩溃、`#gameover` 未误触发 → 截图(应看不到角色模型,视角朝前)。
7. 上传脸→localStorage 有 `templeRun.face`;reload 后仍在;reload 期间 errors=0。
8. 打印 JSON 结果 + 截图 `shot2-*.png`。

Run: `node verify2.js`
Expected: webgl=true、menuVisible=true、turnSucceeded=true、missedTurnGameOver=true、firstPersonOk=true、faceStored=true、facePersists=true、errors=[](允许 favicon 之外为空)。

- [ ] **Step 3: 控制器查看截图**逐张确认:菜单(看脸)、转弯中走廊拐弯、火把发光、金币泛光、第一人称朝前、撞墙结束。若发现视觉问题(如转弯后角色错位、相机穿墙),回到对应模块修正并重验。

- [ ] **Step 4: 写 `README.md`(覆盖 v2)**

```markdown
# 神庙逃亡 Lite（真 3D · 可换脸 · 第一/三人称 · 真路口转弯）

浏览器里的 Three.js 神庙逃亡式无尽跑酷。可换脸、可切视角、有 90° 真路口转弯。

## 运行
ES Module + importmap，需经本地服务器（不能直接双击 html），且需联网（Three.js 走 CDN）：

\`\`\`bash
npx serve .            # 或  python -m http.server 8000
\`\`\`
浏览器打开提示地址。

## 玩法
- ← → / A D：切道；**到路口按提示方向 = 转弯**（漏转会撞墙结束）
- ↑ / W / 空格：跳；↓ / S：下滑
- **V / 屏幕 👁：切换第一/第三人称**
- 手机：滑动或用底部按钮
- 撞障碍/撞墙结束；金币 + 距离计分，记录最高分。

## 换脸
菜单或结束页「上传我的脸 / 换张脸」选图即贴脸，自动记住（localStorage）。第三人称头部前后两面都显示你的脸；第一人称为沉浸视角不显示模型。

## 测试
\`\`\`bash
npm test
\`\`\`

## 后续扩展点
角色程序化生成（`src/player.js`），可整块换成导入的 .glb；坡道/滑索/道具/音效见设计文档。
```

- [ ] **Step 5: 提交**

```bash
git add README.md
git commit -m "docs(v2): README 更新(第一人称/转弯/视角)+真机验证通过

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review（对照 v2 spec 的覆盖)

- **可切换视角**:camera.js 两套位姿(Task 3)+ game.toggleView + player.setVisible(Task 8)+ V键/👁按钮(Task 7)。脸前后双面(Task 4)。✓
- **真路口 90°转弯**:util 朝向/段/坐标(Task 1)→ track 段链接/转弯区/封墙(Task 5)→ game 左右分派为切道/转弯 + 漏转撞墙结束(Task 8)。✓
- **润色-动作**:空中摆动修正、跳滑(Task 4);相机缓动/抖动(Task 3)。✓
- **润色-金币/特效**:金币 emissive+bloom(Task 2 泛光 + Task 5 材质)、拾取粒子(Task 6)、"+10"飘字(Task 7)、撞击抖动(Task 8)。✓
- **润色-神庙装饰**:柱子/墙/封墙/火把+点光(Task 5)、氛围光/雾(Task 2)、脚下软阴影(Task 6)。✓
- **库**:EffectComposer/RenderPass/UnrealBloomPass importmap+回退(Task 2)。✓
- **错误处理**:bloom 回退(Task 2)、转弯区前无障碍(Task 1 生成保证)、WebGL/上传/localStorage 沿用。✓
- **测试**:纯函数单测(Task 1)+无头真机(Task 9,含转弯成功/漏转撞墙/第一人称/换脸)。✓
- **保留**:换脸/计分/最高分/状态机沿用;world.js→track.js 重写。✓

**类型一致性抽查**:`player.getLocalBox()` 返回 `{alongHalf,latHalf,yMin,yMax}` 与 game 里 `worldHalfExtents(dir, lb.alongHalf, lb.latHalf)` 一致;`track.worldCenter(lat)` 入参=player.getLateralOffset() 标量,返回 `{x,z,dir}` 与 game/camera 一致;`track.getColliders()` 项 `{type,ref,box}`、`track.collect(c)` 用 `c.ref` 一致;hud 新方法 `showTurnPrompt/popCoin/tick/onToggleView` 在 game/main 调用处一致;`scene3d.render()` 取代 `renderer.render` 已在 game 改用。✓

**Placeholder 扫描**:Task 5 顶部 geo/mat 与 `once()` 单例有重复声明——已在该 Task 的"实现说明"里明确**以底部 once() 为准、删除顶部与 makeItemMesh 重复者**,并给出保留清单,非含糊占位。其余无 TBD/TODO。✓

**已知风险(留给真机验证兜底)**:转弯快照后相机缓动扫过 90°(非瞬移已由 rig lerp 保证);段地面在转角处可能有小缝(靠墙+雾遮蔽,Task 9 截图确认);`getColliders` 每帧分配(沿用 v1,可接受)。

# 神庙逃亡 Lite Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 在浏览器里做一个 Three.js 真 3D 三跑道无尽跑酷(神庙逃亡风格),角色脸可由玩家上传图片替换。

**Architecture:** 纯前端静态站点。`index.html` 用 importmap 引入 Three.js,DOM 覆盖层做 UI/HUD。`src/` 下每个模块单一职责:`util`(纯函数,可单测)、`scene`(渲染环境)、`player`(程序化小人+换脸)、`world`(赛道/障碍/金币的生成与回收)、`input`(键鼠/触摸/按钮)、`hud`(DOM UI)、`faceEditor`(上传+localStorage)、`game`(状态机+主循环+碰撞)、`main`(装配)。

**Tech Stack:** Three.js r160 (CDN importmap),原生 ES Modules,CanvasTexture 程序化贴图,Node `--test` 跑纯函数单测。

## Global Constraints

- Three.js 固定版本 `three@0.160.0`,通过 `<script type="importmap">` 从 `https://unpkg.com/three@0.160.0/build/three.module.js` 引入;所有脚本是原生 ES Module,必须经 http(本地服务器)访问,不能用 `file://` 直接打开。
- 所有源码放 `src/`,均为 ES Module。`src/util.js` **不得** import three、也不得碰 DOM,保持纯函数可单测。
- 坐标约定:前方 = **-Z**;玩家固定在 `z=0`、脸朝 **+Z(朝相机)**;世界物体向 **+Z** 滚动;`z>14` 回收;向 `z=-200` 方向补生成。
- 跑道:`LANES=[-1,0,1]`,`LANE_WIDTH=2`,`laneToX(lane)=lane*2`。
- 脸贴图放在头部 **+Z 面**(朝相机那面),保证跑动中与菜单里都能看见上传的脸。
- 持久化键:`localStorage['templeRun.face']` 存脸图 DataURL;`localStorage['templeRun.best']` 存最高分。
- UI 文案用中文。
- 每个 Task 结束都提交一次 git。提交信息结尾加 `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`。

---

### Task 1: 纯函数工具 + 单元测试 (TDD)

**Files:**
- Create: `package.json`
- Create: `src/util.js`
- Test: `tests/util.test.js`

**Interfaces:**
- Consumes: 无。
- Produces:
  - `LANE_WIDTH = 2`,`LANES = [-1, 0, 1]`,`CHUNK_LENGTH = 30`(导出常量)
  - `mulberry32(seed:number) -> () => number`(返回 [0,1) 的确定性随机函数)
  - `laneToX(lane:number, laneWidth=LANE_WIDTH) -> number`
  - `aabbIntersect(a, b) -> boolean`,a/b 形如 `{minX,maxX,minY,maxY,minZ,maxZ}`
  - `generateChunk(index:number) -> { index:number, items: Array<{type:'jump'|'slide'|'coin', lane:-1|0|1, zOffset:number}> }`,其中 `zOffset ∈ [0, CHUNK_LENGTH)`,同一 zOffset 上 `jump/slide` 障碍永不占满 3 条道。

- [ ] **Step 1: 写 package.json**

```json
{
  "name": "temple-run",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "scripts": {
    "test": "node --test"
  }
}
```

- [ ] **Step 2: 写失败的测试 `tests/util.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  LANE_WIDTH, CHUNK_LENGTH,
  laneToX, aabbIntersect, mulberry32, generateChunk,
} from '../src/util.js';

test('laneToX maps lanes to world X', () => {
  assert.equal(laneToX(-1), -LANE_WIDTH);
  assert.equal(laneToX(0), 0);
  assert.equal(laneToX(1), LANE_WIDTH);
});

test('aabbIntersect detects overlap and separation', () => {
  const a = { minX: 0, maxX: 1, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
  const b = { minX: 0.5, maxX: 2, minY: 0.5, maxY: 2, minZ: 0.5, maxZ: 2 };
  const c = { minX: 5, maxX: 6, minY: 0, maxY: 1, minZ: 0, maxZ: 1 };
  assert.equal(aabbIntersect(a, b), true);
  assert.equal(aabbIntersect(a, c), false);
});

test('mulberry32 is deterministic for a seed', () => {
  const r1 = mulberry32(42); const r2 = mulberry32(42);
  assert.equal(r1(), r2());
  assert.equal(r1(), r2());
});

test('generateChunk is deterministic per index', () => {
  assert.equal(
    JSON.stringify(generateChunk(7)),
    JSON.stringify(generateChunk(7)),
  );
});

test('first two chunks are empty warm-up runway', () => {
  assert.deepEqual(generateChunk(0).items, []);
  assert.deepEqual(generateChunk(1).items, []);
});

test('generated items are within valid lanes and z range', () => {
  for (let i = 2; i < 60; i++) {
    for (const it of generateChunk(i).items) {
      assert.ok([-1, 0, 1].includes(it.lane), `lane ${it.lane}`);
      assert.ok(it.zOffset >= 0 && it.zOffset < CHUNK_LENGTH, `z ${it.zOffset}`);
      assert.ok(['jump', 'slide', 'coin'].includes(it.type));
    }
  }
});

test('obstacles never block all three lanes at the same zOffset', () => {
  for (let i = 2; i < 100; i++) {
    const byZ = new Map();
    for (const it of generateChunk(i).items) {
      if (it.type === 'coin') continue;
      const set = byZ.get(it.zOffset) || new Set();
      set.add(it.lane); byZ.set(it.zOffset, set);
    }
    for (const [, lanes] of byZ) {
      assert.ok(lanes.size < 3, `chunk ${i} blocks all lanes`);
    }
  }
});
```

- [ ] **Step 3: 运行测试确认失败**

Run: `npm test`
Expected: FAIL —— 报 `Cannot find module '../src/util.js'` 或导出未定义。

- [ ] **Step 4: 写实现 `src/util.js`**

```js
// 纯函数工具：不依赖 DOM、不 import three，保证可单测。
export const LANE_WIDTH = 2;
export const LANES = [-1, 0, 1];
export const CHUNK_LENGTH = 30;

// 确定性伪随机数生成器（同一 seed 必得同一序列）。
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function laneToX(lane, laneWidth = LANE_WIDTH) {
  return lane * laneWidth;
}

// 轴对齐包围盒相交检测。
export function aabbIntersect(a, b) {
  return (
    a.minX <= b.maxX && a.maxX >= b.minX &&
    a.minY <= b.maxY && a.maxY >= b.minY &&
    a.minZ <= b.maxZ && a.maxZ >= b.minZ
  );
}

// 按段索引确定性生成一段赛道布局（只产数据，不碰 three）。
export function generateChunk(index) {
  if (index < 2) return { index, items: [] }; // 起步留两段空跑道
  const rng = mulberry32((index * 2654435761) >>> 0);
  const items = [];
  const rowZs = [6, 16, 26]; // 段内三排
  for (const z of rowZs) {
    if (rng() < 0.3) continue; // 偶尔整排空
    const blockCount = rng() < 0.7 ? 1 : 2; // 最多挡 2 条道
    const lanes = [-1, 0, 1];
    for (let i = lanes.length - 1; i > 0; i--) { // 确定性洗牌
      const j = Math.floor(rng() * (i + 1));
      [lanes[i], lanes[j]] = [lanes[j], lanes[i]];
    }
    const blocked = lanes.slice(0, blockCount);
    for (const lane of blocked) {
      items.push({ type: rng() < 0.5 ? 'jump' : 'slide', lane, zOffset: z });
    }
    const free = lanes.slice(blockCount);
    if (free.length && rng() < 0.8) { // 在空道上放一排金币
      const lane = free[Math.floor(rng() * free.length)];
      for (let k = 0; k < 3; k++) {
        items.push({ type: 'coin', lane, zOffset: z - 2 + k });
      }
    }
  }
  return { index, items };
}
```

- [ ] **Step 5: 运行测试确认通过**

Run: `npm test`
Expected: PASS —— 7 个测试全绿(`tests 7`, `pass 7`, `fail 0`)。

- [ ] **Step 6: 提交**

```bash
git add package.json src/util.js tests/util.test.js
git commit -m "feat: 纯函数工具(跑道/碰撞/分段生成)+单测

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: 渲染环境 + 页面骨架 (空场景能渲染)

**Files:**
- Create: `index.html`
- Create: `src/scene.js`
- Create: `src/main.js`(本任务的临时最小版,Task 9 会扩展)

**Interfaces:**
- Consumes: 无。
- Produces:
  - `createScene(canvas:HTMLCanvasElement) -> { renderer, scene, camera, resize }`
    - 相机 `position=(0,5,9)`,看向 `(0,1.5,-10)`;含半球光+方向光;天空色+雾。

- [ ] **Step 1: 写 `index.html`**

```html
<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<title>神庙逃亡 Lite</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { width: 100%; height: 100%; overflow: hidden; background: #87b9e8;
    font-family: "Segoe UI", "Microsoft YaHei", sans-serif; user-select: none; }
  #game { display: block; width: 100vw; height: 100vh; }
  .overlay { position: fixed; inset: 0; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 16px; color: #fff;
    text-shadow: 0 2px 6px rgba(0,0,0,.5); }
  .panel { background: rgba(20,16,10,.7); padding: 28px 36px; border-radius: 16px;
    text-align: center; backdrop-filter: blur(4px); }
  h1 { font-size: 40px; margin-bottom: 8px; letter-spacing: 2px; }
  button { font: inherit; font-size: 20px; padding: 10px 22px; margin: 6px;
    border: none; border-radius: 10px; background: #e0a020; color: #1a1208;
    cursor: pointer; font-weight: 700; }
  button:active { transform: translateY(1px); }
  .ghost { background: rgba(255,255,255,.18); color: #fff; }
  #hud { position: fixed; top: 12px; left: 0; right: 0; display: none;
    justify-content: center; gap: 22px; font-size: 20px; font-weight: 700;
    color: #fff; text-shadow: 0 2px 6px rgba(0,0,0,.6); pointer-events: none; }
  #controls { position: fixed; bottom: 18px; left: 0; right: 0; display: none;
    justify-content: center; gap: 14px; }
  #controls button { width: 64px; height: 64px; font-size: 26px; border-radius: 50%;
    background: rgba(255,255,255,.22); color: #fff; }
  .hint { font-size: 14px; opacity: .85; margin-top: 6px; }
</style>
<script type="importmap">
{ "imports": { "three": "https://unpkg.com/three@0.160.0/build/three.module.js" } }
</script>
</head>
<body>
  <canvas id="game"></canvas>

  <div id="hud">
    <span>分数 <b id="score">0</b></span>
    <span>金币 <b id="coins">0</b></span>
    <span>距离 <b id="distance">0</b></span>
    <span>最高 <b id="best">0</b></span>
  </div>

  <div id="menu" class="overlay">
    <div class="panel">
      <h1>神庙逃亡 Lite</h1>
      <p>左右切道 · 上跳 · 下滑,别撞上障碍!</p>
      <div>
        <button id="startBtn">开始</button>
        <button id="uploadBtn" class="ghost">上传我的脸</button>
      </div>
      <p class="hint">键盘 ←→ / A D 切道,↑/W/空格 跳,↓/S 滑;手机可滑动或用底部按钮。</p>
      <p class="hint">历史最高:<b id="bestMenu">0</b></p>
    </div>
  </div>

  <div id="gameover" class="overlay" style="display:none">
    <div class="panel">
      <h1>游戏结束</h1>
      <p>本局分数 <b id="finalScore">0</b> · 金币 <b id="finalCoins">0</b></p>
      <div>
        <button id="restartBtn">再来一局</button>
        <button id="uploadBtn2" class="ghost">换张脸</button>
      </div>
    </div>
  </div>

  <div id="nowebgl" class="overlay" style="display:none">
    <div class="panel"><h1>无法运行</h1><p>你的浏览器不支持 WebGL。</p></div>
  </div>

  <div id="controls">
    <button id="btnLeft">◀</button>
    <button id="btnJump">▲</button>
    <button id="btnSlide">▼</button>
    <button id="btnRight">▶</button>
  </div>

  <input id="faceInput" type="file" accept="image/*" style="display:none" />

  <script type="module" src="./src/main.js"></script>
</body>
</html>
```

- [ ] **Step 2: 写 `src/scene.js`**

```js
import * as THREE from 'three';

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87b9e8);
  scene.fog = new THREE.Fog(0x87b9e8, 45, 95);

  const camera = new THREE.PerspectiveCamera(
    60, window.innerWidth / window.innerHeight, 0.1, 300,
  );
  camera.position.set(0, 5, 9);
  camera.lookAt(0, 1.5, -10);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x665544, 0.9);
  scene.add(hemi);
  const dir = new THREE.DirectionalLight(0xfff2d8, 1.1);
  dir.position.set(6, 14, 8);
  scene.add(dir);

  function resize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }
  window.addEventListener('resize', resize);

  return { renderer, scene, camera, resize };
}
```

- [ ] **Step 3: 写临时 `src/main.js`(最小版,仅验证渲染)**

```js
import { createScene } from './scene.js';

const canvas = document.getElementById('game');
const { renderer, scene, camera } = createScene(canvas);

// 临时占位地面,确认渲染通路正常(Task 4 会被真正的 world 取代)。
import * as THREE from 'three';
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
```

- [ ] **Step 4: 起本地服务器并验证(preview 工具)**

- 用 preview_start 在项目根起静态服务器,打开 `index.html`。
- preview_console_logs / preview_network:确认无报错、three.module.js 200 加载成功。
- preview_screenshot:应看到蓝天 + 一条向远处延伸的土黄色地面,中央菜单面板("神庙逃亡 Lite""开始")。
- 若 three CDN 加载失败:把 `three.module.js` 下载到 `vendor/three.module.js`,把 importmap 改成 `"three": "./vendor/three.module.js"`,重验。

- [ ] **Step 5: 提交**

```bash
git add index.html src/scene.js src/main.js
git commit -m "feat: 页面骨架+渲染环境,空场景可渲染

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: 程序化角色 + 跑步动画 + 默认脸

**Files:**
- Create: `src/player.js`
- Modify: `src/main.js`(临时挂上 player 验证)

**Interfaces:**
- Consumes: `laneToX` from `./util.js`。
- Produces:
  - `makeDefaultFaceTexture() -> THREE.CanvasTexture`
  - `createPlayer(scene:THREE.Scene) -> player`,player 含:
    - `update(dt:number)` —— 切道插值、跳跃/下滑、跑步动画
    - `moveLeft()`,`moveRight()`,`jump()`,`slide()`,`reset()`
    - `getBox() -> {minX,maxX,minY,maxY,minZ,maxZ}`(随状态变化的碰撞盒)
    - `setFaceTexture(tex:THREE.Texture)` —— 换脸
    - `getGroup() -> THREE.Group`

- [ ] **Step 1: 写 `src/player.js`**

```js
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
  face.position.set(0, 2.5, 0.41); group.add(face);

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
    faceMat.map = tex; faceMat.needsUpdate = true;
  }

  return { update, moveLeft, moveRight, jump, slide, reset, getBox, setFaceTexture, getGroup: () => group };
}
```

- [ ] **Step 2: 临时改 `src/main.js` 挂上 player**

把 Task 2 的 main.js 临时占位地面之后,加入 player 并在 loop 里 update。完整替换 `src/main.js` 为:

```js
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
```

- [ ] **Step 3: 验证(preview 工具)**

- preview_screenshot:看到一个戴尖帽的低多边形小人站在地面中央,**正脸朝向相机**(有眼睛+微笑),腿在小幅摆动。
- preview_eval 触发动作并截图:`document.dispatchEvent` 不行,改用 preview 按键或 `preview_eval` 调 `window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowLeft'}))`;依次测 ArrowLeft/ArrowRight(小人左右平移到相邻道)、Space(向上跳起后落回)、ArrowDown(整体压扁约 0.6 秒)。各动作后截图确认。
- preview_console_logs:无报错。

- [ ] **Step 4: 提交**

```bash
git add src/player.js src/main.js
git commit -m "feat: 程序化角色+跑/跳/滑动画+默认脸

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: 世界(地面滚动 + 障碍/金币生成与回收)

**Files:**
- Create: `src/world.js`
- Modify: `src/main.js`(临时:用 world 取代占位地面,固定速度滚动)

**Interfaces:**
- Consumes: `laneToX`, `CHUNK_LENGTH`, `generateChunk` from `./util.js`。
- Produces:
  - `createWorld(scene:THREE.Scene) -> world`,world 含:
    - `update(dt:number, speed:number)` —— 滚动地面、推进/回收物体、按需补生成
    - `getColliders() -> Array<{ type:'jump'|'slide'|'coin', ref, box }>`(box 为 AABB)
    - `collect(c)` —— 标记并移除被吃金币
    - `reset()` —— 清空并预生成起始赛道

- [ ] **Step 1: 写 `src/world.js`**

```js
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
```

- [ ] **Step 2: 临时改 `src/main.js` 用 world 验证滚动**

完整替换 `src/main.js`:

```js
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
```

- [ ] **Step 3: 验证(preview 工具)**

- preview_screenshot 间隔截两张:障碍(土色矮墩 / 灰色限高杆带两根立柱)和金色金币从远处沿跑道向小人迎面移动并消失;两侧有土墙形成走廊;地面纹理在滚动。
- 确认远处不断有新障碍出现(不会跑空),金币在自转。
- 若地面纹理滚动方向看起来"倒退",把 `makeGround().scroll` 里 `tex.offset.y -= ...` 的符号改为 `+=`。
- preview_console_logs:无报错。

- [ ] **Step 4: 提交**

```bash
git add src/world.js src/main.js
git commit -m "feat: 世界滚动+障碍/金币程序化生成与回收

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: 统一输入(键盘 + 触摸滑动)

**Files:**
- Create: `src/input.js`

**Interfaces:**
- Consumes: 无。
- Produces:
  - `createInput(handlers:{left,right,jump,slide}) -> { dispose() }`
    - 监听键盘(←→↑↓ / WASD / Space)与触摸滑动(水平→left/right,垂直→jump/slide),触发对应 handler。

- [ ] **Step 1: 写 `src/input.js`**

```js
export function createInput(handlers) {
  const onKey = (e) => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': handlers.left(); break;
      case 'ArrowRight': case 'KeyD': handlers.right(); break;
      case 'ArrowUp': case 'KeyW': case 'Space': handlers.jump(); break;
      case 'ArrowDown': case 'KeyS': handlers.slide(); break;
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

- [ ] **Step 2: 验证(轻量,在浏览器控制台)**

本模块在 Task 6 集成后随整体验证。此处用 preview_eval 快速自检:在页面 eval

```js
window.__hits = [];
const { createInput } = await import('./src/input.js');
createInput({ left:()=>__hits.push('L'), right:()=>__hits.push('R'), jump:()=>__hits.push('J'), slide:()=>__hits.push('S') });
window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowLeft'}));
window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}));
__hits.join('');
```

Expected: 返回 `"LJ"`。

- [ ] **Step 3: 提交**

```bash
git add src/input.js
git commit -m "feat: 统一输入(键盘+触摸滑动)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: HUD(DOM UI 控制)

**Files:**
- Create: `src/hud.js`

**Interfaces:**
- Consumes: `index.html` 中的 DOM 元素 id(已在 Task 2 建好)。
- Produces:
  - `createHud() -> hud`,hud 含:
    - `setScore(v)`,`setCoins(v)`,`setDistance(v)`,`setBest(v)`
    - `showMenu()`,`showPlaying()`,`showGameOver(score, coins)`
    - `onStart(cb)`,`onRestart(cb)`,`onUploadFace(cb:(file:File)=>void)`,`onControl({left,right,jump,slide})`

- [ ] **Step 1: 写 `src/hud.js`**

```js
export function createHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    score: $('score'), coins: $('coins'), distance: $('distance'),
    best: $('best'), bestMenu: $('bestMenu'),
    menu: $('menu'), gameover: $('gameover'), hud: $('hud'), controls: $('controls'),
    finalScore: $('finalScore'), finalCoins: $('finalCoins'), file: $('faceInput'),
  };

  const setScore = (v) => { el.score.textContent = v; };
  const setCoins = (v) => { el.coins.textContent = v; };
  const setDistance = (v) => { el.distance.textContent = v; };
  const setBest = (v) => { el.best.textContent = v; el.bestMenu.textContent = v; };

  const showMenu = () => {
    el.menu.style.display = 'flex'; el.gameover.style.display = 'none';
    el.hud.style.display = 'none'; el.controls.style.display = 'none';
  };
  const showPlaying = () => {
    el.menu.style.display = 'none'; el.gameover.style.display = 'none';
    el.hud.style.display = 'flex'; el.controls.style.display = 'flex';
  };
  const showGameOver = (score, coins) => {
    el.gameover.style.display = 'flex'; el.hud.style.display = 'none';
    el.controls.style.display = 'none';
    el.finalScore.textContent = score; el.finalCoins.textContent = coins;
  };

  const onStart = (cb) => $('startBtn').addEventListener('click', cb);
  const onRestart = (cb) => $('restartBtn').addEventListener('click', cb);
  const onUploadFace = (cb) => {
    for (const id of ['uploadBtn', 'uploadBtn2']) $(id).addEventListener('click', () => el.file.click());
    el.file.addEventListener('change', (e) => {
      if (e.target.files[0]) cb(e.target.files[0]);
      e.target.value = '';
    });
  };
  const onControl = (h) => {
    $('btnLeft').addEventListener('click', h.left);
    $('btnRight').addEventListener('click', h.right);
    $('btnJump').addEventListener('click', h.jump);
    $('btnSlide').addEventListener('click', h.slide);
  };

  return { setScore, setCoins, setDistance, setBest, showMenu, showPlaying, showGameOver, onStart, onRestart, onUploadFace, onControl };
}
```

- [ ] **Step 2: 验证**

随 Task 7 集成验证(HUD 单独无可视行为)。

- [ ] **Step 3: 提交**

```bash
git add src/hud.js
git commit -m "feat: HUD DOM UI 控制

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 7: 游戏循环 + 状态机 + 碰撞 + 计分(整合可玩)

**Files:**
- Create: `src/game.js`
- Modify: `src/main.js`(改为正式装配:scene+player+world+input+hud+game)

**Interfaces:**
- Consumes: `aabbIntersect` from `./util.js`;`player.getBox/update/reset/move*/jump/slide`;`world.update/getColliders/collect/reset`;`hud.*`。
- Produces:
  - `createGame({ scene3d, player, world, hud }) -> game`,game 含:
    - `start()` —— 重置并进入 playing
    - `startLoop()` —— 启动 requestAnimationFrame 主循环
    - `input() -> {left,right,jump,slide}` —— 仅在 playing 时透传到 player
    - `get state()` —— 'menu' | 'playing' | 'over'

- [ ] **Step 1: 写 `src/game.js`**

```js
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
      world.update(dt, speed);
      player.update(dt);

      const pbox = player.getBox();
      for (const c of world.getColliders()) {
        if (!aabbIntersect(pbox, c.box)) continue;
        if (c.type === 'coin') { coins += 1; score += 10; world.collect(c); hud.setCoins(coins); }
        else { over(); break; }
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
```

- [ ] **Step 2: 写正式 `src/main.js`(完整装配)**

```js
import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { createWorld } from './world.js';
import { createGame } from './game.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';

const canvas = document.getElementById('game');

if (!window.WebGLRenderingContext) {
  document.getElementById('nowebgl').style.display = 'flex';
} else {
  const scene3d = createScene(canvas);
  const player = createPlayer(scene3d.scene);
  const world = createWorld(scene3d.scene);
  const hud = createHud();
  const game = createGame({ scene3d, player, world, hud });

  const handlers = game.input();
  createInput(handlers);
  hud.onControl(handlers);
  hud.onStart(() => game.start());
  hud.onRestart(() => game.start());

  hud.showMenu();
  game.startLoop();
}
```

> 注:换脸接线在 Task 8 加入(本步先不接 faceEditor,菜单里的"上传我的脸"按钮 Task 8 才生效)。

- [ ] **Step 3: 验证(preview 工具,完整试玩)**

- 加载页面 → 菜单可见,小人站立正脸朝相机。
- preview_click "开始" → 进入游戏,HUD 显示分数/金币/距离在增长,障碍/金币迎面而来。
- preview_eval 模拟操作:`window.dispatchEvent(new KeyboardEvent('keydown',{code:'ArrowLeft'}))` 等,验证切道/跳/滑能躲开对应障碍(跳过矮墩、滑过限高杆)。
- 故意撞障碍(连续不动直到撞上)→ 出现"游戏结束"面板,显示本局分数/金币;"最高"被刷新。
- preview_click "再来一局" → 重新开始,赛道/分数重置。
- preview_console_logs:全程无报错。
- preview_screenshot 存一张游戏中画面。

- [ ] **Step 4: 提交**

```bash
git add src/game.js src/main.js
git commit -m "feat: 主循环+状态机+碰撞+计分,整体可玩

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 8: 换脸(上传图片 + localStorage 持久化)

**Files:**
- Create: `src/faceEditor.js`
- Modify: `src/main.js`(接线:上传按钮 → 换脸;启动时恢复)

**Interfaces:**
- Consumes: `THREE`(`three`);`player.setFaceTexture`。
- Produces:
  - `createFaceEditor(applyTexture:(tex:THREE.Texture)=>void) -> { loadFromStorage(), handleFile(file:File) }`
    - `handleFile`:校验是图片且 ≤5MB → 读为 DataURL → 生成纹理 → applyTexture → 存 localStorage
    - `loadFromStorage`:若存过则恢复

- [ ] **Step 1: 写 `src/faceEditor.js`**

```js
import * as THREE from 'three';

const FACE_KEY = 'templeRun.face';

export function createFaceEditor(applyTexture) {
  function fromDataURL(dataURL) {
    const img = new Image();
    img.onload = () => {
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      applyTexture(tex);
    };
    img.onerror = () => console.warn('[faceEditor] 脸图解码失败');
    img.src = dataURL;
  }

  function loadFromStorage() {
    let d = null;
    try { d = localStorage.getItem(FACE_KEY); } catch {}
    if (d) fromDataURL(d);
  }

  function handleFile(file) {
    if (!file || !file.type.startsWith('image/')) { alert('请选择图片文件'); return; }
    if (file.size > 5 * 1024 * 1024) { alert('图片太大,请选 5MB 以内的'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const d = reader.result;
      fromDataURL(d);
      try { localStorage.setItem(FACE_KEY, d); } catch {}
    };
    reader.onerror = () => alert('读取图片失败,请换一张');
    reader.readAsDataURL(file);
  }

  return { loadFromStorage, handleFile };
}
```

- [ ] **Step 2: 在 `src/main.js` 接线 faceEditor**

在 `else {` 块内,`import` 之外的装配中加入(放在创建 player 之后、`hud.showMenu()` 之前)。完整替换 `src/main.js` 为:

```js
import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { createWorld } from './world.js';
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
  const world = createWorld(scene3d.scene);
  const hud = createHud();
  const game = createGame({ scene3d, player, world, hud });

  const faceEditor = createFaceEditor((tex) => player.setFaceTexture(tex));
  faceEditor.loadFromStorage();

  const handlers = game.input();
  createInput(handlers);
  hud.onControl(handlers);
  hud.onStart(() => game.start());
  hud.onRestart(() => game.start());
  hud.onUploadFace((file) => faceEditor.handleFile(file));

  hud.showMenu();
  game.startLoop();
}
```

- [ ] **Step 3: 验证(preview 工具)**

- 准备一张测试图片(可用 preview_eval 在页面构造一个彩色 canvas 转 blob 后塞进 `#faceInput`,或用 preview_fill 上传文件能力):触发 `#faceInput` 的 change,选一张明显图案的图。
- 截图:小人脸部贴图变成上传的图(替换默认表情)。
- preview_eval 读 `localStorage.getItem('templeRun.face')` 应非空。
- 刷新页面(preview_eval `location.reload()`)后截图:脸仍是上传的那张(从 localStorage 恢复)。
- 负向:用 eval 模拟把一个非图片文件塞入并触发 change → 弹出"请选择图片文件",脸不变。
- preview_console_logs:无报错。

- [ ] **Step 4: 提交**

```bash
git add src/faceEditor.js src/main.js
git commit -m "feat: 换脸(上传图片+localStorage 持久化)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 9: 收尾(自适应、容错、最终验证 + README)

**Files:**
- Modify: `src/main.js`(窗口 resize 接 `scene3d.resize`,已在 scene 内部监听——此处确认无重复;补 try/catch 兜底)
- Create: `README.md`

**Interfaces:**
- Consumes: 既有模块。
- Produces: `README.md`(玩法、运行方式、换脸说明、后续可换成自己的 .glb 的扩展点)。

- [ ] **Step 1: 确认窗口自适应**

`createScene` 内部已 `window.addEventListener('resize', resize)`,无需在 main 重复。用 preview_resize 切换到窄屏(手机尺寸)截图:画面不变形、底部四个圆形控制按钮可见可点。若变形,检查 `resize` 是否被调用(必要时在 main 里显式 `window.addEventListener('resize', scene3d.resize)`——但不要重复绑定)。

- [ ] **Step 2: 写 `README.md`**

```markdown
# 神庙逃亡 Lite（真 3D · 可换脸）

浏览器里的 Three.js 三跑道无尽跑酷。角色的脸可以换成你上传的任意图片。

## 运行
因为用了 ES Module + importmap，必须经本地服务器打开（不能直接双击 html）：

\`\`\`bash
# 任选其一，在项目根目录执行
npx serve .
# 或
python -m http.server 8000
\`\`\`
然后浏览器访问提示的地址。

## 玩法
- ← → / A D：左右切道
- ↑ / W / 空格：跳（越过矮障碍）
- ↓ / S：下滑（钻过限高杆）
- 手机：屏幕滑动，或用底部圆形按钮
- 撞到障碍即结束；吃金币 + 跑得越远分数越高，本机记录最高分。

## 换脸
菜单或结束页点「上传我的脸 / 换张脸」，选一张图片即可贴到角色脸上，自动记住（存在浏览器 localStorage）。

## 测试
\`\`\`bash
npm test
\`\`\`

## 后续扩展点
- 角色是程序化生成的（`src/player.js`），整块可替换成导入的 `.glb/.gltf`。
- 想加转弯、道具、音效，见 `docs/superpowers/specs` 设计文档的「后续可扩展」。
```

- [ ] **Step 3: 最终全量验证(preview 工具)**

- 跑 `npm test` → 全绿。
- 完整走查:菜单 → 上传脸 → 开始 → 切道/跳/滑各试 → 吃金币(金币数增) → 撞障碍 → 结束页显示分数 → 再来一局正常。
- preview_resize 桌面 + 手机两种尺寸各截图一张。
- preview_console_logs / preview_network 全程无报错、无 404。

- [ ] **Step 4: 提交**

```bash
git add README.md src/main.js
git commit -m "docs: README + 收尾自适应/容错与最终验证

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review（对照 spec 的覆盖检查)

- **真 3D / Three.js**:Task 2 渲染环境 + 全程 three。✓
- **程序化低多边形角色**:Task 3。✓
- **只换脸 / 上传图片贴脸 / localStorage 持久化**:Task 8。✓(脸放头部 +Z 面,跑动与菜单都可见)
- **三跑道、跳、滑、切道**:Task 3(player)+ Task 5(input)+ Task 7(整合)。✓
- **障碍(高栏跳/低杆滑)+ 金币 + 程序化分段生成/回收**:Task 1(generateChunk)+ Task 4(world)。✓
- **速度随距离递增、距离+金币计分、最高分**:Task 7。✓
- **状态机(菜单/进行/结束)+ 重开**:Task 6(hud)+ Task 7(game)。✓
- **错误处理**:WebGL 检测(Task 7/8 main)、上传校验与回退(Task 8)、localStorage 不可用 try/catch(Task 7/8)、CDN 失败回退说明(Task 2)。✓
- **测试**:纯函数单测 Task 1;其余 preview 实跑验证(渲染代码不宜单测,符合 preview 工作流)。✓
- **目录结构**:与 spec §9 一致(util/scene/game/player/world/input/faceEditor/hud/util + assets 改为程序化贴图故未单列 assets 目录,默认脸用 CanvasTexture 生成,无外部素材——与"零外部依赖"一致)。✓

**类型一致性抽查**:`player.getBox()` 返回的 `{minX..maxZ}` 与 `world.getColliders().box` 同构,供 `aabbIntersect` 使用——一致。`world.collect(c)` 接收 getColliders 产出的 `{ref,...}`,内部用 `c.ref`——一致。`hud` 方法名(setScore/setCoins/setDistance/setBest/showMenu/showPlaying/showGameOver/onStart/onRestart/onUploadFace/onControl)在 game/main 调用处一致。✓

**Placeholder 扫描**:无 TBD/TODO;地面滚动方向、resize 重复绑定两处给了"先这样、若异常则如何调"的具体可执行指令,非含糊占位。✓

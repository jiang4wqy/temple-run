# 神庙逃亡 Lite — 转弯公平化 + 道具 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 用输入缓冲 + 更早/更宽的转弯窗口让转弯公平,并加入护盾/磁铁/金币翻倍三种道具。

**Architecture:** 转弯改动集中在 `util`(常量)、`track.getTurnPrompt`(阈值)、`game`(缓冲逻辑)。道具新增纯逻辑模块 `powerups.js`(可单测),由 `util`(生成)、`track`(网格+磁铁)、`game`(吞取/护盾/磁铁/翻倍)、`hud`(状态)接入。

**Tech Stack:** 原生 ES Modules + Three.js r160 + WebAudio;Node `--test` 纯函数单测;无头 Chromium 真机验证。

## 并行说明(用户要求多线程)
- **Task 1 / 2 / 3 文件互不相交**(`util.js`+`tests/util.test.js` / `powerups.js`+`tests/powerups.test.js` / `audio.js`),可并行实现。
- **Task 4(track,依赖 Task 1)→ Task 5(集成,依赖 1-4)→ Task 6(验证)** 串行。
- 并行实现时由控制器统一提交,避免 git index 竞争。

## Global Constraints

- ES Module,import 置顶。`util.js`、`powerups.js` 不依赖 DOM/three(纯函数,可单测)。
- 转弯:`TURN_ZONE=18`;`getTurnPrompt` 阈值 `SEG_LEN - TURN_ZONE - 12`(=30);`getTurnState().inZone` 仍为 `distAlong >= SEG_LEN - TURN_ZONE`(=42)且 `<= SEG_LEN+2`。
- 道具类型固定:`sub ∈ {'shield','magnet','double'}`;时长 护盾 8s、磁铁 6s、翻倍 8s;护盾化解障碍后无敌 1.2s。
- 翻倍:吃金币 `score += isDouble() ? 20 : 10`(金币计数仍 +1)。
- 道具配色:护盾 `0x3aa0ff`、磁铁 `0xff4466`、翻倍 `0xffcc33`;HUD 图标 护盾 🛡️、磁铁 🧲、翻倍 ✨。
- 磁铁半径 `R=7`,拉取速度 `14*dt`。
- 持久化键沿用;UI 中文。每个 Task 末提交,提交信息结尾加 `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`。

---

### Task 1: util.js —— 转弯常量 + generateSegment 产道具 (TDD)

**Files:**
- Modify: `src/util.js`
- Modify: `tests/util.test.js`

**Interfaces:**
- Produces: `TURN_ZONE` 改为 18;`generateSegment(index)` 的 items 可含 `{type:'power', sub:'shield'|'magnet'|'double', lane, fwd}`。

- [ ] **Step 1: 改 `tests/util.test.js`(更新既有断言 + 加新用例)**

把既有用例 `'generated items are valid and turn segments keep the turn zone clear'` 里两处改掉:
- `assert.ok(['jump', 'slide', 'coin'].includes(it.type));` → `assert.ok(['jump', 'slide', 'coin', 'power'].includes(it.type));`
- `if (it.type !== 'coin') {` → `if (it.type !== 'coin' && it.type !== 'power') {`

并在文件末尾追加:

```js
test('TURN_ZONE is 18', () => {
  assert.equal(TURN_ZONE, 18);
});

test('generateSegment can spawn power-ups with valid sub/lane/fwd', () => {
  let found = 0;
  for (let i = 2; i < 200; i++) {
    const seg = generateSegment(i);
    const limit = seg.turn === 'straight' ? SEG_LEN - 4 : SEG_LEN - TURN_ZONE - 4;
    for (const it of seg.items) {
      if (it.type !== 'power') continue;
      found++;
      assert.ok(['shield', 'magnet', 'double'].includes(it.sub), `bad sub ${it.sub}`);
      assert.ok([-1, 0, 1].includes(it.lane));
      assert.ok(it.fwd >= 0 && it.fwd <= limit, `power fwd ${it.fwd} > ${limit}`);
    }
  }
  assert.ok(found > 5, `expected several power-ups across 198 segments, got ${found}`);
});

test('generateSegment power spawn is deterministic', () => {
  const a = JSON.stringify(generateSegment(15));
  const b = JSON.stringify(generateSegment(15));
  assert.equal(a, b);
});
```

(注:`TURN_ZONE`、`SEG_LEN`、`generateSegment` 已在文件顶部 import。)

- [ ] **Step 2: 运行确认失败**

Run: `npm test`
Expected: FAIL —— `TURN_ZONE is 18` 失败(当前 14),且 power 用例失败(尚未产 power)。

- [ ] **Step 3: 改 `src/util.js`**

1. 把 `export const TURN_ZONE = 14;` 改为 `export const TURN_ZONE = 18;`
2. 在 `generateSegment` 的 `for (let fwd = 10; ...)` 障碍循环**之后**、`return { index, turn, items };` **之前**,插入道具生成:

```js
  // 偶尔在空间内刷一个道具(非转弯区)
  if (rng() < 0.25) {
    const subs = ['shield', 'magnet', 'double'];
    const sub = subs[Math.floor(rng() * subs.length)];
    const lane = [-1, 0, 1][Math.floor(rng() * 3)];
    const pfwd = 12 + Math.floor(rng() * Math.max(1, limit - 12));
    items.push({ type: 'power', sub, lane, fwd: pfwd });
  }
```

(`limit` 即该函数内已定义的障碍上限:转弯段 `SEG_LEN - TURN_ZONE - 4`,直道段 `SEG_LEN - 4`。)

- [ ] **Step 4: 运行确认通过**

Run: `npm test`
Expected: PASS —— 既有用例 + 新 3 个(TURN_ZONE=18、power 生成、确定性)全绿。

- [ ] **Step 5: 提交**(并行模式下由控制器提交)

```bash
git add src/util.js tests/util.test.js
git commit -m "feat: 转弯区加宽(TURN_ZONE 18)+生成器偶发道具

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: powerups.js —— 道具计时/状态 (TDD)

**Files:**
- Create: `src/powerups.js`
- Test: `tests/powerups.test.js`

**Interfaces:**
- Produces: `createPowerups() -> { activate(sub), update(dt), isMagnet(), isDouble(), hasShield(), consumeShield()->bool, startInvincible(s), invincible()->bool, getActive()->[{sub,remain,total}], reset() }`

- [ ] **Step 1: 写失败测试 `tests/powerups.test.js`**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPowerups } from '../src/powerups.js';

test('activate sets timed flags; update expires them', () => {
  const p = createPowerups();
  p.activate('magnet'); p.activate('double');
  assert.equal(p.isMagnet(), true);
  assert.equal(p.isDouble(), true);
  p.update(5.9);
  assert.equal(p.isMagnet(), true);
  p.update(0.2); // magnet 6s expired
  assert.equal(p.isMagnet(), false);
  assert.equal(p.isDouble(), true); // double 8s still on
  p.update(2.0);
  assert.equal(p.isDouble(), false);
});

test('shield: hasShield then consumeShield once', () => {
  const p = createPowerups();
  assert.equal(p.hasShield(), false);
  p.activate('shield');
  assert.equal(p.hasShield(), true);
  assert.equal(p.consumeShield(), true);
  assert.equal(p.hasShield(), false);
  assert.equal(p.consumeShield(), false);
});

test('shield expires by time if unused', () => {
  const p = createPowerups();
  p.activate('shield');
  p.update(8.1);
  assert.equal(p.hasShield(), false);
});

test('invincible window ticks down', () => {
  const p = createPowerups();
  assert.equal(p.invincible(), false);
  p.startInvincible(1.0);
  assert.equal(p.invincible(), true);
  p.update(1.1);
  assert.equal(p.invincible(), false);
});

test('getActive lists active power-ups; reset clears all', () => {
  const p = createPowerups();
  p.activate('shield'); p.activate('magnet');
  const subs = p.getActive().map((x) => x.sub).sort();
  assert.deepEqual(subs, ['magnet', 'shield']);
  p.reset();
  assert.deepEqual(p.getActive(), []);
  assert.equal(p.hasShield(), false);
});
```

- [ ] **Step 2: 运行确认失败**

Run: `npm test`
Expected: FAIL —— `Cannot find module '../src/powerups.js'`。

- [ ] **Step 3: 写 `src/powerups.js`**

```js
const DUR = { shield: 8, magnet: 6, double: 8 };

export function createPowerups() {
  let shield = false;
  const timers = { shield: 0, magnet: 0, double: 0 };
  let invinc = 0;

  function activate(sub) {
    if (sub === 'shield') { shield = true; timers.shield = DUR.shield; }
    else if (sub === 'magnet') { timers.magnet = DUR.magnet; }
    else if (sub === 'double') { timers.double = DUR.double; }
  }
  function update(dt) {
    for (const k of ['shield', 'magnet', 'double']) {
      if (timers[k] > 0) {
        timers[k] -= dt;
        if (timers[k] <= 0) { timers[k] = 0; if (k === 'shield') shield = false; }
      }
    }
    if (invinc > 0) { invinc -= dt; if (invinc < 0) invinc = 0; }
  }
  function isMagnet() { return timers.magnet > 0; }
  function isDouble() { return timers.double > 0; }
  function hasShield() { return shield; }
  function consumeShield() { const had = shield; shield = false; timers.shield = 0; return had; }
  function startInvincible(s) { invinc = Math.max(invinc, s); }
  function invincible() { return invinc > 0; }
  function getActive() {
    const out = [];
    if (shield) out.push({ sub: 'shield', remain: timers.shield, total: DUR.shield });
    if (timers.magnet > 0) out.push({ sub: 'magnet', remain: timers.magnet, total: DUR.magnet });
    if (timers.double > 0) out.push({ sub: 'double', remain: timers.double, total: DUR.double });
    return out;
  }
  function reset() { shield = false; timers.shield = 0; timers.magnet = 0; timers.double = 0; invinc = 0; }

  return { activate, update, isMagnet, isDouble, hasShield, consumeShield, startInvincible, invincible, getActive, reset };
}
```

- [ ] **Step 4: 运行确认通过**

Run: `npm test`
Expected: PASS —— powerups 5 个用例全绿(util 用例不受影响)。

- [ ] **Step 5: 提交**(并行模式下由控制器提交)

```bash
git add src/powerups.js tests/powerups.test.js
git commit -m "feat: powerups 道具计时/状态模块+单测

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 3: audio.js —— 'power' 拾取音效

**Files:**
- Modify: `src/audio.js`(在 `sfx` 的 switch 里加一个 case)

**Interfaces:**
- Produces: `audio.sfx('power')` 播放一个上扬"得道具"音。

- [ ] **Step 1: 改 `src/audio.js` 的 `sfx` switch**

在 `case 'crash': ... break;` 之后、`default:` 之前,加入:

```js
        case 'power': tone({ type: 'square', f0: 520, f1: 1100, dur: 0.2, gain: 0.22 }); break;
```

- [ ] **Step 2: 静态校验**

Run: `node --check src/audio.js`
Expected: 无语法错误。确认 `sfx` 现支持 `'power'`。

- [ ] **Step 3: 提交**(并行模式下由控制器提交)

```bash
git add src/audio.js
git commit -m "feat(audio): 加 power 道具拾取音效

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 4: track.js —— 道具网格 + collider 带 sub + magnet 拉取

**Files:**
- Modify: `src/track.js`

**Interfaces:**
- Consumes: `generateSegment` 现产 `{type:'power', sub, lane, fwd}`(Task 1)。
- Produces: `createTrack` 返回新增 `magnet(px, pz, dt)`;`getColliders()` 项含 `sub`(道具的 `sub`,其余为 `undefined`)。

- [ ] **Step 1: 道具几何/材质 + makeItemMesh 支持 power**

在文件底部 `once()` 工具区加(与 `JUMP_GEO` 等并列):

```js
function POWER_GEO() { return once('powg', () => new THREE.OctahedronGeometry(0.5)); }
function POWER_MAT(sub) {
  const colors = { shield: 0x3aa0ff, magnet: 0xff4466, double: 0xffcc33 };
  const c = colors[sub] || 0xffffff;
  return once('powm_' + sub, () => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.4, roughness: 0.4 }));
}
```

把 `makeItemMesh` 的签名与 coin 分支改为支持 power —— 整份替换 `makeItemMesh`:

```js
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
```

- [ ] **Step 2: buildSegment 里实例化 power 并带 sub**

把 `buildSegment` 内 items 循环里这两行:

```js
      const made = makeItemMesh(it.type);
```
改为:
```js
      const made = makeItemMesh(it.type, it.sub);
```

并把紧随其后的 `items.push({ ... })` 改为带 `sub`:

```js
      items.push({ type: it.type, sub: it.sub, dir, cx: w.x, cz: w.z, yCenter: made.yCenter, half: made.half, mesh: made.mesh });
```

- [ ] **Step 3: getColliders 暴露 sub**

把 `getColliders` 里 `out.push({ type: it.type, ref: it, box: ... })` 改为:

```js
        out.push({ type: it.type, sub: it.sub, ref: it, box: makeBox(it.cx, it.cz, it.yCenter - it.half.y, it.yCenter + it.half.y, he.hx, he.hz) });
```

- [ ] **Step 4: 加 magnet 方法并导出**

在 `reset()` 定义之后、`reset();`(初始化调用)之前加:

```js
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
```

把 return 行加上 `magnet`:

```js
  return { advance, turn, getTurnState, getTurnPrompt, worldCenter, getColliders, collect, reset, magnet };
```

- [ ] **Step 5: 转向提示提前(getTurnPrompt 阈值 -8 → -12)**

把 `getTurnPrompt` 函数里:
```js
    if (seg.turn !== 'straight' && distAlong >= SEG_LEN - TURN_ZONE - 8) return seg.turn;
```
改为:
```js
    if (seg.turn !== 'straight' && distAlong >= SEG_LEN - TURN_ZONE - 12) return seg.turn;
```

- [ ] **Step 6: 静态校验**

Run: `node --check src/track.js`
Expected: 无语法错误。确认 `makeItemMesh` 支持 `'power'`、`getColliders` 含 `sub`、返回含 `magnet`、`getTurnPrompt` 阈值已是 `-12`。

- [ ] **Step 7: 提交**

```bash
git add src/track.js
git commit -m "feat(track): 道具发光图标 + collider 带 sub + 磁铁拉取 + 转向提示提前

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 5: 集成 —— game/main/hud/index(缓冲转弯 + 道具分流 + 磁铁 + 翻倍 + HUD)

**Files:**
- Modify: `src/game.js`(整份改写)
- Modify: `src/main.js`(整份改写,装配 powerups + 测试句柄)
- Modify: `src/hud.js`(加 `setPowerups`;菜单/结束清空)
- Modify: `index.html`(加 `#powerups`)

**Interfaces:**
- Consumes: `createPowerups`(Task 2);`track.getTurnPrompt/getTurnState/turn/magnet/getColliders`(c 带 `type/sub`);`audio.sfx('power')`(Task 3)。
- Produces: `createGame({scene3d, player, track, camera, hud, effects, audio, powerups})`。

- [ ] **Step 1: `index.html` —— 加道具状态条**

在 `#hud` 那个 div 之后(`#turnPrompt` 之前)加:

```html
  <div id="powerups" style="position:fixed;top:46px;left:0;right:0;display:none;
       justify-content:center;gap:14px;font-size:22px;font-weight:800;color:#ffe066;
       text-shadow:0 2px 6px rgba(0,0,0,.6);pointer-events:none;"></div>
```

- [ ] **Step 2: `src/hud.js` —— 加 setPowerups + 菜单/结束清空**

在 `el` 对象里加 `powerups: $('powerups'),`。在 `setMuteIcon` 定义之后加:

```js
  const POW_ICON = { shield: '🛡️', magnet: '🧲', double: '✨' };
  const setPowerups = (list) => {
    el.powerups.style.display = list.length ? 'flex' : 'none';
    el.powerups.innerHTML = list.map((p) => `<span>${POW_ICON[p.sub] || '?'}${Math.ceil(p.remain)}</span>`).join('');
  };
```

在 `showMenu`/`showGameOver` 里各加一行清空(放在各自函数体内):
- `showMenu` 体内加:`el.powerups.style.display = 'none';`
- `showGameOver` 体内加:`el.powerups.style.display = 'none';`

把 return 行末尾加上 `setPowerups`:

```js
  return { setScore, setCoins, setDistance, setBest, showMenu, showPlaying, showGameOver, showTurnPrompt, popCoin, tick, onStart, onRestart, onToggleView, onUploadFace, onControl, onToggleMute, setMuteIcon, setPowerups };
```

- [ ] **Step 3: 整份改写 `src/game.js`**

```js
import { aabbIntersect, worldHalfExtents, yawForDir } from './util.js';

const BEST_KEY = 'templeRun.best';

export function createGame({ scene3d, player, track, camera, hud, effects, audio, powerups }) {
  let state = 'menu';
  let score = 0, coins = 0, distance = 0, speed = 16, last = 0;
  let viewMode = 'third';
  let pendingTurn = null;

  let best = 0;
  try { best = Number(localStorage.getItem(BEST_KEY)) || 0; } catch { best = 0; }
  hud.setBest(best);

  function start() {
    state = 'playing';
    score = 0; coins = 0; distance = 0; speed = 16; viewMode = 'third'; pendingTurn = null;
    player.reset(); track.reset(); powerups.reset(); player.setVisible(true);
    hud.setScore(0); hud.setCoins(0); hud.setDistance(0); hud.setPowerups([]);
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

  function tryBufferedTurn() {
    if (!pendingTurn) return;
    const ts = track.getTurnState();
    if (ts.inZone && ts.dir === pendingTurn) {
      if (track.turn(pendingTurn)) { player.centerLane(); audio.sfx('turn'); }
      pendingTurn = null;
    } else if (track.getTurnPrompt() !== pendingTurn) {
      pendingTurn = null;
    }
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
        tryBufferedTurn();
        const { box } = placePlayer();
        for (const c of track.getColliders()) {
          if (!aabbIntersect(box, c.box)) continue;
          if (c.type === 'coin') {
            coins += 1; score += powerups.isDouble() ? 20 : 10;
            track.collect(c); hud.setCoins(coins); hud.popCoin();
            effects.coinPickup(c.box.minX, 1.2, c.box.minZ); audio.sfx('coin');
          } else if (c.type === 'power') {
            powerups.activate(c.sub); track.collect(c);
            effects.coinPickup(c.box.minX, 1.3, c.box.minZ); audio.sfx('power');
          } else { // 'jump' | 'slide' | 'wall' —— 致命,除非无敌/护盾
            if (powerups.invincible()) continue;
            if (powerups.hasShield()) {
              powerups.consumeShield(); audio.sfx('power');
              if (c.type === 'wall') {
                const ts = track.getTurnState();
                if (ts.inZone) { track.turn(ts.dir); player.centerLane(); audio.sfx('turn'); }
                else powerups.startInvincible(1.2);
                break;
              } else { powerups.startInvincible(1.2); }
            } else { over(); break; }
          }
        }
      }
      if (powerups.isMagnet()) { const wm = track.worldCenter(player.getLateralOffset()); track.magnet(wm.x, wm.z, dt); }
      powerups.update(dt);
      score += speed * dt * 0.1;
      hud.setScore(Math.floor(score));
      hud.setDistance(Math.floor(distance));
      hud.showTurnPrompt(track.getTurnPrompt());
      hud.setPowerups(powerups.getActive());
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
        if (track.getTurnPrompt() === 'left') pendingTurn = 'left';
        else player.moveLeft();
      },
      right: () => {
        if (state !== 'playing') return;
        if (track.getTurnPrompt() === 'right') pendingTurn = 'right';
        else player.moveRight();
      },
      jump: () => { if (state === 'playing' && player.jump()) audio.sfx('jump'); },
      slide: () => { if (state === 'playing' && player.slide()) audio.sfx('slide'); },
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
```

- [ ] **Step 4: 整份改写 `src/main.js`**

```js
import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { createTrack } from './track.js';
import { createCameraRig } from './camera.js';
import { createEffects } from './effects.js';
import { createAudio } from './audio.js';
import { createPowerups } from './powerups.js';
import { createGame } from './game.js';
import { createInput } from './input.js';
import { createHud } from './hud.js';
import { createFaceEditor } from './faceEditor.js';

const canvas = document.getElementById('game');

if (!window.WebGLRenderingContext) {
  document.getElementById('nowebgl').style.display = 'flex';
} else {
  const params = new URLSearchParams(location.search);
  const testMode = params.get('test') === '1';
  const scene3d = createScene(canvas);
  const player = createPlayer(scene3d.scene);
  const track = createTrack(scene3d.scene, { noItems: testMode });
  const camera = createCameraRig(scene3d.camera);
  const effects = createEffects(scene3d.scene);
  effects.attachShadow(player.getGroup());
  const audio = createAudio();
  const powerups = createPowerups();
  const hud = createHud();
  const game = createGame({ scene3d, player, track, camera, hud, effects, audio, powerups });

  const faceEditor = createFaceEditor((tex) => player.setFaceTexture(tex));
  faceEditor.loadFromStorage();

  const handlers = game.input();
  createInput(handlers);
  hud.onControl(handlers);
  hud.onStart(() => game.start());
  hud.onRestart(() => game.start());
  hud.onToggleView(() => handlers.toggleView());
  hud.onToggleMute(() => handlers.toggleMute());
  hud.onUploadFace((file) => faceEditor.handleFile(file));
  hud.setMuteIcon(audio.isMuted());

  hud.showMenu();
  game.startLoop();

  if (testMode) window.__templeRun = { game, track, player, audio, powerups };
}
```

> 注:`?test=1` 的 `noItems` 仍跳过障碍/金币/道具(generateSegment 的 items 整体被跳过),保证转弯验证不被干扰;道具相关验证由脚本经 `window.__templeRun.powerups` 直接 `activate` 触发,不依赖随机刷出。

- [ ] **Step 5: 静态校验**

Run: `node --check src/game.js && node --check src/main.js && node --check src/hud.js`
Expected: 全部无语法错误。确认 `index.html` 含 `id="powerups"`;hud 导出含 `setPowerups`;game `createGame` 解构 `powerups`、input 左右用 `getTurnPrompt` 缓冲、碰撞分流含 coin/power/致命三类;main 注入 `powerups` 并入测试句柄。

- [ ] **Step 6: 提交**

```bash
git add src/game.js src/main.js src/hud.js index.html
git commit -m "feat: 集成——缓冲转弯+道具(护盾化解/磁铁/翻倍)+道具HUD

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 6: 真机验证(控制器执行)+ README

**Files:**
- Modify: `README.md`

**Interfaces:** 无新接口。

- [ ] **Step 1: 起服务器**

```bash
python -m http.server 8124 --bind 127.0.0.1 --directory "F:/claude-output/temple-run"
```

- [ ] **Step 2: 无头验证(scratchpad puppeteer 工装写 `verifyTP.js`)**

经 `?test=1` + `window.__templeRun`(含 game/track/player/powerups)验证:
1. **转弯公平**:连续过 ≥3 个弯。每次轮询 `track.getTurnPrompt()`;一出现就 dispatch 对应方向键(只按一次,验证缓冲),随后确认 `game.state==='playing'` 且朝向(`track.worldCenter(0).dir`)改变。3 个弯应含至少一次左、一次右(记录方向序列)。
2. **护盾化解障碍**:`powerups.activate('shield')`;脚本无法精确撞障碍(test 模式无障碍),改为单元层面已由 powerups.test 覆盖;集成层验证护盾"化解漏转撞墙":正常模式(无 test)较难定时,故在 `?test=1` 下 `activate('shield')` 后**故意漏转**(到提示不按)→ 确认撞墙时 `game.state` 仍 `playing`(护盾自动转化解)、`powerups.hasShield()` 变 false。
3. **磁铁/翻倍(逻辑)**:`activate('magnet')`→`isMagnet()===true`;`activate('double')`→`isDouble()===true`;`getActive()` 列表含之。
4. HUD:`#powerups` 在 activate 后显示。
5. 全程 `errors=[]`;截图 `shotTP-*.png`(转弯中、道具 HUD)。

Run: `node verifyTP.js`;Expected: `turnsPassed>=3`(含左右)、`shieldSavesWall=true`、`magnet/double flags=true`、`errors=[]`。

- [ ] **Step 3: 控制器查看截图**确认转弯顺滑、道具 HUD 图标正确、发光道具可见;有问题回对应模块修正并重验。

- [ ] **Step 4: README 补充**

在 README「玩法」加一行 `- 路口提示出现后按方向即可转弯(有输入缓冲,提前按也行)`;新增一节:

```markdown
## 道具
赛道上偶尔出现发光道具,吞到生效一段时间(HUD 右上角显示):
- 🛡️ 护盾:抵消下一次致命碰撞(撞障碍穿过;漏转撞墙自动帮你转进正确路)
- 🧲 磁铁:自动吸附附近金币
- ✨ 金币翻倍:金币得分 ×2
```

提交:

```bash
git add README.md
git commit -m "docs: README 补充道具与转弯缓冲说明

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review(对照 spec)

- **转弯输入缓冲**:game `pendingTurn` + `tryBufferedTurn` + input 用 `getTurnPrompt` 缓冲(Task 5)。✓
- **提示更早/窗口加宽**:`TURN_ZONE=18`(Task 1)+ `getTurnPrompt` 阈值 -12(在 track,已含于既有 getTurnPrompt;**注意**:阈值改动见下"补充")。
- **道具生成**:util generateSegment 产 power(Task 1)。✓
- **powerups 模块**:Task 2(含单测)。✓
- **道具网格/磁铁/collider sub**:Task 4。✓
- **吞取/护盾化解(障碍穿过+漏转自动转)/磁铁/翻倍**:game(Task 5)。✓
- **power 音效**:Task 3。✓
- **道具 HUD**:hud setPowerups + index #powerups(Task 5)。✓
- **验证(转弯公平/护盾化解墙/道具)**:Task 6。✓

**getTurnPrompt 阈值**:spec 要求提示阈值 `SEG_LEN - TURN_ZONE - 12`,已作为 Task 4 Step 5 显式处理(把 track.getTurnPrompt 的 `-8` 改为 `-12`)。✓

**类型一致性**:`createGame` deps 增 `powerups`,main 注入一致;`track.getColliders` 项增 `sub`,game 用 `c.sub`;`track.magnet` 在 game 调用一致;`hud.setPowerups` 在 game/main 一致;`powerups` 方法名(activate/update/isMagnet/isDouble/hasShield/consumeShield/startInvincible/invincible/getActive/reset)在 game 调用一致;`audio.sfx('power')` 已加(Task 3)。✓

**Placeholder 扫描**:无 TBD/TODO;各步含完整代码与精确插入位置。✓

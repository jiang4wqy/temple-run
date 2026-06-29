# 神庙逃亡 Lite — 音效/BGM/静音 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 给游戏加纯 WebAudio 合成的音效(吃金币/跳/滑/转弯/撞击)、低音量循环 BGM、以及静音开关(按钮+`M`键,持久化)。

**Architecture:** 新增独立模块 `src/audio.js`(WebAudio 合成引擎,无外部资源);`game.js`/`input.js`/`hud.js`/`index.html`/`main.js` 在已有事件点接上声音与静音按钮。无 WebAudio 时整模块降级为静默空操作。

**Tech Stack:** 原生 WebAudio(`AudioContext` + 振荡器/噪声 buffer + 增益包络),ES Modules;无头 Chromium(puppeteer)做真机验证。

## Global Constraints

- 纯合成、零音频文件、不引入音频库;仍是纯静态站点。
- ES Module,import 置顶。新模块 `src/audio.js` 不依赖游戏其它模块。
- 静音持久化键:`localStorage['templeRun.muted']`(`'1'`/`'0'`)。
- 自动播放限制:`AudioContext` 初始 suspended;用户手势(开始/控制/静音按钮、keydown)时调 `unlock()` → `ctx.resume()`。
- 无 `AudioContext` 或创建失败 → `createAudio()` 返回安全空操作对象,游戏无声照常运行;所有声音调用 try/catch 不抛错。
- BGM 音量明显低于音效;开局启动后持续循环贯穿菜单/游戏/结束,由静音统一控制。
- SFX 名称固定:`'coin' | 'jump' | 'slide' | 'turn' | 'crash'`。
- UI:`#controls` 增 `🔊` 静音按钮 `#btnMute`;`M` 键切静音。
- 每个 Task 末提交,提交信息结尾加 `Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>`。

---

### Task 1: audio.js —— WebAudio 合成引擎

**Files:**
- Create: `src/audio.js`

**Interfaces:**
- Consumes: 无。
- Produces: `createAudio() -> { unlock(), sfx(name), startBgm(), stopBgm(), toggleMute()->boolean, setMuted(b), isMuted()->boolean }`
  - `sfx(name)`:`name ∈ {'coin','jump','slide','turn','crash'}`,合成一次性短音;静音时不发声。
  - `toggleMute()` 返回切换后的静音态并写入 localStorage;`setMuted(b)` 设定;`isMuted()` 查询。
  - 无 WebAudio → 返回全空操作(`isMuted` 恒 true,`toggleMute` 恒返回 true)。

- [ ] **Step 1: 写 `src/audio.js`**

```js
const MUTE_KEY = 'templeRun.muted';
const noop = () => {};
const SILENT = {
  unlock: noop, sfx: noop, startBgm: noop, stopBgm: noop,
  toggleMute: () => true, setMuted: noop, isMuted: () => true,
};

export function createAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return SILENT;
  let ctx;
  try { ctx = new AC(); } catch (e) { return SILENT; }

  const master = ctx.createGain();
  master.connect(ctx.destination);

  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) {}
  master.gain.value = muted ? 0 : 0.9;

  function unlock() { try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {} }

  function tone({ type = 'sine', f0, f1, dur, gain = 0.3 }) {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  function noise({ dur, gain = 0.3, type = 'bandpass', freq = 1000, q = 1 }) {
    const t = ctx.currentTime;
    const n = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filt = ctx.createBiquadFilter(); filt.type = type; filt.frequency.value = freq; filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt); filt.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.03);
  }

  function sfx(name) {
    if (muted) return;
    try {
      switch (name) {
        case 'coin': tone({ type: 'square', f0: 880, f1: 1320, dur: 0.09, gain: 0.22 }); break;
        case 'jump': tone({ type: 'sine', f0: 330, f1: 680, dur: 0.13, gain: 0.26 }); break;
        case 'slide': tone({ type: 'triangle', f0: 440, f1: 150, dur: 0.16, gain: 0.24 }); break;
        case 'turn': noise({ dur: 0.18, gain: 0.22, type: 'bandpass', freq: 1200, q: 0.7 }); break;
        case 'crash': tone({ type: 'sawtooth', f0: 160, f1: 55, dur: 0.35, gain: 0.33 }); noise({ dur: 0.3, gain: 0.22, type: 'lowpass', freq: 400 }); break;
        default: break;
      }
    } catch (e) {}
  }

  // ---- BGM：低音量音序循环 ----
  const bgmBus = ctx.createGain(); bgmBus.gain.value = 0.14; bgmBus.connect(master);
  const NOTES = [196, 233, 261, 233, 196, 174, 147, 174];
  let bgmTimer = null, step = 0;
  function bgmTick() {
    try {
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = NOTES[step % NOTES.length];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g); g.connect(bgmBus);
      o.start(t); o.stop(t + 0.5);
      step += 1;
    } catch (e) {}
  }
  function startBgm() { if (bgmTimer) return; unlock(); bgmTick(); bgmTimer = setInterval(bgmTick, 480); }
  function stopBgm() { if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; } }

  function setMuted(b) {
    muted = !!b;
    master.gain.value = muted ? 0 : 0.9;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) {}
  }
  function toggleMute() { setMuted(!muted); return muted; }
  function isMuted() { return muted; }

  return { unlock, sfx, startBgm, stopBgm, toggleMute, setMuted, isMuted };
}
```

- [ ] **Step 2: 静态校验**

Run: `node --check src/audio.js`
Expected: 无语法错误。(`node --check` 只解析,不执行 `window.AudioContext`,正常。)确认导出 `createAudio` 返回 `{unlock,sfx,startBgm,stopBgm,toggleMute,setMuted,isMuted}`。

- [ ] **Step 3: 提交**

```bash
git add src/audio.js
git commit -m "feat: audio WebAudio 合成音效+BGM+静音引擎

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

### Task 2: 接线 —— game/input/hud/index/main 接入声音与静音按钮

**Files:**
- Modify: `src/game.js`(整份改写:deps 增 `audio`;在 start/coin/jump/slide/turn/over 处发声;input 增 `toggleMute`)
- Modify: `src/input.js`(整份改写:加 `KeyM → handlers.toggleMute()`)
- Modify: `src/hud.js`(加 `onToggleMute(cb)`、`setMuteIcon(muted)`,并加入 return)
- Modify: `index.html`(`#controls` 加 `#btnMute` 按钮)
- Modify: `src/main.js`(创建 `audio`,注入 game,接静音按钮,初始化图标,测试句柄暴露 audio)

**Interfaces:**
- Consumes: `createAudio` from `./audio.js`;现有 player/track/camera/hud/effects 接口。
- Produces: `createGame({scene3d, player, track, camera, hud, effects, audio})`(deps 多一项 audio);game.input() 多一个 `toggleMute()`。

- [ ] **Step 1: `index.html` —— 在 `#btnView` 后加静音按钮**

把 `#controls` 里的 `<button id="btnView">👁</button>` 之后加一行:

```html
    <button id="btnMute">🔊</button>
```

- [ ] **Step 2: 整份改写 `src/input.js`(加 KeyM)**

```js
export function createInput(handlers) {
  const onKey = (e) => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': handlers.left(); break;
      case 'ArrowRight': case 'KeyD': handlers.right(); break;
      case 'ArrowUp': case 'KeyW': case 'Space': handlers.jump(); break;
      case 'ArrowDown': case 'KeyS': handlers.slide(); break;
      case 'KeyV': handlers.toggleView(); break;
      case 'KeyM': handlers.toggleMute(); break;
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

- [ ] **Step 3: 改 `src/hud.js` —— 加静音按钮接口**

在 `const onToggleView = ...` 一行后面加:

```js
  const onToggleMute = (cb) => $('btnMute').addEventListener('click', cb);
  const setMuteIcon = (muted) => { const b = $('btnMute'); if (b) b.textContent = muted ? '🔇' : '🔊'; };
```

并把 `return { ... }` 那一行的导出列表末尾加上 `onToggleMute, setMuteIcon`,即:

```js
  return { setScore, setCoins, setDistance, setBest, showMenu, showPlaying, showGameOver, showTurnPrompt, popCoin, tick, onStart, onRestart, onToggleView, onUploadFace, onControl, onToggleMute, setMuteIcon };
```

- [ ] **Step 4: 整份改写 `src/game.js`(接入 audio)**

```js
import { aabbIntersect, worldHalfExtents, yawForDir } from './util.js';

const BEST_KEY = 'templeRun.best';

export function createGame({ scene3d, player, track, camera, hud, effects, audio }) {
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
            effects.coinPickup(c.box.minX, 1.2, c.box.minZ); audio.sfx('coin');
          } else { over(); break; }
        }
      }
      score += speed * dt * 0.1;
      hud.setScore(Math.floor(score));
      hud.setDistance(Math.floor(distance));
      hud.showTurnPrompt(track.getTurnPrompt());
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
        const st = track.getTurnState();
        if (st.inZone && st.dir === 'left') { if (track.turn('left')) { player.centerLane(); audio.sfx('turn'); } }
        else player.moveLeft();
      },
      right: () => {
        if (state !== 'playing') return;
        const st = track.getTurnState();
        if (st.inZone && st.dir === 'right') { if (track.turn('right')) { player.centerLane(); audio.sfx('turn'); } }
        else player.moveRight();
      },
      jump: () => { if (state === 'playing') { player.jump(); audio.sfx('jump'); } },
      slide: () => { if (state === 'playing') { player.slide(); audio.sfx('slide'); } },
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

- [ ] **Step 5: 整份改写 `src/main.js`(创建并装配 audio)**

```js
import { createScene } from './scene.js';
import { createPlayer } from './player.js';
import { createTrack } from './track.js';
import { createCameraRig } from './camera.js';
import { createEffects } from './effects.js';
import { createAudio } from './audio.js';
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
  const hud = createHud();
  const game = createGame({ scene3d, player, track, camera, hud, effects, audio });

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

  if (testMode) window.__templeRun = { game, track, player, audio };
}
```

- [ ] **Step 6: 静态校验**

Run: `node --check src/game.js && node --check src/main.js && node --check src/input.js && node --check src/hud.js`
Expected: 全部无语法错误。确认 `index.html` 含 `id="btnMute"`;hud 导出含 `onToggleMute/setMuteIcon`;input 含 `KeyM`;game.input() 含 `toggleMute`;main 注入 audio 并 `hud.setMuteIcon(audio.isMuted())`。

- [ ] **Step 7: 提交**

```bash
git add src/game.js src/main.js src/input.js src/hud.js index.html
git commit -m "feat: 接入音效/BGM/静音(吃金币/跳/滑/转弯/撞击 发声 + M键/🔊按钮)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

- [ ] **Step 8: 真机验证(控制器执行,无头 Chromium)**

- 起静态服务器:`python -m http.server 8124 --bind 127.0.0.1 --directory "F:/claude-output/temple-run"`。
- puppeteer 工装(scratchpad)写 `verifyAudio.js`,覆盖:
  1. 加载 `?test=1`,开始游戏,跑约 2 秒;全程控制台 `errors=[]`(SFX/BGM 节点创建/调度不抛错)。
  2. 经 `window.__templeRun.audio` 读 `isMuted()` 初值;`window.dispatchEvent(KeyboardEvent KeyM)` 后 `isMuted()` 取反;再按一次复原。
  3. 设静音后 reload `?test=1`,确认 `isMuted()` 仍为 true(localStorage 持久化)。
  4. 截图确认底部多了 `🔊` 按钮。
- Run: `node verifyAudio.js`;Expected: `audioCreated/no errors`、`muteToggles=true`、`mutePersists=true`。
- 若 headless 无音频设备导致 `AudioContext` 异常 → 模块应已降级为 SILENT 且无报错;此时 `isMuted()` 恒 true,记录该情况(说明真机有声、headless 静默)。

- [ ] **Step 9: 更新 README 玩法操作(加一行)**

把 README「玩法」里加入:`- M / 屏幕 🔊:静音开关`。提交:

```bash
git add README.md
git commit -m "docs: README 补充静音操作(M / 🔊)

Co-Authored-By: Claude Opus 4.8 <noreply@anthropic.com>"
```

---

## Self-Review(对照音频 spec 的覆盖)

- **合成音效 coin/jump/slide/turn/crash**:audio.sfx(Task 1)+ game 各事件点调用(Task 2 Step 4)。✓
- **合成 BGM 循环**:audio.startBgm/bgmTick(Task 1)+ game.start 启动(Task 2)。✓
- **静音(按钮+M键+持久化)**:audio.toggleMute/setMuted/localStorage(Task 1)+ #btnMute(index)+ hud.onToggleMute/setMuteIcon + input KeyM + game.input().toggleMute + main 初始化图标(Task 2)。✓
- **自动播放解锁**:audio.unlock 于 start/toggleMute(Task 2);控制按钮经 handlers 在 playing 时触发声音,首个手势=开始按钮已解锁。✓
- **无 WebAudio 降级**:SILENT 空操作(Task 1)。✓
- **测试**:无头 Chromium 验证无报错/静音切换/持久化(Task 2 Step 8)。✓

**类型一致性抽查**:`createGame` deps 增 `audio`,main 传入一致;`hud.setMuteIcon/onToggleMute` 在 game/main 调用处一致;`audio` 方法名(unlock/sfx/startBgm/stopBgm/toggleMute/setMuted/isMuted)在 game/main 调用一致;`window.__templeRun` 增 `audio` 供测试读取。✓

**Placeholder 扫描**:无 TBD/TODO;Step 1/3 给出完整代码与精确插入位置,非含糊。✓

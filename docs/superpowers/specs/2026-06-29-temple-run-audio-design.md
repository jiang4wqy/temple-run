# 神庙逃亡 Lite — 音效 / BGM / 静音 设计文档

- 日期：2026-06-29
- 状态：已与用户确认(合成音效+合成BGM+静音;用户授权直接进入实现计划)
- 基线：v2 已完成(第一/三人称、真路口转弯、润色)

## 1. 目标

给游戏加声音,**零外部音频素材、纯 WebAudio 代码合成**:
1. **音效(SFX)**:吃金币、跳、下滑、转弯成功、撞击/游戏结束。
2. **BGM**:一段低音量、循环的合成探险氛围小循环。
3. **静音开关**:`🔊/🔇` 按钮 + `M` 键,状态持久化。

### 非目标
- 不引入音频文件 / 不引入音频库。
- 不做音量滑条(只做开/关静音)。
- 不做每种动作的多样本随机化(单一合成音即可)。

## 2. 模块设计

新模块 `src/audio.js`,单一职责=声音。不依赖游戏其它模块。

```
createAudio() -> {
  unlock(),                 // 用户手势后恢复 AudioContext(解除自动播放限制)
  sfx(name),                // name: 'coin'|'jump'|'slide'|'turn'|'crash'
  startBgm(), stopBgm(),    // 启停循环 BGM
  toggleMute() -> boolean,  // 返回切换后的静音态
  setMuted(b), isMuted(),
}
```

- **AudioContext**:惰性创建,初始 `suspended`;`unlock()` 调 `ctx.resume()`。在"开始/重开/控制/静音"按钮点击与首次 keydown 时调用 `unlock()`(任一用户手势即可解锁)。
- **主增益**:`masterGain` 接到 `ctx.destination`;静音=把 `masterGain.gain` 设 0,非静音=设正常值。
- **SFX 合成**(每个=短振荡器 + 增益包络,即起即停,自动回收节点):
  - `coin`:方波/正弦,频率 880→1320 快速上扬,~0.08s,清脆。
  - `jump`:正弦 330→660 上滑,~0.12s。
  - `slide`:三角波/噪声 440→160 下扫,~0.15s。
  - `turn`:带通滤波短噪声"whoosh",~0.18s。
  - `crash`:低频 160→60 下行 + 短噪声,~0.35s。
- **BGM**:用一个向前调度的简单音序循环(几个音符的低音量 loop),`startBgm` 启动调度器(`setInterval` 或基于 `ctx.currentTime` 的 lookahead 调度),`stopBgm` 清除。音量明显低于 SFX,避免喧宾夺主。
- **静音持久化**:`localStorage['templeRun.muted']`('1'/'0'),`createAudio` 初始化时读取并应用。

## 3. 接线

- `main.js`:`const audio = createAudio();` 注入 `createGame({..., audio})`;HUD 的静音按钮与 `M` 键经 input/handlers 调 `audio.toggleMute()` 并更新按钮图标;开始/控制按钮点击时 `audio.unlock()`。
- `game.js`:
  - `start()`:`audio.unlock(); audio.startBgm();`
  - 吃金币:`audio.sfx('coin')`;`over()`:`audio.sfx('crash')`(BGM 可继续或停,见下)。
  - 跳/滑:在 input 的 jump/slide 分派里(仅 playing 且动作实际触发时)`audio.sfx('jump'|'slide')`。
  - 转弯成功:`track.turn()` 返回 true 时 `audio.sfx('turn')`。
  - BGM 策略:开局启动,持续循环贯穿菜单/游戏/结束(简单、稳)。静音按钮统一控制。
- `input.js`:新增 `KeyM → handlers.toggleMute()`。
- `index.html` / `hud.js`:`#controls` 增 `🔊` 按钮(`#btnMute`),`hud.onToggleMute(cb)`、`hud.setMuteIcon(muted)`。

## 4. 错误处理

- 无 `AudioContext`(老浏览器)→ `createAudio` 返回一组安全的空操作方法,游戏照常无声运行。
- `unlock()`/调度异常 → try/catch 吞掉并降级静默,不影响游戏。

## 5. 测试

- 无头 Chromium 跑一局验证:
  1. 加载与播放全程控制台无报错(SFX/BGM 节点创建与调度不抛错)。
  2. 触发开始→吃金币/跳/滑/转弯/结束 路径中各 `sfx()` 调用不抛错。
  3. 点击/按 `M` 静音 → `audio.isMuted()` 变 true、`masterGain.gain` 为 0;再切回为正常。
  4. 刷新后 `audio.isMuted()` 保留(localStorage)。
  - (无头环境听不到声,但可断言音频图状态与无报错;通过 `?test=1` 的 `window.__templeRun` 暴露 `audio` 供脚本读取状态。)

## 6. 改动范围

新增 `src/audio.js`;改 `game.js`(音效调用点)、`main.js`(装配+解锁)、`input.js`(M 键)、`hud.js`+`index.html`(静音按钮)。其余不动。

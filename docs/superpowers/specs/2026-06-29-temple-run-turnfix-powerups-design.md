# 神庙逃亡 Lite — 转弯公平化 + 道具 设计文档

- 日期：2026-06-29
- 状态：设计已与用户确认(用户授权多线程开发、严格验证复查后才推送)
- 基线：v2 + 音频已完成并上线 https://github.com/jiang4wqy/temple-run

## 1. 目标

1. **修复转弯不公平**(实测"看到提示按下去常被判死"):核心=输入缓冲,使"看到提示→按方向→必定转成功"。
2. **新增 3 种道具**:护盾、磁铁、金币翻倍。赛道随机刷出,吞到生效一段时间,HUD 显示状态。
3. **严格验证后才推送**(用户明确要求)。

### 非目标
- 不做加速冲刺道具(会让转弯更难)。
- 不做道具叠加上限/稀有度系统(同类再吃=刷新时长即可)。

## 2. 转弯公平化

### 根因
提示在 `distAlong >= SEG_LEN - TURN_ZONE - 8`(=38)出现,但"可转"窗口要 `distAlong >= SEG_LEN - TURN_ZONE`(=46,inZone)。38–46 之间按方向被当**切道**(误触);高速下 46–60 的有效窗很短 → 漏转撞墙。

### 修复
- **输入缓冲(关键)**:在 `game` 维护 `pendingTurn`。当玩家按左/右且 `track.getTurnPrompt()===该方向` → 记下 `pendingTurn=dir`(不切道);主循环每子步检查:若 `pendingTurn` 且 `getTurnState().inZone && dir 匹配` → 执行 `track.turn` + `centerLane` + `sfx('turn')`,清空;若转弯机会已过(`getTurnPrompt()!==pendingTurn` 且 不 inZone)→ 清空。`start()` 重置 `pendingTurn`。
  - 按的方向与即将到来的转弯**不**匹配(或无转弯)→ 正常切道。
- **提示更早 + 窗口加宽**:`TURN_ZONE` 14→18;`getTurnPrompt` 阈值 `SEG_LEN - TURN_ZONE - 12`(=30)。生成器路口清障范围 `fwd <= SEG_LEN - TURN_ZONE - 4`(=38)随之扩大。
- 效果:提示从距弯 30 单位起出现,任意时刻按下方向即被缓冲,到 42 自动转;最高速 40 下约 0.77s 反应窗。

## 3. 道具

### 生成
- `generateSegment` 中以低概率(每段约 25%)在一条空道、某 `fwd` 处放一个道具:`{type:'power', sub, lane, fwd}`,`sub ∈ {'shield','magnet','double'}`(确定性随机)。放在非转弯区、不与障碍同道同位。

### 模块 `src/powerups.js`
`createPowerups() -> {`
- `activate(sub)` —— 激活并(重)计时
- `update(dt)` —— 递减计时,到点失效
- `isMagnet()`,`isDouble()`,`hasShield()` —— 查询
- `consumeShield()` —— 用掉护盾(返回是否原本有)
- `invincible()` —— 护盾化解障碍后的短暂无敌期(忽略障碍碰撞)
- `getActive() -> [{sub, remain, total}]` —— 供 HUD
- `reset()`
`}`
- 时长:护盾 8s(或被一次致命碰撞消耗,先到为准)、磁铁 6s、翻倍 8s。护盾消耗障碍碰撞后给 ~1s `invincible`。

### 效果接线(game)
- 吞到 `power` 碰撞 → `powerups.activate(sub)` + `effects.coinPickup`(配色粒子)+ `audio.sfx('power')` + 移除网格。
- **致命碰撞分流**:撞到障碍/封墙时:
  - 若 `invincible()` → 忽略(穿过)。
  - 否则若 `hasShield()` → `consumeShield()`:
    - 障碍 → 进入 `invincible`(穿过去,不死)。
    - 封墙(漏转)→ 若 `getTurnState().inZone` 则 `track.turn(getTurnState().dir)`+`centerLane`(自动帮你转进正确路),否则进入 `invincible`;不死。
  - 否则 → `over()`。
- **磁铁**:`isMagnet()` 时,每帧 `track.magnet(playerX, playerZ, dt)` 把邻近金币拉向玩家(随后被正常碰撞吃掉)。
- **翻倍**:吃金币 `score += isDouble() ? 20 : 10`(金币计数仍 +1)。

### track 改动
- `makeItemMesh('power', sub)`:按 sub 配色的发光图标(护盾蓝 `#3aa0ff`、磁铁红 `#ff4466`、翻倍金 `#ffcc33`,emissive 供泛光),碰撞盒同金币尺寸(`along/lat/y=0.4` 量级)。
- `getColliders` 项需带 `sub`(供 game 区分)。
- 新增 `magnet(px, pz, dt)`:遍历活动金币,世界距离 < `R`(=7)的,朝 `(px,pz)` 以约 `14*dt` 速度插值移动(更新 `cx/cz` 与 `mesh.position`)。

### HUD / index / audio / effects
- `index.html` 加 `#powerups`(右上角)容器;`hud.setPowerups(list)` 渲染图标+剩余时长。
- `audio` 加 `'power'` 音效(上扬 arpeggio,3 音)。
- `effects.coinPickup` 复用;道具粒子可用同一函数(颜色不强求)。

## 4. 错误处理
- 道具时长到点稳定清零;`reset()`(开局)清空全部 + 护盾/无敌。
- 护盾化解封墙时若已越过 inZone 边界(极端)→ 退化为短暂无敌,不死、不卡墙。
- 其余沿用(WebGL/上传/localStorage/音频降级)。

## 5. 测试
- 纯函数单测:`generateSegment` 偶尔产 `power`(确定性、sub 合法、在空道非转弯区);`TURN_ZONE` 改值后既有转弯区不变量仍成立。
- 无头 Chromium(`?test=1`,经 `window.__templeRun` 暴露 game/track/powerups):
  1. **转弯公平**:连续过 ≥3 个弯(含左、右、不同朝向),每次"提示出现即按方向"→ 成功转、`state` 仍 playing、朝向改变;另测**提前按(缓冲)**也成功。
  2. **护盾**:激活后撞障碍不死(穿过)、漏转撞墙被自动转化解、护盾消耗后再撞会死。
  3. **磁铁**:激活后附近金币被吸取(coins 增长)。
  4. **翻倍**:激活后吃一个金币 score +20。
  5. HUD 道具状态显示;全程控制台 0 报错;截图留证。
- 逐任务子代理实现 + 审查 + 终审,全过且无回归**才推 GitHub**。

## 6. 模块改动汇总
新增 `src/powerups.js`;改 `src/util.js`(TURN_ZONE、generateSegment 产道具)、`src/track.js`(道具网格+magnet+collider 带 sub)、`src/game.js`(缓冲转弯+道具分流+磁铁+翻倍)、`src/hud.js`+`index.html`(道具状态条)、`src/audio.js`(power 音效)、`src/main.js`(装配 powerups + 测试句柄)。

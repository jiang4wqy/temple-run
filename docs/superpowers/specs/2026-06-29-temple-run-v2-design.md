# 神庙逃亡 Lite v2 — 设计文档（第一人称 / 真路口转弯 / 润色）

- 日期：2026-06-29
- 状态：设计已与用户确认（"可以执行"），用户授权直接进入实现计划
- 基线：v1 已完成（直道三跑道无尽跑酷 + 换脸），见 `2026-06-29-temple-run-design.md`

## 1. 目标

在 v1 基础上增加三件事：
1. **可切换视角**：默认第三人称（能看到角色的脸），按键/按钮切第一人称沉浸视角。
2. **真路口 90° 转弯**：神庙逃亡式拐弯——到路口须及时左/右转，漏转/转错则撞上封墙游戏结束。
3. **润色**：动作手感、金币/特效、神庙场景装饰（含配套少量氛围光）。

### 保留 / 复用
- 角色外形（程序化低多边形小人）、换脸（上传图片→贴脸→localStorage）、计分框架、状态机/HUD 骨架、`aabbIntersect`、`generateChunk` 思路。

### 非目标
- 不引入构建步骤：Three.js 与官方 addons 全部走 CDN importmap，仍是纯静态站点。
- 不做实时阴影贴图（用廉价脚下软阴影代替）。
- 不做斜向（非 90°）转弯、不做分叉多路径选择。
- 不做账号/后端/音乐（音效本期不强制）。

## 2. 关键架构决定：转弯 = 路径行进式（方案 A）

把 v1 的"世界向固定原点滚动"改为"玩家+相机在世界里沿路径行进"。

- **朝向锁定 4 个正方向（N/E/S/W，yaw ∈ {0,90,180,270}）**，转角固定 ±90°。**这是核心简化**：所有障碍/金币几何经 90° 旋转后仍轴对齐，`aabbIntersect`（轴对齐盒）继续有效，无需 OBB。
- 赛道 = 有序"段（segment）"序列。每段是定长直走廊（`SEG_LEN`，如 60 单位），带：起点世界坐标、朝向、是否在段末转弯及方向（直行 / 左转 / 右转）。
- 玩家：世界坐标 `pos`、朝向 `heading`、当前车道 `lane∈{-1,0,1}`（垂直于朝向）。每帧 `pos += forward(heading) * speed * dt`，再叠加车道横移。
- 路口（段末转弯）：段末设"转弯区"（末段 `TURN_ZONE` 长，如 8 单位）。在区内按对应方向键 → `heading` 转 90°、`pos` 对齐到新段、`lane` 归 0、继续；离开转弯区仍未正确转 → 正前方有一堵**封墙**（横在直行延长线上），撞上 → 游戏结束。
- 障碍/金币：按"段内局部坐标 (沿段前进距离, 车道)"生成，再用该段的世界变换（平移 + 90°旋转）转为世界坐标与朝向。
- 回收/生成：玩家身后 `RECYCLE_BEHIND` 之外的段及其物体移除；前方不足 `LOOKAHEAD` 段时按需生成下一段。

## 3. 模块设计与边界

| 模块 | v2 职责 | 关键接口 |
|---|---|---|
| `util.js` | 纯函数：扩展。新增段/转弯与坐标变换。 | `headingToVec(h)`、`rotateLane(...)`、`segmentTransform(seg)`（局部→世界）、`localToWorld(seg, fwd, lane)`、改造 `generateSegment(index)`（产 `{index, turn:'straight'\|'left'\|'right', items:[{type,lane,fwd}]}`，仍确定性、永不堵满3道、保证转弯区前无障碍干扰）；保留 `aabbIntersect`、`laneToX`、`mulberry32`。 |
| `track.js`（原 world.js 重写） | 维护段序列、按玩家进度生成/回收、实例化障碍/金币/封墙/装饰网格；提供给定玩家世界包围盒的碰撞体；提供"当前段、是否在转弯区、需转方向"。 | `createTrack(scene)` → `{ update(playerWorldPos), getColliders(), collect(c), reset(), getTurnPrompt(playerState) }` |
| `player.js` | 视觉模型复用；移动改为朝向+世界坐标推进；车道横移；跳/滑；转弯（heading±90、对齐、归中道）；提供世界 AABB（轴对齐，依 heading 决定 x/z 跨度）；换脸接口不变；第一人称时可隐藏模型。 | `createPlayer(scene)` → `{ update(dt,speed), moveLeft/Right(), jump(), slide(), turn(dir), reset(), getBox(), getWorldPos(), getHeading(), getState(), setFaceTexture(tex), setVisible(b), getGroup() }` |
| `camera.js`（新，从 scene 拆出相机跟随） | 两套目标位姿（3rd/1st）随玩家世界坐标+朝向计算；缓动跟随；转弯平滑扫过；撞击抖动；视角切换过渡。 | `createCameraRig(camera)` → `{ update(dt, playerPos, heading, mode), setMode(mode), shake(amount) }` |
| `scene.js` | renderer/scene/灯光/雾 + **后处理 EffectComposer+UnrealBloomPass**（失败回退直渲染）；resize 同步 composer。 | `createScene(canvas)` → `{ renderer, scene, camera, render(), resize }` |
| `input.js` | 直道：左/右=切道；转弯区内：左/右=转弯（优先）。上/跳、下/滑同前。新增 `V`/👁=切视角。键盘+触摸滑动+按钮。需要查询"是否在转弯区"以消歧（由 game 注入回调）。 | `createInput(handlers)`（handlers 增 `toggleView`，left/right 由 game 按状态分派为切道或转弯） |
| `hud.js` | 沿用；新增：转弯提示（接近路口显示 ⬅️/➡️）、👁切视角按钮、"+10"金币飘字。 | 增 `showTurnPrompt(dir\|null)`、`onToggleView(cb)`、`popCoin()` |
| `effects.js`（新） | 金币拾取粒子/飘字、火把闪烁、廉价脚下软阴影、撞击顿帧的小工具。 | `createEffects(scene)` → `{ coinPickup(worldPos), update(dt), playerShadow(player) }` |
| `game.js` | 状态机 + 主循环（保留子步推进防穿透）；驱动 player/track/camera/effects；碰撞（撞障碍/封墙→结束，金币→计分+特效）；按"是否转弯区"把左/右分派为切道或转弯；漏转判定（其实由"撞封墙"自然产生）；视角切换；计分/最高分。 | `createGame({scene3d, player, track, camera, hud, effects})` → `{ start, input, get state, startLoop }` |
| `faceEditor.js` | 不变。 | 同 v1 |
| `main.js` | 装配新模块。 | — |

## 4. 数据流（主循环 playing 分支）

```
速度随距离递增；distance += speed*dt
分子步(防穿透)：每子步
  player.update(subDt, speed)         // 沿 heading 推进 + 车道横移 + 跳/滑
  track.update(player.getWorldPos())  // 生成/回收段与物体
  对 track.getColliders() 做 AABB：
     封墙/障碍 → over()
     金币 → 计分 + effects.coinPickup + hud.popCoin + track.collect
camera.update(dt, player.pos, player.heading, viewMode)
effects.update(dt)
hud：分数/距离/最高 + track.getTurnPrompt() → hud.showTurnPrompt(dir|null)
scene3d.render()
```

左/右输入分派：`game.input().left()` → 若 `track` 报告玩家在转弯区且该路口左转 → `player.turn('left')`；否则 `player.moveLeft()`（切道）。right 同理。

## 5. 视角

- 第三人称（默认）：相机在玩家身后斜上方（沿 -heading 偏移 + 抬高），看向玩家前上方。能看到正脸（脸仍朝运动方向？——注意：v1 脸朝相机；v2 角色脸朝**运动方向**，第三人称相机在身后会看到后脑。**修正**：第三人称相机改为可看到脸——把相机放在玩家**前方**斜上方回看，或保持身后但脸贴图同时贴前后两面。**决定**：第三人称相机在身后看背面用于跑酷直觉，脸在**菜单**与**第一人称切换前的预览**展示；为保证"跑动也能看到脸"，角色头部**前后两面都贴同一张脸**（低多边形玩具风可接受，且第一人称会隐藏模型不受影响）。
- 第一人称：相机置于头部眼高、沿 heading 朝前；`player.setVisible(false)` 隐藏模型避免穿帮。
- 切换：`V` 键 / 👁按钮；缓动过渡（位置/朝向插值 ~0.3s）。

## 6. 润色细节

- 动作手感：空中手脚用 `phase` 继续摆动（修 v1 冻结）；跳/滑曲线缓动；转弯相机平滑扫 90°；相机轻微跟随/阻尼。
- 金币/特效：金币自转 + 泛光（emissive + bloom）；吃到→"+10"飘字（HUD 层）+ 小粒子（`Points`）；撞击→相机抖动 + 短顿帧。
- 神庙装饰：走廊柱子（两侧周期摆放，随段实例化/回收）、墙面/地面纹理增强、路口火把（`PointLight` 闪烁 + 发光网格 + bloom）、零散碎石/藤蔓；少量暖色氛围光 + 角色脚下半透明圆盘软阴影。
- 库：仅 `three/examples/jsm` 的 `EffectComposer`、`RenderPass`、`UnrealBloomPass`（同 `three@0.160.0` CDN，importmap 增 `three/addons/` 映射）。

## 7. 错误处理

- 后处理初始化失败/不支持 → 回退为 `renderer.render` 直渲染，游戏照常。
- 其余沿用 v1：WebGL 检测、上传校验回退、localStorage try/catch。
- 转弯边界鲁棒：生成保证两段连续转弯之间有足够直道；转弯区内不放需要"跳/滑"的障碍以免操作冲突。

## 8. 测试

- 单测（node --test，纯函数）：`headingToVec`、`segmentTransform`/`localToWorld`（局部坐标经 90° 各朝向变换到世界，且轴对齐性保持——断言变换后 box 仍 min<max 且与手算一致）、`rotateLane`、`generateSegment`（确定性、车道合法、转弯区前无障碍、永不堵满3道）、保留 `aabbIntersect`/`laneToX`。
- 集成/真机（无头 Chromium + SwiftShader，已有 puppeteer 工装）：菜单(看脸)→开始→直道躲障碍吃金币→接近路口出现转向提示→**转弯成功继续**→另起一局**故意漏转撞封墙结束**→`V`切第一人称(模型隐藏、视角朝前)→切回第三人称→换脸+刷新持久化；全程控制台无错；逐阶段截图留证。

## 9. 后续可扩展（不在本期）
- 斜坡/高度变化、滑索、分叉选路、道具（磁铁/护盾）、音乐音效、实时阴影、导入自定义 `.glb` 角色。

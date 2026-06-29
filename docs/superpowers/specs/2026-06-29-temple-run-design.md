# 神庙逃亡 Lite（真 3D · 可换脸）— 设计文档

- 日期：2026-06-29
- 状态：已与用户确认设计方向，待审阅本文档后进入实现计划

## 1. 目标

在浏览器里做一个 **Temple Run 风格的真 3D 无尽跑酷游戏**。角色是一个会自动向前跑的 3D 小人，**唯一可编辑的部分是"脸"**：玩家上传一张图片，程序把它贴到角色的脸上。以后用户可补充自己的素材（脸图，或整块替换角色模型）。

### 非目标（明确不做）
- 不做转弯（保持直道无尽跑，转弯留作后续扩展）。
- 不做颜色/部件/体型编辑（只换脸）。
- 不做账号、排行榜后端、联网对战。
- 不做关卡编辑器、剧情。

## 2. 技术路线

- **真 3D，Three.js**。纯前端静态站点：`index.html` + ES 模块 JS + Three.js（通过 CDN importmap 引入）。
- **角色用程序化生成**（低多边形"探险家"小人，头/身/四肢，跑步动作用代码驱动），不依赖外部下载的骨骼模型。理由：零外部依赖、永远能跑、换脸简单（脸=头部正面一块贴图）、角色模块整体可替换。
- 运行方式：本地静态服务器（开发用 preview 工具起服务并验证；ES 模块需要 http 而非 file://）。
- 离线考量：若 CDN 不可用，预留"把 three.js 放到本地 `vendor/` 并改 importmap"的回退方案（实现时若 CDN 取用顺利则用 CDN）。

## 3. 玩法核心（MVP）

经典三跑道无尽跑酷：
- 角色自动向前跑（视觉上是世界向角色迎面流动）。
- **操作**：左右切跑道（3 条道）、上跳、下滑。
- **赛道**：程序化分段（chunk）生成并回收，刷出**障碍**与**金币**。
  - 高栏 / 路障 → 需要跳过。
  - 低悬杆 → 需要下滑通过。
- **难度**：速度随累计距离逐步递增（有上限）。
- **碰撞**：撞到障碍 → 游戏结束。
- **计分**：距离 + 金币数 共同构成分数；记录本机最高分（localStorage）。
- **流程**：菜单 → 进行中 → 结束（可重开）。

## 4. 架构与模块（各自单一职责、边界清晰）

| 模块 | 职责 | 依赖 |
|---|---|---|
| `game` | 状态机（menu/playing/over）、主循环（requestAnimationFrame）、碰撞检测、计分推进 | player, world, input, hud |
| `player` | 搭建程序化小人；跑/跳/滑状态与动画；持有并应用"脸贴图"；暴露包围盒供碰撞 | three, faceEditor |
| `world` | 地面滚动；chunk 程序化生成/回收；障碍与金币的布局、移动、回收；暴露当前活跃物体供碰撞 | three |
| `input` | 统一输入：键盘（方向键/WASD）、触摸滑动、屏幕按钮；产出语义事件（left/right/jump/slide） | — |
| `faceEditor` | 上传图片 → 校验 → 生成 `THREE.Texture` → 应用到 player 的脸；存/取 localStorage | three, player |
| `hud`/`ui` | 显示分数/金币/距离/最高分；开始/重开按钮；"上传脸"按钮；WebGL/错误提示 | — |
| `scene` | 创建 renderer/scene/camera/灯光/天空与雾；窗口自适应 resize | three |

### 可独立测试的纯函数（不依赖 DOM/Three）
- `laneToX(lane)`：跑道编号 → 世界 X 坐标。
- `aabbIntersect(a, b)`：两个轴对齐包围盒是否相交。
- `generateChunk(seed/index)`：给定段索引 → 障碍/金币布局数据（先产数据，再由 `world` 实例化为 3D 物体）。

## 5. 数据流

```
输入(input) → 语义事件 → player 状态变更(切道/跳/滑)
主循环(game):
  ├─ world.update(dt, speed)   // 推进地面、移动障碍/金币、回收与新生成
  ├─ player.update(dt)         // 插值切道、跳跃/下滑曲线、跑步动画
  ├─ 碰撞检测                  // player 包围盒 vs 活跃障碍/金币 (aabbIntersect)
  │     ├─ 撞障碍 → game.over()
  │     └─ 吃金币 → 计分 + 回收金币
  ├─ 更新分数/距离 → hud
  └─ scene.render()
```

## 6. 换脸（唯一可编辑功能）

1. 点击"上传脸" → `<input type=file accept=image/*>`。
2. `faceEditor` 校验：必须是图片、大小上限（如 ≤ 5MB）。
3. 读为 DataURL → `THREE.TextureLoader` → 应用到 player 头部正面材质。
4. 存入 `localStorage`（DataURL）→ 下次进入自动恢复。
5. 失败（非图片/过大/解码失败）→ 提示并回退到默认脸。
6. 头部"脸面"是固定的一块正面平面/贴图槽；上传图按合适方式贴合（保持比例、居中裁剪）。

## 7. 错误处理

- 不支持 WebGL → 显示友好提示，不崩溃。
- 脸上传非法 → 提示并保留当前脸。
- `localStorage` 不可用（隐私模式等）→ 仅本次会话内存生效，不报错。
- CDN 加载 three.js 失败 → 提示（并保留切到本地 vendor 的回退路径）。

## 8. 测试与验证

- **单测**：对纯函数 `laneToX`、`aabbIntersect`、`generateChunk` 写少量用例（轻量测试，可用浏览器内或 node 跑）。
- **集成/实跑验证**（preview 工具）：
  1. 起本地服务器，加载页面。
  2. 看控制台/网络无报错。
  3. 截图确认画面正常（小人在跑、有赛道/障碍/金币）。
  4. 脚本/按键模拟：切道、跳、滑均生效。
  5. 触发撞击 → 出现"游戏结束/重开"。
  6. 上传一张测试图 → 脸被替换；刷新后仍在。

## 9. 目录结构（计划）

```
F:\claude-output\temple-run\
├─ index.html
├─ src\
│  ├─ main.js          // 启动、装配各模块
│  ├─ scene.js
│  ├─ game.js
│  ├─ player.js
│  ├─ world.js
│  ├─ input.js
│  ├─ faceEditor.js
│  ├─ hud.js
│  └─ util.js          // laneToX / aabbIntersect / generateChunk 等纯函数
├─ assets\             // 默认脸贴图等
├─ tests\              // 纯函数单测
└─ docs\superpowers\specs\2026-06-29-temple-run-design.md
```

## 10. 后续可扩展（YAGNI，现在不做）
- 转弯与多向赛道。
- 更多障碍类型、道具（磁铁/护盾/加速）。
- 音效/背景音乐。
- 导入用户自己的 `.glb` 整体角色模型（已通过模块化预留替换点）。
- 颜色/部件/体型编辑。

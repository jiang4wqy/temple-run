# 神庙逃亡 Lite（真 3D · 可换脸 · 第一/三人称 · 真路口转弯）

浏览器里的 Three.js 神庙逃亡式无尽跑酷。可换脸、可切视角、有 90° 真路口转弯。

## 运行

ES Module + importmap，需经本地服务器（不能直接双击 html），且需联网（Three.js 走 CDN）：

```bash
npx serve .            # 或  python -m http.server 8000
```

浏览器打开提示地址（如 http://localhost:8000 ）。

## 玩法

- ← → / A D：切道；**到路口按提示方向 = 转弯**（漏转会撞墙结束）
- ↑ / W / 空格：跳（越过矮障碍）；↓ / S：下滑（钻过限高杆）
- **V / 屏幕 👁：切换第一 / 第三人称**
- **M / 屏幕 🔊：静音开关**
- 手机：屏幕滑动，或用底部按钮
- 撞障碍 / 撞墙结束；金币 + 距离计分，记录最高分。

## 换脸

菜单或结束页「上传我的脸 / 换张脸」选图即贴脸，自动记住（localStorage）。第三人称头部前后两面都显示你的脸；第一人称为沉浸视角不显示模型。

## 测试

```bash
npm test
```

纯函数单测（跑道坐标 / 朝向与坐标变换 / AABB 碰撞 / 段生成）。

## 后续扩展点

角色程序化生成（`src/player.js`），可整块换成导入的 .glb；坡道 / 滑索 / 道具 / 音效见设计文档 `docs/superpowers/specs`。

## 目录

```
index.html        页面骨架 + DOM UI + Three.js importmap(含 addons)
src/
  main.js         装配各模块（?test=1 跳过障碍并暴露只读调试句柄,仅供无头验证）
  scene.js        渲染环境 + UnrealBloom 泛光后处理(失败回退)
  player.js       程序化角色(横向偏移+本地碰撞盒+前后双面脸+跑/跳/滑)
  track.js        段/路径/90°转弯/封墙/障碍/金币/神庙装饰 的生成与回收
  camera.js       相机 rig：第一/三人称 + 缓动跟随 + 撞击抖动
  effects.js      金币粒子 + 脚下软阴影
  input.js        键盘 + 触摸滑动 + 视角键(V)
  hud.js          DOM UI：分数/转向提示/视角按钮/金币飘字
  faceEditor.js   上传图片 → 贴脸 + localStorage 持久化
  game.js         状态机 + 主循环 + 子步碰撞 + 转弯分派 + 计分
  util.js         纯函数：跑道/朝向/坐标变换/AABB/段生成
tests/            纯函数单元测试
```

# 神庙逃亡 Lite（真 3D · 可换脸）

浏览器里的 Three.js 三跑道无尽跑酷。角色的脸可以换成你上传的任意图片。

## 运行

因为用了 ES Module + importmap，必须经本地服务器打开（不能直接双击 html）：

```bash
# 任选其一，在项目根目录执行
npx serve .
# 或
python -m http.server 8000
```

然后浏览器访问提示的地址（如 http://localhost:8000 ）。需要联网（Three.js 从 CDN 加载）。

## 玩法

- ← → / A D：左右切道
- ↑ / W / 空格：跳（越过矮障碍）
- ↓ / S：下滑（钻过限高杆）
- 手机：屏幕滑动，或用底部圆形按钮
- 撞到障碍即结束；吃金币 + 跑得越远分数越高，本机记录最高分。

## 换脸

菜单或结束页点「上传我的脸 / 换张脸」，选一张图片即可贴到角色脸上，自动记住（存在浏览器 localStorage）。跑动时角色正脸朝向镜头，能直接看到你的脸。

## 测试

```bash
npm test
```

纯函数（跑道坐标 / 碰撞 / 赛道分段生成）的单元测试。

## 后续扩展点

- 角色是程序化生成的（`src/player.js`），整块可替换成导入的 `.glb/.gltf`。
- 想加转弯、道具、音效，见 `docs/superpowers/specs` 设计文档的「后续可扩展」。

## 目录

```
index.html        页面骨架 + DOM UI + Three.js importmap
src/
  main.js         装配各模块
  scene.js        渲染环境（renderer/scene/camera/灯光/雾）
  player.js       程序化角色 + 跑/跳/滑动画 + 换脸
  world.js        赛道滚动 + 障碍/金币程序化生成与回收
  input.js        键盘 + 触摸滑动
  hud.js          DOM UI 控制
  faceEditor.js   上传图片 → 贴到脸上 + localStorage 持久化
  game.js         状态机 + 主循环 + 碰撞 + 计分
  util.js         纯函数：跑道坐标 / AABB 碰撞 / 分段生成
tests/            纯函数单元测试
```

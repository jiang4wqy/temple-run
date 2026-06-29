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
  const params = new URLSearchParams(location.search);
  const testMode = params.get('test') === '1';
  const scene3d = createScene(canvas);
  const player = createPlayer(scene3d.scene);
  const track = createTrack(scene3d.scene, { noItems: testMode });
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

  // 测试期(?test=1)暴露只读句柄,供无头脚本读取转弯状态;正常运行不暴露
  if (testMode) window.__templeRun = { game, track, player };
}

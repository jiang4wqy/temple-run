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

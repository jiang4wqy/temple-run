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

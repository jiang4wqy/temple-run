export function createHud() {
  const $ = (id) => document.getElementById(id);
  const el = {
    score: $('score'), coins: $('coins'), distance: $('distance'),
    best: $('best'), bestMenu: $('bestMenu'),
    menu: $('menu'), gameover: $('gameover'), hud: $('hud'), controls: $('controls'),
    finalScore: $('finalScore'), finalCoins: $('finalCoins'), file: $('faceInput'),
    turnPrompt: $('turnPrompt'), coinPop: $('coinPop'), powerups: $('powerups'),
  };
  let coinPopTimer = 0;

  const setScore = (v) => { el.score.textContent = v; };
  const setCoins = (v) => { el.coins.textContent = v; };
  const setDistance = (v) => { el.distance.textContent = v; };
  const setBest = (v) => { el.best.textContent = v; el.bestMenu.textContent = v; };

  const showMenu = () => { el.menu.style.display = 'flex'; el.gameover.style.display = 'none'; el.hud.style.display = 'none'; el.controls.style.display = 'none'; el.turnPrompt.style.display = 'none'; el.powerups.style.display = 'none'; };
  const showPlaying = () => { el.menu.style.display = 'none'; el.gameover.style.display = 'none'; el.hud.style.display = 'flex'; el.controls.style.display = 'flex'; };
  const showGameOver = (score, coins) => { el.gameover.style.display = 'flex'; el.hud.style.display = 'none'; el.controls.style.display = 'none'; el.turnPrompt.style.display = 'none'; el.powerups.style.display = 'none'; el.finalScore.textContent = score; el.finalCoins.textContent = coins; };

  const showTurnPrompt = (dir) => {
    if (!dir) { el.turnPrompt.style.display = 'none'; return; }
    el.turnPrompt.textContent = dir === 'left' ? '⬅️ 左转!' : '➡️ 右转!';
    el.turnPrompt.style.display = 'block';
  };
  const popCoin = () => { el.coinPop.style.display = 'block'; el.coinPop.style.opacity = '1'; coinPopTimer = 0.6; };
  const tick = (dt) => { if (coinPopTimer > 0) { coinPopTimer -= dt; el.coinPop.style.opacity = String(Math.max(0, coinPopTimer / 0.6)); if (coinPopTimer <= 0) el.coinPop.style.display = 'none'; } };

  const onStart = (cb) => $('startBtn').addEventListener('click', cb);
  const onRestart = (cb) => $('restartBtn').addEventListener('click', cb);
  const onToggleView = (cb) => $('btnView').addEventListener('click', cb);
  const onToggleMute = (cb) => $('btnMute').addEventListener('click', cb);
  const setMuteIcon = (muted) => { const b = $('btnMute'); if (b) b.textContent = muted ? '🔇' : '🔊'; };
  const POW_ICON = { shield: '🛡️', magnet: '🧲', double: '✨' };
  const setPowerups = (list) => {
    el.powerups.style.display = list.length ? 'flex' : 'none';
    el.powerups.innerHTML = list.map((p) => `<span>${POW_ICON[p.sub] || '?'}${Math.ceil(p.remain)}</span>`).join('');
  };
  const onUploadFace = (cb) => {
    for (const id of ['uploadBtn', 'uploadBtn2']) $(id).addEventListener('click', () => el.file.click());
    el.file.addEventListener('change', (e) => { if (e.target.files[0]) cb(e.target.files[0]); e.target.value = ''; });
  };
  const onControl = (h) => {
    $('btnLeft').addEventListener('click', h.left);
    $('btnRight').addEventListener('click', h.right);
    $('btnJump').addEventListener('click', h.jump);
    $('btnSlide').addEventListener('click', h.slide);
  };

  return { setScore, setCoins, setDistance, setBest, showMenu, showPlaying, showGameOver, showTurnPrompt, popCoin, tick, onStart, onRestart, onToggleView, onUploadFace, onControl, onToggleMute, setMuteIcon, setPowerups };
}

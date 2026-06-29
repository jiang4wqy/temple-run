export function createInput(handlers) {
  const onKey = (e) => {
    switch (e.code) {
      case 'ArrowLeft': case 'KeyA': handlers.left(); break;
      case 'ArrowRight': case 'KeyD': handlers.right(); break;
      case 'ArrowUp': case 'KeyW': case 'Space': handlers.jump(); break;
      case 'ArrowDown': case 'KeyS': handlers.slide(); break;
      case 'KeyV': handlers.toggleView(); break;
      case 'KeyM': handlers.toggleMute(); break;
      default: return;
    }
    e.preventDefault();
  };

  let sx = 0, sy = 0, tracking = false;
  const onStart = (e) => { const t = e.changedTouches[0]; sx = t.clientX; sy = t.clientY; tracking = true; };
  const onEnd = (e) => {
    if (!tracking) return; tracking = false;
    const t = e.changedTouches[0];
    const dx = t.clientX - sx, dy = t.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
    if (Math.abs(dx) > Math.abs(dy)) (dx > 0 ? handlers.right() : handlers.left());
    else (dy > 0 ? handlers.slide() : handlers.jump());
  };

  window.addEventListener('keydown', onKey);
  window.addEventListener('touchstart', onStart, { passive: true });
  window.addEventListener('touchend', onEnd, { passive: true });

  return {
    dispose() {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchend', onEnd);
    },
  };
}

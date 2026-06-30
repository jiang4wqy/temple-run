const DUR = { shield: 8, magnet: 6, double: 8 };

export function createPowerups() {
  let shield = false;
  const timers = { shield: 0, magnet: 0, double: 0 };
  let invinc = 0;

  function activate(sub) {
    if (sub === 'shield') { shield = true; timers.shield = DUR.shield; }
    else if (sub === 'magnet') { timers.magnet = DUR.magnet; }
    else if (sub === 'double') { timers.double = DUR.double; }
  }
  function update(dt) {
    for (const k of ['shield', 'magnet', 'double']) {
      if (timers[k] > 0) {
        timers[k] -= dt;
        if (timers[k] <= 0) { timers[k] = 0; if (k === 'shield') shield = false; }
      }
    }
    if (invinc > 0) { invinc -= dt; if (invinc < 0) invinc = 0; }
  }
  function isMagnet() { return timers.magnet > 0; }
  function isDouble() { return timers.double > 0; }
  function hasShield() { return shield; }
  function consumeShield() { const had = shield; shield = false; timers.shield = 0; return had; }
  function startInvincible(s) { invinc = Math.max(invinc, s); }
  function invincible() { return invinc > 0; }
  function getActive() {
    const out = [];
    if (shield) out.push({ sub: 'shield', remain: timers.shield, total: DUR.shield });
    if (timers.magnet > 0) out.push({ sub: 'magnet', remain: timers.magnet, total: DUR.magnet });
    if (timers.double > 0) out.push({ sub: 'double', remain: timers.double, total: DUR.double });
    return out;
  }
  function reset() { shield = false; timers.shield = 0; timers.magnet = 0; timers.double = 0; invinc = 0; }

  return { activate, update, isMagnet, isDouble, hasShield, consumeShield, startInvincible, invincible, getActive, reset };
}

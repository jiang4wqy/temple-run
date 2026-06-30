const MUTE_KEY = 'templeRun.muted';
const noop = () => {};
const SILENT = {
  unlock: noop, sfx: noop, startBgm: noop,
  toggleMute: () => true, setMuted: noop, isMuted: () => true,
};

export function createAudio() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return SILENT;
  let ctx;
  try { ctx = new AC(); } catch (e) { return SILENT; }

  const master = ctx.createGain();
  master.connect(ctx.destination);

  let muted = false;
  try { muted = localStorage.getItem(MUTE_KEY) === '1'; } catch (e) {}
  master.gain.value = muted ? 0 : 0.9;

  function unlock() { try { if (ctx.state === 'suspended') ctx.resume(); } catch (e) {} }

  function tone({ type = 'sine', f0, f1, dur, gain = 0.3 }) {
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t);
    if (f1 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(master);
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  function noise({ dur, gain = 0.3, type = 'bandpass', freq = 1000, q = 1 }) {
    const t = ctx.currentTime;
    const n = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const filt = ctx.createBiquadFilter(); filt.type = type; filt.frequency.value = freq; filt.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filt); filt.connect(g); g.connect(master);
    src.start(t); src.stop(t + dur + 0.03);
  }

  function sfx(name) {
    if (muted) return;
    try {
      switch (name) {
        case 'coin': tone({ type: 'square', f0: 880, f1: 1320, dur: 0.09, gain: 0.22 }); break;
        case 'jump': tone({ type: 'sine', f0: 330, f1: 680, dur: 0.13, gain: 0.26 }); break;
        case 'slide': tone({ type: 'triangle', f0: 440, f1: 150, dur: 0.16, gain: 0.24 }); break;
        case 'turn': noise({ dur: 0.18, gain: 0.22, type: 'bandpass', freq: 1200, q: 0.7 }); break;
        case 'crash': tone({ type: 'sawtooth', f0: 160, f1: 55, dur: 0.35, gain: 0.33 }); noise({ dur: 0.3, gain: 0.22, type: 'lowpass', freq: 400 }); break;
        case 'power': tone({ type: 'square', f0: 520, f1: 1100, dur: 0.2, gain: 0.22 }); break;
        default: break;
      }
    } catch (e) {}
  }

  // ---- BGM：低音量音序循环 ----
  const bgmBus = ctx.createGain(); bgmBus.gain.value = 0.14; bgmBus.connect(master);
  const NOTES = [196, 233, 261, 233, 196, 174, 147, 174];
  let bgmTimer = null, step = 0;
  function bgmTick() {
    try {
      const t = ctx.currentTime;
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = NOTES[step % NOTES.length];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1, t + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g); g.connect(bgmBus);
      o.start(t); o.stop(t + 0.5);
      step += 1;
    } catch (e) {}
  }
  function startBgm() { if (bgmTimer) return; unlock(); bgmTick(); bgmTimer = setInterval(bgmTick, 480); }
  // BGM 持续循环(贯穿菜单/游戏/结束,符合设计);静音由 master 增益统一控制

  function setMuted(b) {
    muted = !!b;
    master.gain.value = muted ? 0 : 0.9;
    try { localStorage.setItem(MUTE_KEY, muted ? '1' : '0'); } catch (e) {}
  }
  function toggleMute() { setMuted(!muted); return muted; }
  function isMuted() { return muted; }

  return { unlock, sfx, startBgm, toggleMute, setMuted, isMuted };
}

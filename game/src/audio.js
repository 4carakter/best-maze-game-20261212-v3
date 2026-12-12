// Tiny WebAudio synth: every sound in Lentera Labirin is a few oscillators,
// no audio files. The context is created lazily on the first user gesture
// (browser autoplay rules) and M toggles mute.

let ctx = null;
let master = null;
let muted = false;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  master.connect(ctx.destination);
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

// One enveloped tone. `slide` bends the pitch toward a target frequency.
function tone(freq, { type = 'sine', dur = 0.15, vol = 0.25, delay = 0, slide = 0 } = {}) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slide), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

export const sfx = {
  step()    { tone(180 + Math.random() * 40, { type: 'triangle', dur: 0.05, vol: 0.05 }); },
  bump()    { tone(90, { type: 'square', dur: 0.07, vol: 0.06, slide: 60 }); },
  coin()    { tone(988, { dur: 0.09, vol: 0.16 }); tone(1319, { dur: 0.16, vol: 0.16, delay: 0.07 }); },
  crystal() { [659, 880, 1109, 1319].forEach((f, i) => tone(f, { dur: 0.28, vol: 0.16, delay: i * 0.08 })); },
  unlock()  { [523, 659, 784, 1047].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.34, vol: 0.2, delay: i * 0.1 })); },
  hurt()    { tone(220, { type: 'sawtooth', dur: 0.22, vol: 0.16, slide: 70 }); },
  wisp()    { tone(1245, { dur: 0.3, vol: 0.05, slide: 1865 }); },
  clear()   { [784, 988, 1175, 1568].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.4, vol: 0.2, delay: i * 0.11 })); },
  over()    { [392, 330, 262, 196].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.45, vol: 0.2, delay: i * 0.16 })); },
  win()     { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, { type: 'triangle', dur: 0.42, vol: 0.2, delay: i * 0.13 })); },
};

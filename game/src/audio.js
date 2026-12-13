// WebAudio synth — no assets, no network. Muted until first input.
let ctx = null, muted = false;
export function setMuted(m) { muted = m; }
export function isMuted() { return muted; }
function ac() {
  if (!ctx) { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return null; } }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
function tone(freq, dur, type = 'sine', vol = 0.12, slide = 0, delay = 0) {
  if (muted) return;
  const c = ac(); if (!c) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(c.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  select: () => tone(660, 0.07, 'triangle', 0.08),
  move: () => tone(330, 0.09, 'sine', 0.07, 120),
  hit: () => { tone(180, 0.14, 'sawtooth', 0.13, -110); tone(90, 0.18, 'square', 0.08, -40); },
  crit: () => { tone(880, 0.16, 'sawtooth', 0.13, -500); tone(1320, 0.2, 'triangle', 0.1, -600, 0.05); },
  miss: () => tone(520, 0.12, 'sine', 0.07, -260),
  heal: () => { tone(523, 0.16, 'sine', 0.1); tone(784, 0.22, 'sine', 0.1, 0, 0.1); },
  plant: () => { tone(196, 0.25, 'triangle', 0.14); tone(392, 0.3, 'triangle', 0.11, 0, 0.08); tone(587, 0.35, 'sine', 0.09, 0, 0.16); },
  skill: () => { tone(440, 0.14, 'triangle', 0.11, 330); tone(880, 0.18, 'sine', 0.09, 220, 0.09); },
  die: () => tone(220, 0.4, 'sawtooth', 0.1, -170),
  turn: () => { tone(392, 0.14, 'triangle', 0.1); tone(523, 0.18, 'triangle', 0.1, 0, 0.11); },
  victory: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.32, 'triangle', 0.12, 0, i * 0.14)),
  defeat: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.36, 'sine', 0.11, 0, i * 0.17)),
};

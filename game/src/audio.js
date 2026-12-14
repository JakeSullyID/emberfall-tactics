// Synthesised sound effects with WebAudio — no audio files, everything is oscillators and noise.
// The context is created on the first user gesture, as browsers require.

let ctx = null;
let muted = false;

export function setMuted(value) { muted = value; }
export function isMuted() { return muted; }

function ensureContext() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
  amp.gain.setValueAtTime(gain, t0);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + dur + 0.02);
}

function noise(dur, gain = 0.1, delay = 0) {
  const ac = ensureContext();
  if (!ac || muted) return;
  const t0 = ac.currentTime + delay;
  const buffer = ac.createBuffer(1, Math.max(1, ac.sampleRate * dur), ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = ac.createBufferSource();
  src.buffer = buffer;
  const amp = ac.createGain();
  amp.gain.value = gain;
  const filter = ac.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 900;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start(t0);
}

// sfx(name): select, move, swing, hit, crit, miss, heal, blast, death, turn, victory, defeat.
export function sfx(name) {
  if (muted) return;
  switch (name) {
    case 'select': tone(660, 0.07, 'triangle', 0.07); break;
    case 'move': tone(220, 0.1, 'sine', 0.05, 300); break;
    case 'swing': noise(0.12, 0.06); tone(520, 0.12, 'sawtooth', 0.03, 180); break;
    case 'hit': noise(0.16, 0.16); tone(140, 0.18, 'square', 0.09, 70); break;
    case 'crit': noise(0.22, 0.2); tone(880, 0.2, 'square', 0.08, 220); tone(1320, 0.16, 'triangle', 0.07, null, 0.05); break;
    case 'miss': tone(420, 0.14, 'sine', 0.05, 240); break;
    case 'heal': tone(523, 0.16, 'sine', 0.08); tone(659, 0.16, 'sine', 0.08, null, 0.09); tone(784, 0.22, 'sine', 0.08, null, 0.18); break;
    case 'blast': noise(0.4, 0.22); tone(90, 0.42, 'sawtooth', 0.12, 40); break;
    case 'death': tone(320, 0.4, 'triangle', 0.1, 60); break;
    case 'turn': tone(494, 0.1, 'triangle', 0.07); tone(740, 0.13, 'triangle', 0.07, null, 0.09); break;
    case 'victory': [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.3, 'triangle', 0.1, null, i * 0.14)); break;
    case 'defeat': [392, 330, 262, 196].forEach((f, i) => tone(f, 0.34, 'triangle', 0.1, null, i * 0.17)); break;
    default: break;
  }
}

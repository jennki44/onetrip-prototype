/* Built-in film music, made live with Web Audio. Stands in for a licensed library: each track has a mood, tempo
   (TRACK_BPM, used to cut scenes on the beat) and its own instruments.

   bus ─┬─ dry ─────────────────┐
        └─ send ─▶ reverb ──────┴─▶ tone (low-pass) ─▶ compressor ─▶ master (volume + fades) ─▶ speakers
   Drums go straight to the compressor so the reverb stays on the melody.                               */
import { TRACK_BPM, type TrackId } from "./scenes";

type Chord = number[]; // [bass, ...voicing] as MIDI notes
type Style = { send: number; vol: number; lp: number; swing?: number; prog: Chord[]; step: (s: number, c: Chord, at: number, bar: number, stepDur: number) => void };

let ac: AudioContext | null = null;
let bus: GainNode, comp: DynamicsCompressorNode, master: GainNode | null = null;
let loop: ReturnType<typeof setInterval> | undefined; let current: TrackId | null = null; let baseVol = 0.8;
const ksCache: Record<number, AudioBuffer> = {}; let noiseCache: AudioBuffer | null = null; let irCache: AudioBuffer | null = null;
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

function noiseBuf(a: AudioContext) {
  if (noiseCache) return noiseCache;
  const b = a.createBuffer(1, a.sampleRate, a.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (noiseCache = b);
}
function impulse(a: AudioContext) {
  if (irCache) return irCache;
  const len = Math.round(a.sampleRate * 2.6), b = a.createBuffer(2, len, a.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  return (irCache = b);
}
/** Plucked string (Karplus-Strong), rendered once per note and cached. */
function ksBuf(a: AudioContext, m: number) {
  if (ksCache[m]) return ksCache[m];
  const sr = a.sampleRate, n = Math.round(sr / hz(m)), len = Math.round(sr * 1.8), b = a.createBuffer(1, len, sr), d = b.getChannelData(0);
  const ring = new Float32Array(n); for (let i = 0; i < n; i++) ring[i] = Math.random() * 2 - 1;
  let p = 0; for (let i = 0; i < len; i++) { const nx = (p + 1) % n; d[i] = ring[p]; ring[p] = (ring[p] + ring[nx]) * 0.4985; p = nx; }
  return (ksCache[m] = b);
}
function env(node: AudioNode, at: number, vol: number, attack: number, len: number, dest: AudioNode = bus) {
  const g = ac!.createGain();
  g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + attack); g.gain.exponentialRampToValueAtTime(0.0005, at + len);
  node.connect(g).connect(dest);
}
function piano(m: number, at: number, vol: number, len = 2.4) {
  const a = ac!, f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(3200, at); f.frequency.exponentialRampToValueAtTime(900, at + len);
  env(f, at, vol, 0.006, len);
  ([[1, 1], [2, 0.42], [3, 0.16], [4, 0.07]] as const).forEach(([h, amp], k) => {
    const o = a.createOscillator(), g = a.createGain(); o.frequency.value = hz(m) * h * (1 + k * 0.0007); g.gain.value = amp;
    o.connect(g).connect(f); o.start(at); o.stop(at + len + 0.05);
  });
}
function pad(notes: number[], at: number, len: number, vol: number) {
  const a = ac!, f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1100; f.Q.value = 0.5;
  const g = a.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + len * 0.35); g.gain.setValueAtTime(vol, at + len * 0.8); g.gain.linearRampToValueAtTime(0, at + len + 0.6);
  f.connect(g).connect(bus);
  notes.forEach(m => [-7, 7].forEach(c => { const o = a.createOscillator(); o.type = "sawtooth"; o.frequency.value = hz(m); o.detune.value = c; o.connect(f); o.start(at); o.stop(at + len + 0.7); }));
}
function pluck(m: number, at: number, vol: number) { const a = ac!, s = a.createBufferSource(); s.buffer = ksBuf(a, m); const f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 3800; s.connect(f); env(f, at, vol, 0.002, 1.7); s.start(at); }
function bass(m: number, at: number, len: number, vol: number) {
  const a = ac!, o = a.createOscillator(), o2 = a.createOscillator(), f = a.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 500;
  o.frequency.value = hz(m); o2.type = "triangle"; o2.frequency.value = hz(m);
  o.connect(f); o2.connect(f); env(f, at, vol, 0.01, len); [o, o2].forEach(x => { x.start(at); x.stop(at + len + 0.05); });
}
function kick(at: number, vol: number, low = 1) {
  const o = ac!.createOscillator(); o.frequency.setValueAtTime(130 * low, at); o.frequency.exponentialRampToValueAtTime(42 * low, at + 0.16);
  env(o, at, vol, 0.002, low < 1 ? 0.9 : 0.35, comp); o.start(at); o.stop(at + 1);
}
function noise(at: number, vol: number, type: BiquadFilterType, freq: number, len: number, dest?: AudioNode) {
  const a = ac!, s = a.createBufferSource(); s.buffer = noiseBuf(a); const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  s.connect(f); env(f, at, vol, 0.001, len, dest); s.start(at, Math.random() * 0.5); s.stop(at + len + 0.05);
}
const hat = (at: number, vol: number, len = 0.05) => noise(at, vol, "highpass", 7500, len, comp);
const snare = (at: number, vol: number) => noise(at, vol, "bandpass", 1900, 0.16);

/* One bar = 16 sixteenth-steps; each style says what plays on each step. */
const STYLE: Record<TrackId, Style> = {
  warm: { send: 0.45, vol: 0.95, lp: 6000, prog: [[48, 60, 64, 67], [43, 59, 62, 67], [45, 60, 64, 69], [41, 60, 65, 69]],
    step(s, c, at, bar, st) {
      if (s === 0) { piano(c[0], at, 0.32, 3.5); piano(c[0] + 12, at, 0.18, 3); pad(c.slice(1), at, st * 16, 0.018); }
      if (s % 4 === 0) piano(c[1 + (s / 4) % 3] + (s === 12 ? 12 : 0), at, 0.2);
      if (s === 0 || s === 10) piano(c[3] + 12 + (bar % 2 && s === 10 ? 2 : 0), at, 0.22, 3);
    } },
  cine: { send: 0.6, vol: 0.9, lp: 7000, prog: [[45, 57, 60, 64], [41, 57, 60, 65], [48, 55, 60, 64], [43, 55, 59, 62]],
    step(s, c, at, bar, st) {
      if (s === 0) { pad([...c.slice(1), c[1] + 12], at, st * 16, 0.03 + Math.min(bar, 8) * 0.004); bass(c[0] - 12, at, st * 16, 0.32); piano(c[3] + 12, at, 0.24, 4); }
      if (s === 8) piano(c[2] + 12, at, 0.2, 3);
      if (bar >= 2 && (s === 0 || (bar >= 6 && s === 8))) kick(at, 0.55, 0.6);
      if (bar >= 4 && s % 2 === 0) piano(c[1] + 24, at, 0.05 + (bar >= 8 ? 0.03 : 0), 0.6);
    } },
  road: { send: 0.3, vol: 0.85, lp: 9000, prog: [[43, 55, 59, 62, 67], [38, 54, 57, 62, 66], [40, 55, 59, 64, 67], [36, 55, 60, 64, 67]],
    step(s, c, at) {
      if ([0, 3, 6, 8, 10, 12, 14].includes(s)) { const up = s === 6 || s === 14; const ns = up ? c.slice(1).reverse() : c.slice(1); ns.forEach((m, k) => pluck(m, at + k * 0.012, s % 4 === 0 ? 0.32 : 0.2)); }
      if (s === 0 || s === 8) { bass(c[0], at, 0.5, 0.35); kick(at, 0.35); }
      if (s % 2 === 0) hat(at, s % 4 === 2 ? 0.07 : 0.035, 0.04);
      if (s === 4 || s === 12) snare(at, 0.08);
    } },
  cafe: { send: 0.3, vol: 1, lp: 2600, swing: 0.33, prog: [[38, 53, 57, 60, 64], [43, 53, 57, 59, 64], [36, 52, 55, 59, 64], [45, 55, 60, 64, 67]],
    step(s, c, at) {
      if (s === 0 || s === 7) c.slice(1).forEach((m, k) => piano(m, at + k * 0.008, s ? 0.11 : 0.15, 1.8));
      if (s === 0 || s === 10) { bass(c[0], at, 0.6, 0.38); kick(at, 0.5); }
      if (s === 4 || s === 12) snare(at, 0.16);
      if (s % 2 === 0) hat(at, 0.05);
      if (s === 14) piano(c[4] + 12, at, 0.08, 1.2);
    } },
  pop: { send: 0.25, vol: 0.75, lp: 12000, prog: [[38, 62, 66, 69], [45, 61, 64, 69], [47, 62, 66, 71], [43, 62, 67, 71]],
    step(s, c, at, bar, st) {
      if (s % 4 === 0) kick(at, 0.6);
      if (s === 4 || s === 12) { snare(at, 0.22); hat(at, 0.06, 0.12); }
      if (s % 4 === 2) hat(at, 0.09, 0.09);
      if (s % 2 === 0) { bass(c[0] + (s % 4 ? 12 : 0), at, st * 1.6, 0.3); pluck(c[1 + (s / 2) % 3] + 12, at, 0.2); }
      if (s === 0) pad(c.slice(1), at, st * 16, 0.012);
    } },
};

/* iPhone: Web Audio is silenced by the ring/silent switch, but media (like a video) is not.
   Ask for "playback" (Safari 17+), and keep a silent <audio> loop running while the film plays (older iOS),
   so the film's music plays like a video's sound. Both must start inside a tap. */
let keepAlive: HTMLAudioElement | null = null;
function silentWav() {
  const n = 4000, b = new ArrayBuffer(44 + n), v = new DataView(b), w = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + n, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b], { type: "audio/wav" }));
}
function asMedia() {
  try { const nav = navigator as Navigator & { audioSession?: { type: string } }; if (nav.audioSession) nav.audioSession.type = "playback"; } catch { /* not supported */ }
  try {
    if (!keepAlive) { keepAlive = new Audio(silentWav()); keepAlive.loop = true; keepAlive.setAttribute("playsinline", ""); }
    void keepAlive.play().catch(() => { /* blocked outside a tap: Web Audio still plays when the switch is off */ });
  } catch { /* no media element */ }
}
const quietMedia = () => { keepAlive?.pause(); };

/** Start a track from its first bar (volume starts at 0; call setLevel to fade in). Returns false if audio isn't available. */
export function startTrack(id: TrackId | null): boolean {
  stopTrack(); if (!id) return false;
  asMedia();
  try { ac ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)(); } catch { return false; }
  if (ac.state === "suspended") void ac.resume();
  const S = STYLE[id], stepDur = 60 / TRACK_BPM[id] / 4; current = id; baseVol = S.vol;
  master = ac.createGain(); master.gain.value = 0; master.connect(ac.destination);
  comp = ac.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 3; comp.connect(master);
  const tone = ac.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = S.lp; tone.connect(comp);
  bus = ac.createGain(); bus.connect(tone);
  const rv = ac.createConvolver(); rv.buffer = impulse(ac); const send = ac.createGain(); send.gain.value = S.send; bus.connect(send).connect(rv).connect(tone);
  let step = 0, next = ac.currentTime + 0.08;
  const sched = () => {
    while (ac && next < ac.currentTime + 0.25) {
      const s = step % 16, bar = Math.floor(step / 16);
      S.step(s, S.prog[bar % S.prog.length], next + (S.swing && s % 2 === 1 ? stepDur * S.swing : 0), bar, stepDur);
      next += stepDur; step++;
    }
  };
  sched(); loop = setInterval(sched, 40);
  return true;
}
export function stopTrack() {
  clearInterval(loop); current = null; quietMedia();
  if (master && ac) { const m = master; m.gain.setTargetAtTime(0, ac.currentTime, 0.05); setTimeout(() => { try { m.disconnect(); } catch { /* already gone */ } }, 400); }
  master = null;
}
/** Volume 0..1 of the track's own level (used for fades and mute). */
export function setLevel(x: number) { if (master && ac) master.gain.setTargetAtTime(baseVol * Math.max(0, Math.min(1, x)), ac.currentTime, 0.08); }
export const playingTrack = () => current;
export function pauseAudio() { quietMedia(); if (ac?.state === "running") void ac.suspend(); }
export function resumeAudio() { if (current) asMedia(); if (ac?.state === "suspended") void ac.resume(); }

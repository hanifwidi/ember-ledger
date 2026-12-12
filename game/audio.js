// audio.js — small procedural WebAudio bleeps for Ember Ledger.
// Paper shuffles for cards, a coin chime for Collect, a low thud
// for hits, a tick for Interest. Everything is guarded: audio
// starts on the first user gesture and any failure is silent.

let ctx = null;
let enabled = true;

export function initAudio() {
  if (ctx || !enabled) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { enabled = false; return; }
    ctx = new AC();
  } catch {
    enabled = false;
  }
}

function tone(freq, start, dur, type, gainPeak) {
  if (!ctx) return;
  try {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.value = freq;
    const t0 = ctx.currentTime + (start || 0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(gainPeak || 0.12, t0 + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  } catch {
    // Audio is decoration; never let it break the game.
  }
}

export function sfxPlayCard() {
  tone(620, 0, 0.09, 'triangle', 0.08);
  tone(840, 0.04, 0.08, 'triangle', 0.06);
}

export function sfxCollect() {
  tone(990, 0, 0.1, 'sine', 0.12);
  tone(1320, 0.07, 0.12, 'sine', 0.12);
  tone(1760, 0.14, 0.18, 'sine', 0.1);
}

export function sfxHit() {
  tone(130, 0, 0.16, 'sawtooth', 0.14);
  tone(90, 0.02, 0.2, 'square', 0.08);
}

export function sfxInterest() {
  tone(520, 0, 0.07, 'square', 0.05);
  tone(660, 0.06, 0.07, 'square', 0.05);
}

export function sfxDebt() {
  tone(300, 0, 0.1, 'triangle', 0.09);
  tone(240, 0.07, 0.12, 'triangle', 0.09);
}

export function sfxBurn() {
  tone(180, 0, 0.22, 'sawtooth', 0.1);
  tone(420, 0.05, 0.18, 'sawtooth', 0.06);
}

export function sfxVictory() {
  tone(523, 0, 0.16, 'triangle', 0.12);
  tone(659, 0.12, 0.16, 'triangle', 0.12);
  tone(784, 0.24, 0.3, 'triangle', 0.13);
}

export function sfxDefeat() {
  tone(392, 0, 0.25, 'triangle', 0.12);
  tone(311, 0.2, 0.25, 'triangle', 0.12);
  tone(233, 0.4, 0.45, 'triangle', 0.12);
}

export function sfxForEvents(events) {
  for (const ev of events) {
    if (ev.kind === 'collect' || ev.kind === 'invoice') sfxCollect();
    else if (ev.kind === 'interest') sfxInterest();
    else if (ev.kind === 'damage' || ev.kind === 'playerDamage') sfxHit();
    else if (ev.kind === 'debt') sfxDebt();
    else if (ev.kind === 'burned') sfxBurn();
    else if (ev.kind === 'victory') sfxVictory();
    else if (ev.kind === 'defeat') sfxDefeat();
  }
}

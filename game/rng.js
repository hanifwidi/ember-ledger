// rng.js — seeded randomness for Ember Ledger.
// One mulberry32 stream drives map generation, deck shuffles, draft
// offers and shop stock, so a run seed fully determines a run.
// The engine carries the stream state as a plain number on the game
// state, which keeps combat reproducible in Node tests and replays.

export function seedFromString(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function nextRandom(state) {
  // mulberry32 step; state.rng is the 32-bit stream position.
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randInt(state, lo, hi) {
  return lo + Math.floor(nextRandom(state) * (hi - lo + 1));
}

export function pickRandom(state, list) {
  return list[Math.floor(nextRandom(state) * list.length)];
}

export function shuffleInPlace(state, list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

// Weighted choice for draft rarities and shop stock.
export function pickWeighted(state, entries) {
  let total = 0;
  for (const entry of entries) total += entry.weight;
  let roll = nextRandom(state) * total;
  for (const entry of entries) {
    roll -= entry.weight;
    if (roll < 0) return entry.value;
  }
  return entries[entries.length - 1].value;
}

// balance.js — every run-level tuning number for Ember Ledger.
// Card numbers live in cards.js, enemy numbers in enemies.js and
// relic numbers in relics.js; this file holds the shared rules:
// player vitals, the interest formula, collect payouts, draft
// weights, shop prices and floor scaling.

export const PLAYER_MAX_HP = 70;
export const HAND_SIZE = 5;
export const SEALS_PER_TURN = 3;
export const STARTING_COINS = 30;

export const COLLECT_BONUS_THRESHOLD = 20; // collect at least this for the bonus
export const COLLECT_BONUS_DRAW = 1;
export const COLLECT_BONUS_SEALS = 1;

export const TOWER_FLOORS = 12; // floor 12 holds the boss
export const REST_HEAL = 21; // 30% of 70 max HP
export const REMOVE_CARD_BASE_PRICE = 40;
export const REMOVE_CARD_PRICE_STEP = 20;
export const RELIC_SHOP_PRICE = 95;

// Rarity weights rolled per draft/shop slot (Common/Uncommon/Rare).
export const DRAFT_WEIGHTS_NORMAL = { common: 65, uncommon: 30, rare: 5 };
export const DRAFT_WEIGHTS_ELITE = { common: 30, uncommon: 50, rare: 20 };
export const SHOP_WEIGHTS = { common: 65, uncommon: 30, rare: 5 };
export const CARD_PRICES = { common: 35, uncommon: 55, rare: 85 };
export const VICTORY_COINS = { fight: 8, elite: 18, boss: 30 };

// Interest is 25%: zero Debt accrues zero interest even with Rate
// stacks; otherwise max(1, ceil(D/4)) plus the Rate total.
export function interestGain(debt, rateStacks) {
  if (debt <= 0) return 0;
  return Math.max(1, Math.ceil(debt / 4)) + (rateStacks || 0);
}

export function projectedDebt(debt, rateStacks) {
  return debt + interestGain(debt, rateStacks);
}

export function collectCoins(principal) {
  return Math.ceil(principal / 2);
}

// HP(f) = base + g*(f-1), plus 18 for elites.
export function enemyHp(baseHp, growth, floor, elite) {
  return baseHp + growth * (floor - 1) + (elite ? 18 : 0);
}

// Attack(f) gains +1 every three floors; Strength adds on top.
export function attackScaling(floor) {
  return Math.floor((floor - 1) / 3);
}

export function scoreOfRun(floorsCleared, coinsEarned) {
  return floorsCleared + coinsEarned;
}

// The UI warns before End Turn when the projected post-interest
// Debt would reach the debtor's maximum HP and Default.
export function willDefault(debt, rateStacks, maxHp) {
  return debt > 0 && projectedDebt(debt, rateStacks) >= maxHp;
}

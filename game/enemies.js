// enemies.js — the debtors of the burning archive.
// Each debtor follows a fixed, readable intent cycle starting
// at entry 1: the intent shown above its head is always the
// move it will make. Debtors fight the ledger itself — they Pay
// down Debt, raise Shields against Collect, Curse the deck with
// Bad Debt, and elites Flee with whatever they still owe.
// HP(f) = base + g*(f-1) (+18 elite); Attack(f) adds
// floor((f-1)/3) plus Strength. Shield/Pay/Curse/Strength
// values never scale.

export const ENEMY_DEFS = {
  'receipt-moth': {
    name: 'Receipt Moth', hp: 30, g: 3, shape: 'moth',
    cycle: [
      { kind: 'attack', n: 7 },
      { kind: 'attack', n: 9 },
      { kind: 'strength', n: 2 },
    ],
  },
  'vault-bailiff': {
    name: 'Vault Bailiff', hp: 34, g: 3, shape: 'bailiff',
    cycle: [
      { kind: 'shield', n: 10 },
      { kind: 'attack', n: 9 },
      { kind: 'attack', n: 8 },
    ],
  },
  'tithe-rat': {
    name: 'Tithe Rat', hp: 32, g: 3, shape: 'rat',
    cycle: [
      { kind: 'pay', n: 5 },
      { kind: 'attack', n: 8 },
      { kind: 'attack', n: 10 },
    ],
  },
  'notary-of-soot': {
    name: 'Notary of Soot', hp: 36, g: 3, shape: 'notary',
    cycle: [
      { kind: 'curse', n: 1 },
      { kind: 'attack', n: 11 },
      { kind: 'attack', n: 8 },
      { kind: 'pay', n: 8 },
    ],
  },
  'brass-underwriter': {
    name: 'Brass Underwriter', hp: 40, g: 3, shape: 'underwriter',
    cycle: [
      { kind: 'strength', n: 3 },
      { kind: 'attack', n: 8 },
      { kind: 'shield', n: 8 },
      { kind: 'attack', n: 11 },
    ],
  },
  'escrow-hare': {
    name: 'Escrow Hare', hp: 33, g: 3, shape: 'hare',
    cycle: [
      { kind: 'attack', n: 8 },
      { kind: 'pay', n: 8 },
      { kind: 'attack', n: 10 },
    ],
    eliteCycle: [
      { kind: 'attack', n: 11 },
      { kind: 'pay', n: 10 },
      { kind: 'attack', n: 13 },
      { kind: 'strength', n: 3 },
      { kind: 'attack', n: 14 },
      { kind: 'flee', n: 1 },
    ],
  },
  'warrant-jackal': {
    name: 'Warrant Jackal', hp: 38, g: 3, shape: 'jackal',
    cycle: [
      { kind: 'shield', n: 7 },
      { kind: 'attack', n: 10 },
      { kind: 'curse', n: 1 },
      { kind: 'attack', n: 9 },
    ],
    eliteCycle: [
      { kind: 'shield', n: 12 },
      { kind: 'attack', n: 13 },
      { kind: 'curse', n: 1 },
      { kind: 'attack', n: 15 },
      { kind: 'attack', n: 12 },
      { kind: 'flee', n: 1 },
    ],
  },
  'first-creditor': {
    name: 'The First Creditor', hp: 80, g: 4, shape: 'creditor', boss: true,
    cycle: [
      { kind: 'attack', n: 12 },
      { kind: 'shield', n: 14 },
      { kind: 'attack', n: 22, final: true },
      { kind: 'pay', n: 16 },
      { kind: 'attack', n: 14 },
    ],
  },
};

export const NORMAL_ENEMIES = [
  'receipt-moth', 'vault-bailiff', 'tithe-rat', 'notary-of-soot',
  'brass-underwriter', 'escrow-hare', 'warrant-jackal',
];
export const ELITE_ENEMIES = ['escrow-hare', 'warrant-jackal'];
export const BOSS_ENEMY = 'first-creditor';

// The FINAL DEMAND entry: base 22 (25 at floor 12 with scaling),
// reduced to base 6 (9 at floor 12) by a 20+ principal Collect.
export const FINAL_DEMAND_BASE = 22;
export const FINAL_DEMAND_REDUCED_BASE = 6;

export function intentLabel(intent, effectiveAttack) {
  switch (intent.kind) {
    case 'attack':
      if (intent.final) return 'FINAL DEMAND ' + effectiveAttack;
      return 'ATTACK ' + effectiveAttack;
    case 'shield': return 'SHIELD ' + intent.n;
    case 'pay': return 'PAY ' + intent.n;
    case 'curse': return 'CURSE ' + (intent.n || 1);
    case 'strength': return 'STRENGTH +' + intent.n;
    case 'flee': return 'FLEE';
    default: return intent.kind;
  }
}

// One line of flavour per debtor, shown in the combat log when
// the fight opens so each debtor reads as a character, not a stat.
export const ENEMY_FLAVOUR = {
  'receipt-moth': 'It eats receipts and owes for every wingbeat.',
  'vault-bailiff': 'He seizes first and reads the contract later.',
  'tithe-rat': 'Small paws, quick payments, quicker lies.',
  'notary-of-soot': 'Every signature it stamps is written in ash.',
  'brass-underwriter': 'It insured the tower against exactly this fire.',
  'escrow-hare': 'Fast feet, faster paperwork. Do not let it bolt.',
  'warrant-jackal': 'It serves warrants with its teeth.',
  'first-creditor': 'The first name in the ledger. The last account to settle.',
};

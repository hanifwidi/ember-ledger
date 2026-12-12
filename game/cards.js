// cards.js — the 28-card contract pool of Ember Ledger.
// Each card is a clause the collector plays: Writs impose Debt,
// Receipts collect it, Reserves defend and draw, Pacts persist.
// Numbers live here and only here; engine.js interprets the
// effect fields. `up` holds the upgraded overrides granted at
// rest sites. The Bad Debt curse is not part of the 28.

export const CARD_DEFS = {
  // ---- starters (deck: 4 Till Writ, 3 Escrow Fold, 2 Red Indenture, 1 Closing Stamp)
  'till-writ': {
    name: 'Till Writ', cost: 1, rarity: 'starter', type: 'Receipt', target: 'enemy',
    text: 'Open a separate INVOICE 6 and Collect it at once: 6 damage, +3 coins. Not a full-balance Collect.',
    invoice: 6, debtTouching: false,
    up: { invoice: 9, text: 'Open a separate INVOICE 9 and Collect it at once: 9 damage, +5 coins. Not a full-balance Collect.' },
  },
  'escrow-fold': {
    name: 'Escrow Fold', cost: 1, rarity: 'starter', type: 'Reserve', target: 'self',
    text: 'Gain 5 Block.', block: 5, debtTouching: false,
    up: { block: 8, text: 'Gain 8 Block.' },
  },
  'red-indenture': {
    name: 'Red Indenture', cost: 1, rarity: 'starter', type: 'Writ', target: 'enemy',
    text: 'Impose 6 Debt.', debt: 6, debtTouching: true,
    up: { debt: 10, text: 'Impose 10 Debt.' },
  },
  'closing-stamp': {
    name: 'Closing Stamp', cost: 1, rarity: 'starter', type: 'Receipt', target: 'enemy',
    text: 'Collect the full Debt balance as damage and coins.',
    collectFull: true, debtTouching: true,
    up: { cost: 0, text: 'Collect the full Debt balance as damage and coins.' },
  },
  // ---- commons
  'penny-lien': {
    name: 'Penny Lien', cost: 0, rarity: 'common', type: 'Writ', target: 'enemy',
    text: 'Impose 3 Debt.', debt: 3, debtTouching: true,
    up: { debt: 5, text: 'Impose 5 Debt.' },
  },
  'double-signature': {
    name: 'Double Signature', cost: 2, rarity: 'common', type: 'Writ', target: 'enemy',
    text: 'Impose 14 Debt.', debt: 14, debtTouching: true,
    up: { debt: 18, text: 'Impose 18 Debt.' },
  },
  'surety-slip': {
    name: 'Surety Slip', cost: 1, rarity: 'common', type: 'Writ', target: 'enemy',
    text: 'Impose 4 Debt. Gain 4 Block.', debt: 4, block: 4, debtTouching: true,
    up: { debt: 6, block: 6, text: 'Impose 6 Debt. Gain 6 Block.' },
  },
  'usury-ink': {
    name: 'Usury Ink', cost: 1, rarity: 'common', type: 'Writ', target: 'enemy',
    text: 'Impose 3 Debt. +2 Rate.', debt: 3, rate: 2, debtTouching: true,
    up: { debt: 5, rate: 3, text: 'Impose 5 Debt. +3 Rate.' },
  },
  'liability-cap': {
    name: 'Liability Cap', cost: 1, rarity: 'common', type: 'Reserve', target: 'self',
    text: 'Gain 6 Block, +4 more if Debt is 10 or more.',
    block: 6, blockBonusAtDebt: 10, blockBonus: 4, debtTouching: true,
    up: { block: 8, blockBonus: 6, text: 'Gain 8 Block, +6 more if Debt is 10 or more.' },
  },
  'dunning-letter': {
    name: 'Dunning Letter', cost: 1, rarity: 'common', type: 'Writ', target: 'enemy',
    text: 'Impose 5 Debt. Draw 1 card.', debt: 5, draw: 1, debtTouching: true,
    up: { debt: 8, text: 'Impose 8 Debt. Draw 1 card.' },
  },
  'secured-receipt': {
    name: 'Secured Receipt', cost: 2, rarity: 'common', type: 'Receipt', target: 'enemy',
    text: 'Collect the full Debt balance. Gain 7 Block.',
    collectFull: true, blockAfter: 7, debtTouching: true,
    up: { blockAfter: 11, text: 'Collect the full Debt balance. Gain 11 Block.' },
  },
  'grace-petition': {
    name: 'Grace Petition', cost: 1, rarity: 'common', type: 'Writ', target: 'enemy',
    text: 'Apply 1 Weak. Gain 4 Block.', weak: 1, block: 4, debtTouching: false,
    up: { weak: 2, block: 5, text: 'Apply 2 Weak. Gain 5 Block.' },
  },
  'folio-tabs': {
    name: 'Folio Tabs', cost: 1, rarity: 'common', type: 'Reserve', target: 'self',
    text: 'Draw 2 cards.', draw: 2, debtTouching: false,
    up: { draw: 3, text: 'Draw 3 cards.' },
  },
  'small-claims': {
    name: 'Small Claims', cost: 1, rarity: 'common', type: 'Receipt', target: 'enemy',
    text: 'Collect the full Debt balance. Draw 1 card if the principal was 9 or less.',
    collectFull: true, drawIfPrincipalAtMost: 9, debtTouching: true,
    up: { drawIfPrincipalAtMost: 15, text: 'Collect the full Debt balance. Draw 1 card if the principal was 15 or less.' },
  },
  // ---- uncommons
  'burn-notice': {
    name: 'Burn Notice', cost: 2, rarity: 'uncommon', type: 'Receipt', target: 'enemy',
    text: 'Apply 1 Vulnerable, then Collect the full Debt balance.',
    vulnerable: 1, collectFull: true, debtTouching: true,
    up: { cost: 1, text: 'Apply 1 Vulnerable, then Collect the full Debt balance.' },
  },
  'penalty-rider': {
    name: 'Penalty Rider', cost: 1, rarity: 'uncommon', type: 'Writ', target: 'enemy',
    text: 'Impose 4 Debt. Apply 1 Vulnerable.', debt: 4, vulnerable: 1, debtTouching: true,
    up: { debt: 7, vulnerable: 2, text: 'Impose 7 Debt. Apply 2 Vulnerable.' },
  },
  'garnish-wages': {
    name: 'Garnish Wages', cost: 1, rarity: 'uncommon', type: 'Writ', target: 'enemy',
    text: 'Impose 8 Debt, doubled to 16 if the debtor intends to Pay.',
    debt: 8, payDebt: 16, debtTouching: true,
    up: { debt: 11, payDebt: 22, text: 'Impose 11 Debt, doubled to 22 if the debtor intends to Pay.' },
  },
  'asset-seizure': {
    name: 'Asset Seizure', cost: 1, rarity: 'uncommon', type: 'Receipt', target: 'enemy',
    text: 'Remove 8 enemy Block, then Collect the full Debt balance.',
    removeBlock: 8, collectFull: true, debtTouching: true,
    up: { removeBlock: 16, text: 'Remove 16 enemy Block, then Collect the full Debt balance.' },
  },
  'revolving-claim': {
    name: 'Revolving Claim', cost: 1, rarity: 'uncommon', type: 'Receipt', target: 'enemy',
    text: 'Collect the full Debt balance. If the debtor survives, impose 5 Debt.',
    collectFull: true, debtIfSurvives: 5, debtTouching: true,
    up: { debtIfSurvives: 8, text: 'Collect the full Debt balance. If the debtor survives, impose 8 Debt.' },
  },
  'early-accrual': {
    name: 'Early Accrual', cost: 1, rarity: 'uncommon', type: 'Writ', target: 'enemy',
    text: 'Debt grows by ceil(Debt/4) + Rate at once. This does not trigger a Default check.',
    earlyAccrual: true, debtTouching: true,
    up: { cost: 0, text: 'Debt grows by ceil(Debt/4) + Rate at once. This does not trigger a Default check.' },
  },
  'redline-option': {
    name: 'Redline Option', cost: 0, rarity: 'uncommon', type: 'Reserve', target: 'self',
    text: 'Cancel 5 Debt to gain 9 Block. Requires Debt 5 or more. Cancelling pays no coins.',
    cancelDebt: 5, cancelBlock: 9, debtTouching: true,
    up: { cancelBlock: 13, text: 'Cancel 5 Debt to gain 13 Block. Requires Debt 5 or more. Cancelling pays no coins.' },
  },
  'receipt-index': {
    name: 'Receipt Index', cost: 1, rarity: 'uncommon', type: 'Reserve', target: 'self',
    text: 'Draw the first full-balance Receipt in your draw pile (not Till Writ). Exhaust.',
    receiptIndex: true, exhaust: true, debtTouching: true,
    up: { cost: 0, text: 'Draw the first full-balance Receipt in your draw pile (not Till Writ). Exhaust.' },
  },
  // ---- rares
  'liquidation-bell': {
    name: 'Liquidation Bell', cost: 2, rarity: 'rare', type: 'Receipt', target: 'enemy',
    text: 'Impose 10 Debt, then Collect the full balance. Legal even at Debt 0.',
    debtThenCollect: 10, collectFull: true, debtTouching: true,
    up: { debtThenCollect: 14, text: 'Impose 14 Debt, then Collect the full balance. Legal even at Debt 0.' },
  },
  'cinder-trust': {
    name: 'Cinder Trust', cost: 1, rarity: 'rare', type: 'Pact', target: 'self',
    text: 'Pact: at each turn start, impose 4 Debt. Persists all combat; stacks.',
    pact: 'cinder', pactValue: 4, debtTouching: true,
    up: { pactValue: 6, text: 'Pact: at each turn start, impose 6 Debt. Persists all combat; stacks.' },
  },
  'silent-guarantor': {
    name: 'Silent Guarantor', cost: 1, rarity: 'rare', type: 'Pact', target: 'self',
    text: 'Pact: gain 5 Block on your first full-balance Collect each turn. Persists; stacks.',
    pact: 'silent', pactValue: 5, debtTouching: true,
    up: { pactValue: 8, text: 'Pact: gain 8 Block on your first full-balance Collect each turn. Persists; stacks.' },
  },
  'majority-stake': {
    name: 'Majority Stake', cost: 2, rarity: 'rare', type: 'Receipt', target: 'enemy',
    text: 'Debt grows by ceil(Debt/2), then Collect the full balance.',
    growNum: 1, growDen: 2, collectFull: true, debtTouching: true,
    up: { growNum: 3, growDen: 4, text: 'Debt grows by ceil(3*Debt/4), then Collect the full balance.' },
  },
  'motion-to-stay': {
    name: 'Motion to Stay', cost: 2, rarity: 'rare', type: 'Writ', target: 'enemy',
    text: 'Cancel the current enemy intent: the debtor does nothing this turn and its intent advances. Exhaust.',
    cancelIntent: true, exhaust: true, debtTouching: false,
    up: { cost: 1, text: 'Cancel the current enemy intent: the debtor does nothing this turn and its intent advances. Exhaust.' },
  },
  'black-ink-advance': {
    name: 'Black Ink Advance', cost: 0, rarity: 'rare', type: 'Reserve', target: 'self',
    text: 'Draw 2 cards. +2 Seals. Add 1 Bad Debt to your discard pile. Exhaust.',
    draw: 2, sealsGain: 2, addBadDebt: 1, exhaust: true, debtTouching: false,
    up: { draw: 3, text: 'Draw 3 cards. +2 Seals. Add 1 Bad Debt to your discard pile. Exhaust.' },
  },
  // ---- curse (not draftable, not counted in the 28)
  'bad-debt': {
    name: 'Bad Debt', cost: 0, rarity: 'curse', type: 'Curse', target: 'self',
    text: 'Unplayable. A write-off that clogs the hand. Removable at the shop.',
    unplayable: true, debtTouching: false,
  },
};

export const STARTER_DECK = [
  'till-writ', 'till-writ', 'till-writ', 'till-writ',
  'escrow-fold', 'escrow-fold', 'escrow-fold',
  'red-indenture', 'red-indenture', 'closing-stamp',
];

export function cardDef(id, upgraded) {
  const base = CARD_DEFS[id];
  if (!base) throw new Error('unknown card ' + id);
  if (!upgraded) return Object.assign({ id, upgraded: false }, base);
  const merged = Object.assign({ id, upgraded: true }, base, base.up || {});
  merged.name = base.name + '+';
  return merged;
}

// Cards the draft and the shop may offer: everything except the
// starters (already owned) and the Bad Debt curse.
export const DRAFTABLE_CARDS = Object.keys(CARD_DEFS).filter(
  (id) => CARD_DEFS[id].rarity !== 'starter' && CARD_DEFS[id].rarity !== 'curse',
);

export function cardsByRarity(rarity) {
  return DRAFTABLE_CARDS.filter((id) => CARD_DEFS[id].rarity === rarity);
}

// Full-balance Receipts are the Receipts that collect the whole
// Debt balance. Till Writ collects a separate invoice instead,
// so Receipt Index can never fetch it.
export function isFullBalanceReceipt(def) {
  return def.type === 'Receipt' && !!def.collectFull;
}

// How much of the pool touches the Debt balance machine: 22 of
// the 28 impose, grow, collect or read Debt. Till Writ works a
// separate invoice, so it does not count.
export function debtTouchingCards() {
  return Object.keys(CARD_DEFS).filter((id) => CARD_DEFS[id].debtTouching);
}

export function playableCards() {
  return Object.keys(CARD_DEFS).filter((id) => CARD_DEFS[id].rarity !== 'curse');
}

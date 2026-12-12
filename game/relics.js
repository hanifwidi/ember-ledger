// relics.js — eight passive seals the collector can carry.
// Elites drop one relic; the shop sells one. engine.js checks
// these ids at the moments named in each description.

export const RELIC_DEFS = {
  'wax-key': {
    name: 'Wax Key', mark: 'WK',
    text: 'Block 6 on turn 1 of each combat.',
  },
  'copper-nib': {
    name: 'Copper Nib', mark: 'CN',
    text: 'The enemy begins combat with 4 Debt.',
  },
  'ratchet-quill': {
    name: 'Ratchet Quill', mark: 'RQ',
    text: 'The enemy begins combat with 1 Rate.',
  },
  'seal-press': {
    name: 'Seal Press', mark: 'SP',
    text: '+1 Seal on turn 1 of each combat.',
  },
  'white-ribbon': {
    name: 'White Ribbon', mark: 'WR',
    text: 'Draw 1 extra card on turn 1 of each combat.',
  },
  'tax-lantern': {
    name: 'Tax Lantern', mark: 'TL',
    text: 'Heal 3 HP after each combat victory.',
  },
  'brass-scales': {
    name: 'Brass Scales', mark: 'BS',
    text: 'Gain 2 Block whenever you Collect a full balance.',
  },
  'ash-abacus': {
    name: 'Ash Abacus', mark: 'AA',
    text: 'Gain 2 Block at turn end if Debt is 10 or more before interest.',
  },
};

export const RELIC_IDS = Object.keys(RELIC_DEFS);

// run.js — one descent of the tower: the branching map, node
// rewards, drafting, rest sites, the shop and ledger events.
// A run is a plain state object; the UI drives it screen by
// screen and engine.js resolves the fights it starts. Every
// encounter is exactly one enemy.

import { STARTER_DECK, cardDef, cardsByRarity } from './cards.js';
import { ENEMY_DEFS, NORMAL_ENEMIES, ELITE_ENEMIES, BOSS_ENEMY } from './enemies.js';
import { RELIC_IDS } from './relics.js';
import {
  PLAYER_MAX_HP, STARTING_COINS, TOWER_FLOORS, REST_HEAL,
  REMOVE_CARD_BASE_PRICE, REMOVE_CARD_PRICE_STEP, RELIC_SHOP_PRICE,
  DRAFT_WEIGHTS_NORMAL, DRAFT_WEIGHTS_ELITE, SHOP_WEIGHTS,
  CARD_PRICES, VICTORY_COINS, enemyHp, scoreOfRun,
} from './balance.js';
import { seedFromString, nextRandom, randInt, pickRandom, shuffleInPlace } from './rng.js';
import { createCombat } from './engine.js';

export function createRun(seedText) {
  const seed = seedText === undefined || seedText === '' ? 'ember-ledger' : String(seedText);
  const run = {
    seed,
    rng: seedFromString(seed),
    hp: PLAYER_MAX_HP, maxHp: PLAYER_MAX_HP,
    coins: STARTING_COINS, coinsCollected: 0, totalCollected: 0,
    deck: STARTER_DECK.map((id) => ({ id, upgraded: false })),
    relics: [],
    removalsBought: 0,
    map: [], // map[floor] = [{type, next:[indexes into next floor], eliteId?}]
    floor: 0, nodeIndex: -1, visited: [],
    screen: 'map', // map | combat | draft | rest | shop | event | end
    combat: null, combatKind: null, draftOffer: [], shopStock: null, eventState: null,
    floorsCleared: 0, fightsWon: 0, outcome: null,
    lastReward: 0, lastCollection: 0, lastRelic: null,
  };
  buildTowerMap(run);
  return run;
}

// The tower: 11 branching floors of three ledger rooms each
// (three routes), then the First Creditor alone on floor 12.
// Every room opens into one or two rooms above it, so the route
// is a real choice: elites pay relics, rests heal or upgrade,
// shops spend coins. Elite rooms know their debtor in advance
// so the map can preview the fight honestly.
//
// Seeded guarantees keep one honest route through the tower
// always open — Fight, Rest, Fight, Elite, Shop, Fight, Event,
// Fight, Shop, Elite, Rest, Boss — and floor 4 always offers
// the three-way choice of a Fight, the Warrant Jackal elite
// and a Rest. Every node type appears on every map; rooms off
// the guaranteed route stay seed-rolled.
const ROUTE_TYPES = [
  'fight', 'rest', 'fight', 'elite', 'shop', 'fight',
  'event', 'fight', 'shop', 'elite', 'rest',
];

function ensureNodeType(run, row, type, protectIndex) {
  if (row.some((node) => node.type === type)) return;
  const candidates = row.map((_, i) => i).filter((i) => i !== protectIndex);
  const at = candidates[randInt(run, 0, candidates.length - 1)];
  row[at].type = type;
  if (type === 'elite') row[at].eliteId = pickRandom(run, ELITE_ENEMIES);
  else delete row[at].eliteId;
}

export function buildTowerMap(run) {
  run.map = [];
  for (let floor = 1; floor < TOWER_FLOORS; floor++) {
    const row = [];
    for (let i = 0; i < 3; i++) {
      const type = rollNodeType(run, floor);
      const node = { type, next: [] };
      if (type === 'elite') node.eliteId = pickRandom(run, ELITE_ENEMIES);
      row.push(node);
    }
    // Two landings are guaranteed rests: before the mid-tower and
    // before the First Creditor, the climb must offer recovery.
    if (floor === 6 || floor === 10) {
      row[0].type = 'rest';
      delete row[0].eliteId;
    }
    if (floor === 4) {
      // Floor 4 is the three-way choice: a Fight, the Warrant
      // Jackal elite and a Rest, in seed-shuffled order.
      const types = shuffleInPlace(run, ['fight', 'elite', 'rest']);
      row.forEach((node, i) => {
        node.type = types[i];
        if (node.type === 'elite') node.eliteId = 'warrant-jackal';
        else delete node.eliteId;
      });
    } else {
      // The guaranteed route's room type is always on offer.
      ensureNodeType(run, row, ROUTE_TYPES[floor - 1], floor === 6 || floor === 10 ? 0 : -1);
    }
    run.map.push(row);
  }
  run.map.push([{ type: 'boss', next: [] }]);
  for (let floor = 0; floor < TOWER_FLOORS - 1; floor++) {
    const row = run.map[floor];
    const above = run.map[floor + 1];
    row.forEach((node, i) => {
      const links = new Set();
      links.add(Math.min(above.length - 1, i));
      for (let j = 0; j < above.length; j++) {
        if (j !== i && nextRandom(run) < 0.5) links.add(j);
      }
      node.next = [...links].sort((a, b) => a - b);
    });
    // Guarantee every room above is reachable from somewhere.
    above.forEach((_, j) => {
      if (!row.some((node) => node.next.includes(j))) {
        row[randInt(run, 0, row.length - 1)].next.push(j);
      }
    });
    row.forEach((node) => node.next.sort((a, b) => a - b));
  }
  // Link the guaranteed route into one unbroken chain: each
  // route room opens into the next route room, and the floor-3
  // route room opens into all three floor-4 choices.
  const chain = ROUTE_TYPES.map((type, fi) => {
    if (fi === 0) return randInt(run, 0, run.map[0].length - 1);
    return run.map[fi].findIndex((node) => node.type === type);
  });
  for (let fi = 0; fi < chain.length - 1; fi++) {
    const node = run.map[fi][chain[fi]];
    if (!node.next.includes(chain[fi + 1])) {
      node.next.push(chain[fi + 1]);
      node.next.sort((a, b) => a - b);
    }
  }
  run.map[2][chain[2]].next = [0, 1, 2];
}

function rollNodeType(run, floor) {
  if (floor === 1) return 'fight';
  const roll = nextRandom(run);
  if (floor >= 3 && roll < 0.18) return 'elite';
  if (roll < 0.36) return 'rest';
  if (roll < 0.48) return 'shop';
  if (roll < 0.58) return 'event';
  return 'fight';
}

export function reachableNodes(run) {
  if (run.floor === 0) return run.map[0].map((_, i) => i);
  return run.map[run.floor - 1][run.nodeIndex].next;
}

export function chooseNode(run, nodeIndex) {
  if (!reachableNodes(run).includes(nodeIndex)) return { ok: false, why: 'not reachable' };
  run.floor += 1;
  run.nodeIndex = nodeIndex;
  run.visited.push(run.floor + ':' + nodeIndex);
  const node = run.map[run.floor - 1][nodeIndex];
  if (node.type === 'fight' || node.type === 'elite' || node.type === 'boss') {
    startFight(run, node.type, node);
  } else if (node.type === 'rest') {
    run.screen = 'rest';
  } else if (node.type === 'shop') {
    openShop(run);
  } else if (node.type === 'event') {
    openEvent(run);
  }
  return { ok: true, type: node.type };
}

function encounterFor(run, kind, node) {
  if (kind === 'boss') return [{ id: BOSS_ENEMY }];
  if (kind === 'elite') return [{ id: (node && node.eliteId) || pickRandom(run, ELITE_ENEMIES), elite: true }];
  // The archive's first debtors are always Receipt Moths: the
  // floor-1 and floor-3 fights teach the Debt loop against the
  // debtor that eats receipts.
  if (run.floor === 1 || run.floor === 3) return [{ id: 'receipt-moth' }];
  return [{ id: pickRandom(run, NORMAL_ENEMIES) }];
}

export function elitePreview(node, floor) {
  if (!node || node.type !== 'elite') return null;
  const def = ENEMY_DEFS[node.eliteId];
  return { id: node.eliteId, name: def.name, hp: enemyHp(def.hp, def.g, floor, true) };
}

export function startFight(run, kind, node) {
  run.combatKind = kind;
  run.combat = createCombat({
    rng: Math.floor(nextRandom(run) * 4294967296),
    floor: run.floor,
    playerHp: run.hp, playerMaxHp: run.maxHp,
    deck: run.deck, enemies: encounterFor(run, kind, node), relics: run.relics,
  });
  run.screen = 'combat';
}

export function finishCombat(run) {
  const combat = run.combat;
  if (!combat || combat.phase === 'player') return { ok: false };
  run.hp = Math.max(0, combat.player.hp);
  run.coins += combat.coinsGained;
  run.coinsCollected += combat.coinsGained;
  run.totalCollected += combat.totalCollected;
  run.lastCollection = combat.coinsGained;
  run.lastReward = 0;
  run.lastRelic = null;
  // Bad Debt curses taken in combat (Defaults, Curses, Black Ink
  // Advances) stay in the deck; Exhausted cards return.
  for (let i = 0; i < combat.cursesGained; i++) run.deck.push({ id: 'bad-debt', upgraded: false });
  const phase = combat.phase;
  run.combat = null;
  if (phase === 'lost') {
    run.outcome = 'lost';
    run.screen = 'end';
    return { ok: true, outcome: 'lost' };
  }
  run.floorsCleared = Math.max(run.floorsCleared, run.floor);
  if (phase === 'fled') {
    // The debtor escaped: collection coins are kept, but there
    // are no victory coins, no relic and no draft.
    run.screen = 'map';
    return { ok: true, outcome: 'fled', reward: 0 };
  }
  run.fightsWon += 1;
  if (run.relics.includes('tax-lantern')) {
    run.hp = Math.min(run.maxHp, run.hp + 3);
  }
  const reward = VICTORY_COINS[run.combatKind] || VICTORY_COINS.fight;
  run.coins += reward;
  run.coinsCollected += reward;
  run.lastReward = reward;
  if (run.combatKind === 'boss') {
    run.outcome = 'won';
    run.screen = 'end';
    return { ok: true, outcome: 'won', reward };
  }
  if (run.combatKind === 'elite') grantRelic(run);
  run.draftOffer = rollDraft(run);
  run.screen = 'draft';
  return { ok: true, outcome: 'won', reward };
}

// Three choices, rolled per slot: rarity first, then uniform
// among the remaining names of that rarity (no duplicate names
// in one offer).
export function rollOffer(run, weights) {
  const offer = [];
  while (offer.length < 3) {
    const roll = nextRandom(run) * 100;
    let rarity = 'rare';
    if (roll < weights.common) rarity = 'common';
    else if (roll < weights.common + weights.uncommon) rarity = 'uncommon';
    const pool = cardsByRarity(rarity).filter((id) => !offer.includes(id));
    if (!pool.length) continue;
    offer.push(pickRandom(run, pool));
  }
  return offer;
}

export function rollDraft(run) {
  // The floor-3 draft is the collector's first real contract
  // choice, seeded as a teaching offer: impose more Debt,
  // draw through the deck, or burn a balance at half again.
  if (run.floor === 3 && run.combatKind === 'fight') {
    return ['double-signature', 'folio-tabs', 'burn-notice'];
  }
  return rollOffer(run, run.combatKind === 'elite' ? DRAFT_WEIGHTS_ELITE : DRAFT_WEIGHTS_NORMAL);
}

export function takeDraft(run, cardId) {
  if (cardId) run.deck.push({ id: cardId, upgraded: false });
  run.draftOffer = [];
  run.screen = 'map';
  return { ok: true };
}

export function restHeal(run) {
  const healed = Math.min(run.maxHp - run.hp, REST_HEAL);
  run.hp += healed;
  run.floorsCleared = Math.max(run.floorsCleared, run.floor);
  run.screen = 'map';
  return { ok: true, healed };
}

export function restUpgrade(run, deckIndex) {
  const card = run.deck[deckIndex];
  if (!card || card.upgraded || card.id === 'bad-debt') return { ok: false };
  card.upgraded = true;
  run.floorsCleared = Math.max(run.floorsCleared, run.floor);
  run.screen = 'map';
  return { ok: true };
}

export function grantRelic(run, relicId) {
  const unowned = RELIC_IDS.filter((id) => !run.relics.includes(id));
  if (unowned.length === 0) return null;
  const id = relicId && unowned.includes(relicId) ? relicId : pickRandom(run, unowned);
  run.relics.push(id);
  run.lastRelic = id;
  return id;
}

// The shop: three distinct contract cards, one unowned relic,
// and a card-removal service whose price climbs each time.
export function openShop(run) {
  const cards = rollOffer(run, SHOP_WEIGHTS).map((id) => ({
    id, price: CARD_PRICES[cardDef(id, false).rarity], sold: false,
  }));
  const unowned = RELIC_IDS.filter((id) => !run.relics.includes(id));
  run.shopStock = {
    cards,
    relic: unowned.length ? { id: pickRandom(run, unowned), price: RELIC_SHOP_PRICE, sold: false } : null,
  };
  run.screen = 'shop';
}

export function removeCardPrice(run) {
  return REMOVE_CARD_BASE_PRICE + run.removalsBought * REMOVE_CARD_PRICE_STEP;
}

export function buyShopCard(run, slot) {
  const item = run.shopStock.cards[slot];
  if (!item || item.sold || run.coins < item.price) return { ok: false };
  run.coins -= item.price;
  item.sold = true;
  run.deck.push({ id: item.id, upgraded: false });
  return { ok: true };
}

export function buyShopRelic(run) {
  const item = run.shopStock.relic;
  if (!item || item.sold || run.coins < item.price) return { ok: false };
  run.coins -= item.price;
  item.sold = true;
  grantRelic(run, item.id);
  return { ok: true };
}

export function buyCardRemoval(run, deckIndex) {
  const price = removeCardPrice(run);
  if (run.coins < price || !run.deck[deckIndex]) return { ok: false };
  run.coins -= price;
  run.removalsBought += 1;
  run.deck.splice(deckIndex, 1);
  return { ok: true };
}

export function leaveShop(run) {
  run.floorsCleared = Math.max(run.floorsCleared, run.floor);
  run.shopStock = null;
  run.screen = 'map';
}

// Ledger events: short text choices that trade HP, coins, cards
// and curses against each other. Floor 7 always holds the
// Ledger Well: pay 20 coins to heal 18 HP, or decline.
export const FLOOR7_EVENT = {
  id: 'ledger-well',
  title: 'The Ledger Well',
  text: 'Halfway up the burning archive, a well of cool ink water steams in the heat. The keeper names a price for a draught that knits wounds.',
  choices: [
    { label: 'Pay 20 coins (heal 18 HP)', apply: 'floor7-heal' },
    { label: 'Decline', apply: 'nothing' },
  ],
};

export const EVENT_DEFS = [
  {
    id: 'burning-archive',
    title: 'The Burning Archive',
    text: 'A shelf of ledgers burns slowly. One page still legible offers a contract — at a price in blood.',
    choices: [
      { label: 'Seize the contract (lose 6 HP, gain a rare card)', apply: 'rare-for-hp' },
      { label: 'Warm your hands (heal 8 HP)', apply: 'heal8' },
      { label: 'Walk away', apply: 'nothing' },
    ],
  },
  {
    id: 'debtor-plea',
    title: 'A Debtor\u2019s Plea',
    text: 'A chained clerk begs you to burn his page. Mercy costs coins; cruelty pays.',
    choices: [
      { label: 'Burn his page (pay 30 coins, remove a card)', apply: 'remove-for-coins' },
      { label: 'Collect on the spot (gain 40 coins, take a Bad Debt)', apply: 'coins-for-curse' },
    ],
  },
  {
    id: 'wax-altar',
    title: 'The Wax Altar',
    text: 'A shrine of melted seals. An offering of coin might be answered with a relic.',
    choices: [
      { label: 'Offer 60 coins (gain a relic)', apply: 'relic-for-coins' },
      { label: 'Melt a seal (upgrade a random card)', apply: 'upgrade-random' },
      { label: 'Leave the shrine', apply: 'nothing' },
    ],
  },
  {
    id: 'ember-well',
    title: 'The Ember Well',
    text: 'Coins glint far below in the heat. The rope is frayed, the drop is real.',
    choices: [
      { label: 'Climb down (gain 50 coins, lose 4 HP)', apply: 'coins-for-hp' },
      { label: 'Lower your ledger (heal 12 HP)', apply: 'heal12' },
    ],
  },
];

export function openEvent(run) {
  const def = run.floor === 7 ? FLOOR7_EVENT : pickRandom(run, EVENT_DEFS);
  run.eventState = { def, resolved: null };
  run.screen = 'event';
}

export function chooseEvent(run, choiceIndex) {
  const def = run.eventState.def;
  const choice = def.choices[choiceIndex];
  if (!choice) return { ok: false };
  const note = applyEventChoice(run, choice.apply);
  run.eventState.resolved = note;
  return { ok: true, note };
}

function applyEventChoice(run, apply) {
  if (apply === 'floor7-heal') {
    if (run.coins < 20) return 'The keeper shakes his head: 20 coins, no less.';
    run.coins -= 20;
    run.hp = Math.min(run.maxHp, run.hp + 18);
    return 'The ink water is bitter and cold. Your wounds close.';
  }
  if (apply === 'rare-for-hp') {
    run.hp = Math.max(1, run.hp - 6);
    const id = pickRandom(run, cardsByRarity('rare'));
    run.deck.push({ id, upgraded: false });
    return 'You take ' + cardDef(id, false).name + ' from the flames.';
  }
  if (apply === 'heal8') { run.hp = Math.min(run.maxHp, run.hp + 8); return 'The warmth knits your wounds.'; }
  if (apply === 'heal12') { run.hp = Math.min(run.maxHp, run.hp + 12); return 'The well\u2019s steam restores you.'; }
  if (apply === 'remove-for-coins') {
    if (run.coins < 30) return 'You cannot afford his mercy.';
    run.coins -= 30;
    const at = run.deck.findIndex((c) => c.id === 'till-writ' || c.id === 'escrow-fold');
    if (at >= 0) run.deck.splice(at, 1);
    return 'His page burns. Your deck is lighter.';
  }
  if (apply === 'coins-for-curse') {
    run.coins += 40; run.coinsCollected += 40;
    run.deck.push({ id: 'bad-debt', upgraded: false });
    return 'Paid in full — and cursed for it.';
  }
  if (apply === 'relic-for-coins') {
    if (run.coins < 60) return 'The altar stays cold.';
    run.coins -= 60;
    const id = grantRelic(run);
    return id ? 'The wax reshapes into a relic.' : 'Nothing answers.';
  }
  if (apply === 'upgrade-random') {
    const plain = run.deck.filter((c) => !c.upgraded && c.id !== 'bad-debt');
    if (plain.length) pickRandom(run, plain).upgraded = true;
    return 'A contract glows, rewritten stronger.';
  }
  if (apply === 'coins-for-hp') {
    run.hp = Math.max(1, run.hp - 4);
    run.coins += 50; run.coinsCollected += 50;
    return 'You climb out richer and singed.';
  }
  return 'You move on.';
}

export function leaveEvent(run) {
  run.floorsCleared = Math.max(run.floorsCleared, run.floor);
  run.eventState = null;
  run.screen = 'map';
}

export function runScore(run) {
  return scoreOfRun(run.floorsCleared, run.coinsCollected);
}

export function deckCounts(run) {
  const counts = {};
  for (const card of run.deck) {
    const key = card.id + (card.upgraded ? '+' : '');
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
}

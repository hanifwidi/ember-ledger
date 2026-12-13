// demo.js — scripted real play for screenshots and playtesting.
// The greedy auto-player below plays Ember Ledger through the
// same engine calls a human uses (playCard, endTurn, chooseNode,
// takeDraft...), so every screenshot state is one a player could
// actually reach. ?shot=1..4 drives the four bounty frames with
// fixed deck orders and scripted plays, asserting every staged
// number before the frame is captured.

import { cardDef } from './cards.js';
import {
  playCard, endTurn, canPlay, previewCard, primaryEnemy,
  currentIntent, effectiveAttack, takeEvents, createCombat,
} from './engine.js';
import {
  createRun, chooseNode, finishCombat, takeDraft, restHeal, restUpgrade,
  buyShopCard, buyShopRelic, buyCardRemoval, leaveShop, chooseEvent, leaveEvent,
  reachableNodes, elitePreview,
} from './run.js';
import { interestGain, projectedDebt, willDefault, collectCoins } from './balance.js';

const DRAFT_PRIORITY = [
  'majority-stake', 'burn-notice', 'liquidation-bell', 'double-signature',
  'cinder-trust', 'silent-guarantor', 'secured-receipt', 'asset-seizure',
  'revolving-claim', 'usury-ink', 'penalty-rider', 'grace-petition',
  'garnish-wages', 'dunning-letter', 'liability-cap', 'early-accrual',
  'motion-to-stay', 'small-claims', 'surety-slip', 'receipt-index',
  'folio-tabs', 'penny-lien', 'redline-option', 'black-ink-advance',
];

function handIndexes(state, predicate) {
  const out = [];
  state.hand.forEach((card, i) => {
    if (predicate(cardDef(card.id, card.upgraded), card) && canPlay(state, i).ok) out.push(i);
  });
  return out;
}

function playAt(state, index) {
  const def = cardDef(state.hand[index].id, state.hand[index].upgraded);
  return playCard(state, index, def.target === 'enemy' ? 0 : undefined).ok;
}

function incomingDamage(state, enemy) {
  return currentIntent(enemy).kind === 'attack' ? effectiveAttack(state, enemy) : 0;
}

function blockValue(state, enemy, def) {
  let value = (def.block || 0) + (def.blockAfter || 0) + (def.cancelBlock || 0);
  if (def.blockBonusAtDebt && enemy.debt >= def.blockBonusAtDebt) value += def.blockBonus;
  if (def.weak && currentIntent(enemy).kind === 'attack') {
    value += Math.floor((effectiveAttack(state, enemy) / 0.75) * 0.25) || 2;
  }
  return value;
}

// One greedy decision: returns true when a card was played.
export function autoPlayOne(state) {
  const enemy = primaryEnemy(state);
  if (!enemy || !enemy.alive || enemy.fled) return false;
  const intent = currentIntent(enemy);
  const incoming = incomingDamage(state, enemy);
  const projected = projectedDebt(enemy.debt, enemy.rate);
  const danger = willDefault(enemy.debt, enemy.rate, enemy.maxHp);
  const finalShowing = !!intent.final && !enemy.finalDemandSatisfied;

  // Pacts pay every turn; seal them first.
  const pactIdx = handIndexes(state, (d) => d.pact);
  if (pactIdx.length) return playAt(state, pactIdx[0]);

  // Fetch a Collect when the pile is ripe but no Receipt is held.
  const collectIdxs = handIndexes(state, (d) => d.collectFull);
  if (!collectIdxs.length && enemy.debt >= 12) {
    const indexIdx = handIndexes(state, (d) => d.receiptIndex);
    if (indexIdx.length) return playAt(state, indexIdx[0]);
  }

  // Collect when lethal, at the 20+ bonus, before a Default,
  // before a Pay shrinks the pile, or to answer FINAL DEMAND.
  // On the boss Shield turn, hold the Collect for FINAL DEMAND.
  const nextIntent = enemy.cycle[(enemy.intentIndex + 1) % enemy.cycle.length];
  const holdForFinal = enemy.boss && nextIntent.final && !finalShowing;
  if (collectIdxs.length) {
    let best = null;
    let bestScore = -Infinity;
    for (const i of collectIdxs) {
      const pv = previewCard(state, i);
      const def = cardDef(state.hand[i].id, state.hand[i].upgraded);
      let score = pv.hpDamage * 2 + pv.coins + (pv.bonus ? 7 : 0) + (def.blockAfter || 0);
      if (def.debtIfSurvives) score += 3;
      if (score > bestScore) { bestScore = score; best = { i, pv }; }
    }
    const pv = best.pv;
    const lethal = pv.hpDamage >= enemy.hp;
    // Patience pays: at 20-25 the pile still grows a full bonus
    // step per turn, so collect early only when the blow nearly
    // finishes the debtor or the turn count runs long. At low
    // HP, end fights sooner instead.
    const ripe = pv.principal >= 26 ||
      (pv.principal >= 20 && (enemy.hp - pv.hpDamage <= 14 || state.turn >= 4)) ||
      (state.player.hp <= 25 && pv.principal >= 16);
    const beforePay = intent.kind === 'pay' && pv.principal >= 10;
    const wastedIntoBlock = enemy.block >= 10 && pv.hpDamage < pv.principal * 0.5 &&
      state.hand[best.i].id !== 'asset-seizure';
    if ((lethal || ripe || danger || beforePay || (finalShowing && pv.principal >= 20)) &&
        !(holdForFinal && !lethal) && !(wastedIntoBlock && !lethal && !danger)) {
      return playAt(state, best.i);
    }
    // Liquidation Bell doubles as an imposer at low Debt.
    const bellIdx = collectIdxs.find((i) => state.hand[i].id === 'liquidation-bell');
    if (bellIdx !== undefined && enemy.debt <= 8) return playAt(state, bellIdx);
  }

  // Stay a crushing intent (or an unanswered FINAL DEMAND).
  if ((incoming >= 15 || (finalShowing && enemy.debt < 20)) && incoming > state.player.block) {
    const motionIdx = handIndexes(state, (d) => d.cancelIntent);
    if (motionIdx.length) return playAt(state, motionIdx[0]);
  }

  // Weak blunts heavy blows before Block math.
  if (incoming >= 10 && enemy.weak === 0) {
    const graceIdx = handIndexes(state, (d) => d.weak);
    if (graceIdx.length) return playAt(state, graceIdx[0]);
  }

  // Block when the incoming hit beats current Block.
  const blockNeed = state.player.hp <= 30 ? 4 : 7;
  if (incoming - state.player.block >= blockNeed) {
    const blockIdxs = handIndexes(state, (d) => blockValue(state, enemy, d) > 0 && !d.collectFull);
    if (blockIdxs.length) {
      blockIdxs.sort((a, b) => blockValue(state, enemy, cardDef(state.hand[b].id, state.hand[b].upgraded)) -
        blockValue(state, enemy, cardDef(state.hand[a].id, state.hand[a].upgraded)));
      return playAt(state, blockIdxs[0]);
    }
    if (danger) {
      const redlineIdx = handIndexes(state, (d) => d.cancelDebt);
      if (redlineIdx.length) return playAt(state, redlineIdx[0]);
    }
  }

  // Grow the pile: accrual first when it stays clear of Default.
  if (enemy.debt >= 8) {
    const accrualIdx = handIndexes(state, (d) => d.earlyAccrual);
    if (accrualIdx.length) {
      const grown = enemy.debt + Math.ceil(enemy.debt / 4) + enemy.rate;
      if (projectedDebt(grown, enemy.rate) < enemy.maxHp || collectIdxs.length) {
        return playAt(state, accrualIdx[0]);
      }
    }
  }

  // Impose Debt, biggest clauses first, while the projected
  // total stays clear of Default (or a Collect is in hand).
  const imposerOrder = [
    'double-signature', 'garnish-wages', 'dunning-letter', 'penalty-rider',
    'usury-ink', 'red-indenture', 'surety-slip', 'penny-lien',
  ];
  for (const id of imposerOrder) {
    const idx = handIndexes(state, (d, c) => c.id === id);
    if (!idx.length) continue;
    const def = cardDef(state.hand[idx[0]].id, state.hand[idx[0]].upgraded);
    const amount = def.payDebt && intent.kind === 'pay' ? def.payDebt : def.debt;
    const after = projectedDebt(enemy.debt + amount, enemy.rate + (def.rate || 0));
    if (after < enemy.maxHp || collectIdxs.length || danger) return playAt(state, idx[0]);
  }

  // Till invoices: free damage through thin Block, best under
  // Vulnerable or as a finisher.
  const tillIdx = handIndexes(state, (d) => d.invoice);
  if (tillIdx.length) {
    const pv = previewCard(state, tillIdx[0]);
    if (pv.hpDamage >= enemy.hp || enemy.vulnerable > 0 || enemy.block <= 2 || enemy.debt >= 20) {
      return playAt(state, tillIdx[0]);
    }
  }

  // Card draw keeps the machine fed.
  const drawIdx = handIndexes(state, (d) => d.draw && !d.addBadDebt);
  if (drawIdx.length) return playAt(state, drawIdx[0]);
  const inkIdx = handIndexes(state, (d) => d.addBadDebt);
  const sealStarved = state.hand.some((c) => {
    const d = cardDef(c.id, c.upgraded);
    return !d.unplayable && d.cost > state.seals;
  });
  if (inkIdx.length && (state.hand.length <= 3 || sealStarved)) return playAt(state, inkIdx[0]);

  // Weak blunts the next blow; Block covers the rest.
  if (incoming > state.player.block) {
    const graceIdx = handIndexes(state, (d) => d.weak);
    if (graceIdx.length && enemy.weak === 0) return playAt(state, graceIdx[0]);
    const blockIdxs = handIndexes(state, (d) => (d.block || 0) > 0);
    if (blockIdxs.length) return playAt(state, blockIdxs[0]);
  }

  // Leftovers: a modest Collect, a Till, any imposer.
  if (collectIdxs.length && enemy.debt >= 9) return playAt(state, collectIdxs[0]);
  if (tillIdx.length) return playAt(state, tillIdx[0]);
  const anyImposer = handIndexes(state, (d) => d.debt);
  if (anyImposer.length && projected < enemy.maxHp) return playAt(state, anyImposer[0]);
  const anyBlock = handIndexes(state, (d) => (d.block || 0) > 0);
  if (anyBlock.length) return playAt(state, anyBlock[0]);
  return false;
}

export function autoPlayCombat(state) {
  let guard = 0;
  while (state.phase === 'player' && guard < 600) {
    guard += 1;
    if (!autoPlayOne(state)) endTurn(state);
  }
  return state.phase;
}

export function pickDraft(run) {
  let best = null;
  let bestRank = Infinity;
  for (const id of run.draftOffer) {
    const rank = DRAFT_PRIORITY.indexOf(id);
    if (rank >= 0 && rank < bestRank) { bestRank = rank; best = id; }
  }
  if (bestRank > 11 && run.deck.length >= 16) return null;
  return best;
}

export function pickNode(run) {
  const options = reachableNodes(run).map((index) => ({
    index, type: run.map[run.floor][index].type,
  }));
  const hpFrac = run.hp / run.maxHp;
  const prefer = (type) => options.find((o) => o.type === type);
  if (prefer('boss')) return prefer('boss').index;
  if (hpFrac < 0.55 && prefer('rest')) return prefer('rest').index;
  if (run.floor >= 10 && run.hp < 60 && prefer('rest')) return prefer('rest').index;
  // Late elites cost more HP than their relic repays before the boss.
  if (hpFrac > 0.65 && run.floor < 9 && prefer('elite')) return prefer('elite').index;
  if (run.coins >= 95 && prefer('shop')) return prefer('shop').index;
  if (prefer('fight')) return prefer('fight').index;
  if (prefer('rest')) return prefer('rest').index;
  if (prefer('event')) return prefer('event').index;
  return options[0].index;
}

export function handleRest(run) {
  if (run.hp / run.maxHp < 0.7 || (run.floor >= 10 && run.hp < 55)) { restHeal(run); return; }
  const upgradeOrder = [
    'closing-stamp', 'burn-notice', 'double-signature', 'red-indenture',
    'majority-stake', 'usury-ink', 'dunning-letter', 'till-writ', 'escrow-fold',
  ];
  for (const id of upgradeOrder) {
    const at = run.deck.findIndex((c) => c.id === id && !c.upgraded);
    if (at >= 0) { restUpgrade(run, at); return; }
  }
  const at = run.deck.findIndex((c) => !c.upgraded && c.id !== 'bad-debt');
  if (at >= 0) restUpgrade(run, at); else restHeal(run);
}

export function handleShop(run) {
  const stock = run.shopStock;
  if (stock.relic && !stock.relic.sold && run.coins >= stock.relic.price) buyShopRelic(run);
  stock.cards.forEach((item, i) => {
    if (!item.sold && DRAFT_PRIORITY.indexOf(item.id) <= 12 && run.coins >= item.price) {
      buyShopCard(run, i);
    }
  });
  const curseAt = run.deck.findIndex((c) => c.id === 'bad-debt');
  if (curseAt >= 0) buyCardRemoval(run, curseAt);
  leaveShop(run);
}

export function handleEvent(run) {
  const choices = run.eventState.def.choices;
  let at = choices.length - 1;
  if (run.floor === 7) {
    at = run.hp / run.maxHp < 0.75 && run.coins >= 20 ? 0 : 1;
  } else if (run.hp / run.maxHp < 0.5) {
    const healAt = choices.findIndex((c) => c.apply.startsWith('heal'));
    if (healAt >= 0) at = healAt;
  } else {
    at = 0;
  }
  chooseEvent(run, at);
  leaveEvent(run);
}

// Play a whole run greedily; stops early when asked so the
// balance test and screenshot driver can inspect mid-states.
export function autoPlayRun(run, options) {
  const opts = options || {};
  let guard = 0;
  while (run.screen !== 'end' && guard < 400) {
    guard += 1;
    if (run.screen === 'map') {
      chooseNode(run, pickNode(run));
    } else if (run.screen === 'combat') {
      if (opts.stopAtBoss && run.combatKind === 'boss') return run;
      autoPlayCombat(run.combat);
      finishCombat(run);
    } else if (run.screen === 'draft') {
      takeDraft(run, pickDraft(run));
    } else if (run.screen === 'rest') {
      handleRest(run);
    } else if (run.screen === 'shop') {
      handleShop(run);
    } else if (run.screen === 'event') {
      handleEvent(run);
    }
    if (opts.stopAtScreen && run.screen === opts.stopAtScreen && run.floor >= (opts.stopFloor || 1)) return run;
  }
  return run;
}

// ---------- screenshot playthrough ----------
// All four bounty frames come from ONE continuous seeded
// playthrough: the script below replays a real run through
// the same calls a player makes (chooseNode, playCard,
// endTurn, takeDraft, shop buys, rest choices) and asserts
// every captured number against the engine state before the
// frame is rendered. Scores and wallets emerge from play:
// score = floors traversed + gross coins earned.

// The verified route: seed EL-leJwKg walks the guaranteed
// chain (Fight, Rest, Fight, Elite, Shop, Fight, Event, Fight,
// Shop, Elite, Rest, Boss) and every script below is the exact
// sequence of card plays that lands the asserted numbers.
// A script is a list of moves: play(cardId, upgraded) plays the
// first matching card in hand, endTurn() closes the turn.
const play = (id, upgraded) => ({ p: id, u: !!upgraded });
const endTurnMove = () => ({ e: 1 });
const F = 'escrow-fold', T = 'till-writ', R = 'red-indenture', C = 'closing-stamp';
const P = 'penny-lien', B = 'burn-notice', O = 'redline-option', D = 'double-signature', L = 'dunning-letter';
const SOLUTION = {
  seed: 'EL-leJwKg',
  chain: [0, 2, 1, 1, 2, 1, 2, 1, 1, 2, 2, 0],
  x: P,
  f1Script: [
    play(F), play(T), endTurnMove(),
    play(R), play(F), play(T), endTurnMove(),
    play(T), play(T), play(R), endTurnMove(),
    play(C),
  ],
  f3Script: [
    play(F), play(R), play(R, true), endTurnMove(),
    play(C), play(F), play(F), play(T), endTurnMove(),
    play(T), play(R, true), play(F), play(P), endTurnMove(),
    play(T),
  ],
  stages: {
    4: {
      combat: [
        play(T), play(F), play(F), endTurnMove(),
        play(P), play(F), play(T), play(R, true), endTurnMove(),
        play(T), play(R), play(P), play(C), play(R, true), endTurnMove(),
        play(B), play(T),
      ],
      draft: B,
    },
    5: { shop: [] },
    6: {
      combat: [
        play(F), play(R), play(R, true), endTurnMove(),
        play(B), play(T), play(P), endTurnMove(),
        play(F), play(C), play(P), play(F), endTurnMove(),
        play(T), play(B),
      ],
      draft: O,
    },
    7: { event: 1 },
    8: {
      combat: [
        play(R), play(F), play(F), endTurnMove(),
        play(T), play(T), play(O), endTurnMove(),
        play(F), play(P), play(R, true), play(T), endTurnMove(),
        play(O), play(P), endTurnMove(),
        play(R, true), play(R), endTurnMove(),
      ],
      draft: D,
    },
    9: { shop: [{ buyRelic: true }, { buyCard: 1 }, { remove: { id: F, upgraded: false } }] },
    10: {
      combat: [
        play(F), play(L), play(P), play(O), endTurnMove(),
        play(T), play(B), endTurnMove(),
        play(T), play(R), play(F), endTurnMove(),
        play(R, true), play(R), play(P), endTurnMove(),
        play(B), play(T),
      ],
      draft: null,
    },
    11: { rest: 'heal' },
  },
  boss: {
    t1: [play(T), play(T)],
    t2: [play(D), play(R)],
  },
};

function assertEq(label, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('shot playthrough ' + label + ': got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected));
  }
}

function playById(state, id, upgraded) {
  const at = state.hand.findIndex((c) => c.id === id && c.upgraded === !!upgraded);
  if (at < 0) throw new Error('shot playthrough: ' + id + ' not in hand (' + state.hand.map((c) => c.id).join(',') + ')');
  const result = playCard(state, at, 0);
  if (!result.ok) throw new Error('shot playthrough: ' + id + ' failed: ' + result.why);
}

function execScript(state, script) {
  for (const action of script) {
    if (action.e) {
      const result = endTurn(state);
      if (!result.ok) throw new Error('shot playthrough: endTurn failed');
    } else {
      playById(state, action.p, action.u);
    }
  }
}

function scoreNow(run) {
  return run.floorsCleared + run.coinsCollected + (run.combat ? run.combat.coinsGained : 0);
}

function walletNow(run) {
  return run.coins + (run.combat ? run.combat.coinsGained : 0);
}

function assertCover(run) {
  const s = run.combat;
  const e = s.enemies[0];
  assertEq('cover floor/turn', [run.floor, s.turn], [3, 2]);
  assertEq('cover score', scoreNow(run), 31);
  assertEq('cover wallet', walletNow(run), 59);
  assertEq('cover deck', run.deck.length, 11);
  assertEq('cover hp', [s.player.hp, s.player.maxHp], [62, 70]);
  assertEq('cover block/seals', [s.player.block, s.seals], [0, 3]);
  assertEq('cover moth', [e.id, e.hp, e.maxHp, e.block], ['receipt-moth', 36, 36, 0]);
  assertEq('cover intent', [currentIntent(e).kind, effectiveAttack(s, e)], ['attack', 9]);
  assertEq('cover debt', e.debt, 20);
  assertEq('cover interest', [interestGain(20, e.rate), projectedDebt(20, e.rate)], [5, 25]);
  assertEq('cover hand', s.hand.map((c) => c.id), ['escrow-fold', 'escrow-fold', 'till-writ', 'till-writ', 'closing-stamp']);
  assertEq('cover piles', [s.drawPile.length, s.discardPile.length, s.exhaustedPile.length], [1, 5, 0]);
  const pv = previewCard(s, 4);
  assertEq('cover preview', [pv.principal, pv.hpDamage, pv.coins, pv.projectedHp, pv.bonus, pv.projectedSeals], [20, 20, 10, 16, true, 3]);
}

function assertDraft(run) {
  assertEq('draft screen', run.screen, 'draft');
  assertEq('draft score', scoreNow(run), 59);
  assertEq('draft wallet', walletNow(run), 86);
  assertEq('draft deck', run.deck.length, 11);
  assertEq('draft hp', run.hp, 62);
  assertEq('draft earnings', [run.lastCollection, run.lastReward], [19, 8]);
  assertEq('draft offer', run.draftOffer, ['double-signature', 'folio-tabs', 'burn-notice']);
  const dbl = cardDef('double-signature', false);
  const fol = cardDef('folio-tabs', false);
  const brn = cardDef('burn-notice', false);
  assertEq('draft double', [dbl.cost, dbl.rarity, dbl.debt], [2, 'common', 14]);
  assertEq('draft folio', [fol.cost, fol.rarity, fol.draw], [1, 'common', 2]);
  assertEq('draft burn', [brn.cost, brn.rarity, brn.vulnerable], [2, 'uncommon', 1]);
  assertEq('draft burn synergy', Math.floor(20 * 1.5), 30);
}

function assertMap(run) {
  assertEq('map screen', run.screen, 'map');
  assertEq('map score', scoreNow(run), 59);
  assertEq('map wallet', walletNow(run), 86);
  assertEq('map deck', run.deck.length, 12);
  assertEq('map cleared', run.floorsCleared, 3);
  assertEq('map hp', run.hp, 62);
  assertEq('map relics', run.relics.length, 0);
  const types = reachableNodes(run).map((i) => run.map[run.floor][i].type).sort();
  assertEq('map choices', types, ['elite', 'fight', 'rest']);
  const eliteIdx = reachableNodes(run).find((i) => run.map[run.floor][i].type === 'elite');
  const preview = elitePreview(run.map[run.floor][eliteIdx], run.floor + 1);
  assertEq('map elite preview', [preview.name, preview.hp], ['Warrant Jackal', 65]);
  const bossNode = run.map[11][0];
  assertEq('map boss node', bossNode.type, 'boss');
  const allTypes = new Set(run.map.flat().map((n) => n.type));
  assertEq('map all types', [...allTypes].sort(), ['boss', 'elite', 'event', 'fight', 'rest', 'shop']);
  return eliteIdx;
}

function assertBoss(run) {
  const s = run.combat;
  const b = s.enemies[0];
  assertEq('boss floor/turn', [run.floor, s.turn], [12, 3]);
  assertEq('boss score', scoreNow(run), 212);
  assertEq('boss wallet', walletNow(run), 61);
  assertEq('boss deck', run.deck.length, 17);
  assertEq('boss piles', [s.hand.length, s.drawPile.length, s.discardPile.length, s.exhaustedPile.length], [4, 1, 12, 0]);
  assertEq('boss hp', [s.player.hp, s.player.maxHp], [37, 70]);
  assertEq('boss block/seals', [s.player.block, s.seals], [0, 3]);
  assertEq('boss relic', run.relics.includes('white-ribbon'), true);
  assertEq('boss enemy', [b.id, b.hp, b.maxHp, b.block], ['first-creditor', 112, 124, 14]);
  assertEq('boss debt', b.debt, 28);
  assertEq('boss interest', [interestGain(28, b.rate), projectedDebt(28, b.rate)], [7, 35]);
  assertEq('boss intent', [currentIntent(b).final, effectiveAttack(s, b)], [true, 25]);
  assertEq('boss hand set', s.hand.map((c) => c.id).slice().sort(), ['burn-notice', 'burn-notice', 'closing-stamp', 'dunning-letter']);
  const burnAt = s.hand.findIndex((c) => c.id === 'burn-notice');
  const pv = previewCard(s, burnAt);
  assertEq('boss preview', [pv.principal, pv.raw, pv.blocked, pv.hpDamage, pv.projectedHp, pv.coins, pv.bonus, pv.projectedSeals],
    [28, 42, 14, 28, 84, 14, true, 2]);
  assertEq('boss collect coins', collectCoins(28), 14);
}

// Floors 1-3 of the playthrough: the 21-coin opening fight,
// a rest upgrade, then the floor-3 fight whose second turn is
// the cover frame. Stops at the requested capture point.
function replayOpening(run, shotNumber) {
  const sol = SOLUTION;
  chooseNode(run, sol.chain[0]);
  execScript(run.combat, sol.f1Script);
  assertEq('f1 result', [run.combat.phase, run.combat.coinsGained, run.combat.player.hp], ['won', 21, 64]);
  finishCombat(run);
  assertEq('post f1', [run.hp, run.coins, run.coinsCollected, run.screen], [64, 59, 29, 'draft']);
  takeDraft(run, sol.x);
  chooseNode(run, sol.chain[1]);
  const redIdx = run.deck.findIndex((c) => c.id === 'red-indenture' && !c.upgraded);
  restUpgrade(run, redIdx);
  chooseNode(run, sol.chain[2]);
  execScript(run.combat, sol.f3Script.slice(0, 4));
  assertCover(run);
  if (shotNumber === 1) return 'cover';
  execScript(run.combat, sol.f3Script.slice(4));
  assertEq('f3 result', [run.combat.phase, run.combat.coinsGained, run.combat.player.hp], ['won', 19, 62]);
  finishCombat(run);
  assertDraft(run);
  if (shotNumber === 3) return 'draft';
  takeDraft(run, 'burn-notice');
  const eliteIdx = assertMap(run);
  if (shotNumber === 2) return eliteIdx;
  return 'continue';
}

function replayCombatStage(run, floor) {
  const stage = SOLUTION.stages[floor];
  chooseNode(run, SOLUTION.chain[floor - 1]);
  execScript(run.combat, stage.combat);
  finishCombat(run);
  if (run.screen === 'draft') takeDraft(run, stage.draft);
}

function replayShopStage(run, floor) {
  const stage = SOLUTION.stages[floor];
  chooseNode(run, SOLUTION.chain[floor - 1]);
  for (const action of stage.shop) {
    if (action.buyCard !== undefined) buyShopCard(run, action.buyCard);
    else if (action.buyRelic) buyShopRelic(run);
    else if (action.remove) {
      const at = run.deck.findIndex((c) => c.id === action.remove.id && c.upgraded === action.remove.upgraded);
      buyCardRemoval(run, at);
    }
  }
  leaveShop(run);
}

// Floors 4-12: the elite, both shops, the Ledger Well, the
// second elite, the last rest, then the First Creditor's
// third turn with Burn Notice selected.
function replayToBoss(run) {
  replayCombatStage(run, 4);
  replayShopStage(run, 5);
  replayCombatStage(run, 6);
  chooseNode(run, SOLUTION.chain[6]);
  chooseEvent(run, SOLUTION.stages[7].event);
  leaveEvent(run);
  replayCombatStage(run, 8);
  replayShopStage(run, 9);
  replayCombatStage(run, 10);
  chooseNode(run, SOLUTION.chain[10]);
  const rest = SOLUTION.stages[11].rest;
  if (rest === 'heal') restHeal(run);
  else {
    const at = run.deck.findIndex((c) => c.id === rest.upgrade.id && c.upgraded === rest.upgrade.upgraded);
    restUpgrade(run, at);
  }
  assertEq('pre-boss', [run.coinsCollected, run.coins, run.deck.length], [195, 55, 17]);
  assertEq('pre-boss relic', run.relics.includes('white-ribbon'), true);
  chooseNode(run, SOLUTION.chain[11]);
  execScript(run.combat, SOLUTION.boss.t1);
  endTurn(run.combat);
  assertEq('boss t2 start', [run.combat.turn, run.combat.enemies[0].hp, run.combat.coinsGained, run.combat.player.hp], [2, 112, 6, 37]);
  execScript(run.combat, SOLUTION.boss.t2);
  endTurn(run.combat);
  assertEq('boss t3 start', [run.combat.turn, run.combat.enemies[0].debt, run.combat.enemies[0].block], [3, 25, 14]);
  playById(run.combat, 'penny-lien', false);
  assertBoss(run);
}

export function runShot(shotNumber, app, render, showEvents) {
  if (!SOLUTION) throw new Error('shot playthrough: SOLUTION not filled');
  const run = createRun(SOLUTION.seed);
  const stop = replayOpening(run, shotNumber);
  if (shotNumber === 1) {
    app.ui.selectedCard = 4;
  } else if (shotNumber === 3) {
    app.ui.draftSelection = 2;
  } else if (shotNumber === 2) {
    app.ui.mapSelection = stop;
  } else if (shotNumber === 4) {
    replayToBoss(run);
    app.ui.selectedCard = run.combat.hand.findIndex((c) => c.id === 'burn-notice');
  }
  if (run.combat) takeEvents(run.combat);
  app.run = run;
  render();
  const enemy = run.combat ? primaryEnemy(run.combat) : null;
  window.__shotInfo = {
    shot: shotNumber,
    seed: run.seed,
    screen: run.screen,
    floor: run.floor,
    score: scoreNow(run),
    wallet: walletNow(run),
    deck: run.deck.length,
    hp: run.combat ? run.combat.player.hp : run.hp,
    enemyHp: enemy ? enemy.hp + '/' + enemy.maxHp : null,
    debt: enemy ? enemy.debt : null,
    hand: run.combat ? run.combat.hand.map((c) => c.id).join(',') : null,
    draw: run.combat ? run.combat.drawPile.length : null,
    discard: run.combat ? run.combat.discardPile.length : null,
    exhausted: run.combat ? run.combat.exhaustedPile.length : null,
    seals: run.combat ? run.combat.seals : null,
    relics: run.relics.length,
  };
  window.__shotReady = true;
}

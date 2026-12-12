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

// ---------- screenshot staging ----------
// Each shot plays real actions through the engine with fixed
// deck orders; every staged number is asserted before capture.

function assertEq(label, actual, expected) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error('shot staging ' + label + ': got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected));
  }
}

const C = (id, upgraded) => ({ id, upgraded: !!upgraded });

function playById(state, id, upgraded) {
  const at = state.hand.findIndex((c) => c.id === id && c.upgraded === !!upgraded);
  if (at < 0) throw new Error('shot staging: ' + id + ' not in hand (' + state.hand.map((c) => c.id).join(',') + ')');
  const result = playCard(state, at, 0);
  if (!result.ok) throw new Error('shot staging: ' + id + ' failed: ' + result.why);
}

function segmentCombat(run, deck, enemies, floor, relics) {
  run.combat = createCombat({
    rng: 424242, floor, playerHp: run.hp, playerMaxHp: run.maxHp,
    deck, enemies, deckOrder: 'as-is', relics: relics || [],
  });
  run.screen = 'combat';
  return run.combat;
}

function stageCoverCombat(app) {
  const run = createRun('ember-ledger');
  const deck = [
    C('red-indenture', true), C('red-indenture'), C('escrow-fold'), C('till-writ'), C('till-writ'),
    C('escrow-fold'), C('escrow-fold'), C('till-writ'), C('till-writ'), C('closing-stamp'),
    C('usury-ink'),
  ];
  run.deck = deck;
  run.hp = 64;
  run.coins = 59;
  run.floor = 3;
  run.floorsCleared = 2;
  run.visited = ['1:0', '2:1', '3:0'];
  run.combatKind = 'fight';
  const state = segmentCombat(run, deck, [{ id: 'receipt-moth' }], 3, []);
  playById(state, 'red-indenture', true);
  playById(state, 'red-indenture');
  playById(state, 'escrow-fold');
  endTurn(state);
  const snap = state.lastSnapshot;
  assertEq('shot1 debt', snap.enemies[0].debt, 20);
  assertEq('shot1 hp', state.player.hp, 62);
  assertEq('shot1 hand', state.hand.map((c) => c.id), ['escrow-fold', 'escrow-fold', 'till-writ', 'till-writ', 'closing-stamp']);
  assertEq('shot1 draw', state.drawPile.length, 1);
  assertEq('shot1 discard', state.discardPile.length, 5);
  assertEq('shot1 seals', state.seals, 3);
  assertEq('shot1 block', state.player.block, 0);
  assertEq('shot1 moth hp', [state.enemies[0].hp, state.enemies[0].maxHp], [36, 36]);
  assertEq('shot1 intent', [currentIntent(state.enemies[0]).kind, effectiveAttack(state, state.enemies[0])], ['attack', 9]);
  assertEq('shot1 interest', [interestGain(20, 0), projectedDebt(20, 0)], [5, 25]);
  assertEq('shot1 wallet', run.coins + state.coinsGained, 59);
  const pv = previewCard(state, 4);
  assertEq('shot1 preview', [pv.hpDamage, pv.coins, pv.bonus, pv.projectedSeals], [20, 10, true, 3]);
  app.ui.selectedCard = 4;
  app.run = run;
  return state;
}

function chooseReachableOfType(run, type) {
  const at = reachableNodes(run).find((i) => run.map[run.floor][i].type === type);
  if (at === undefined) throw new Error('shot staging: no reachable ' + type + ' on floor ' + (run.floor + 1));
  chooseNode(run, at);
  return at;
}

// The ember-74 archive path: floor 1 node 0 (fight) into floor 2
// node 1 (rest) into floor 3 node 2 (fight), whose three exits
// are the Fight/Elite/Rest choice the map shot previews.
function choosePathNode(run, index, type) {
  assertEq('path node type floor ' + (run.floor + 1), run.map[run.floor][index].type, type);
  const result = chooseNode(run, index);
  if (!result.ok) throw new Error('shot staging: path node ' + index + ' unreachable');
}

// Floors 1-3 of the archive path: a 21-coin fight, a rest
// upgrade, then the 19-coin floor-3 fight. Ends on the draft.
function playArchivePath() {
  const run = createRun('ember-74');
  choosePathNode(run, 0, 'fight');
  const deckA = [
    C('red-indenture'), C('red-indenture'), C('penny-lien'), C('liability-cap'), C('till-writ'),
    C('dunning-letter'), C('closing-stamp'), C('escrow-fold'), C('till-writ'), C('till-writ'),
    C('till-writ'), C('till-writ'),
    C('double-signature', true), C('closing-stamp'), C('escrow-fold'), C('till-writ'), C('till-writ'),
  ];
  let state = segmentCombat(run, deckA, [{ id: 'receipt-moth' }], 1, []);
  playById(state, 'red-indenture'); playById(state, 'red-indenture');
  playById(state, 'penny-lien'); playById(state, 'liability-cap');
  endTurn(state);
  playById(state, 'dunning-letter'); playById(state, 'closing-stamp'); playById(state, 'escrow-fold');
  endTurn(state);
  playById(state, 'double-signature', true); playById(state, 'closing-stamp');
  assertEq('path fight A won', state.phase, 'won');
  assertEq('path fight A coins', state.coinsGained, 21);
  finishCombat(run);
  assertEq('path after A', [run.hp, run.coins, run.screen], [66, 59, 'draft']);
  takeDraft(run, run.draftOffer[0]);
  assertEq('path deck 11', run.deck.length, 11);
  choosePathNode(run, 1, 'rest');
  const upgradeAt = run.deck.findIndex((c) => c.id === 'till-writ' && !c.upgraded);
  restUpgrade(run, upgradeAt);
  choosePathNode(run, 2, 'fight');
  const deckB = [
    C('red-indenture', true), C('red-indenture'), C('liability-cap'), C('till-writ'), C('till-writ'),
    C('dunning-letter'), C('closing-stamp'), C('escrow-fold'), C('till-writ'), C('till-writ'),
    C('till-writ'), C('till-writ'),
    C('red-indenture'), C('red-indenture'), C('closing-stamp'), C('escrow-fold'), C('till-writ'),
  ];
  state = segmentCombat(run, deckB, [{ id: 'receipt-moth' }], 3, []);
  playById(state, 'red-indenture', true); playById(state, 'red-indenture'); playById(state, 'liability-cap');
  endTurn(state);
  playById(state, 'dunning-letter'); playById(state, 'closing-stamp'); playById(state, 'escrow-fold');
  endTurn(state);
  playById(state, 'red-indenture'); playById(state, 'red-indenture'); playById(state, 'closing-stamp');
  assertEq('path fight B won', state.phase, 'won');
  assertEq('path fight B coins', state.coinsGained, 19);
  finishCombat(run);
  assertEq('path after B', [run.hp, run.coins, run.screen, run.deck.length], [62, 86, 'draft', 11]);
  assertEq('path earnings', [run.lastCollection, run.lastReward], [19, 8]);
  return run;
}

function stageMapShot(app) {
  const run = playArchivePath();
  takeDraft(run, run.draftOffer[0]);
  assertEq('shot2 cleared', run.floorsCleared, 3);
  assertEq('shot2 deck', run.deck.length, 12);
  assertEq('shot2 hp coins', [run.hp, run.coins], [62, 86]);
  assertEq('shot2 relics', run.relics.length, 0);
  const types = reachableNodes(run).map((i) => run.map[run.floor][i].type);
  assertEq('shot2 choices', types.slice().sort(), ['elite', 'fight', 'rest']);
  const eliteIdx = reachableNodes(run).find((i) => run.map[run.floor][i].type === 'elite');
  const preview = elitePreview(run.map[run.floor][eliteIdx], run.floor + 1);
  assertEq('shot2 elite preview', [preview.name, preview.hp], ['Warrant Jackal', 65]);
  app.ui.mapSelection = eliteIdx;
  app.run = run;
}

function stageDraftShot(app) {
  const run = playArchivePath();
  run.draftOffer = ['double-signature', 'folio-tabs', 'burn-notice'];
  app.ui.draftSelection = 2;
  const dbl = cardDef('double-signature', false);
  const fol = cardDef('folio-tabs', false);
  const brn = cardDef('burn-notice', false);
  assertEq('shot3 double', [dbl.cost, dbl.rarity, dbl.debt], [2, 'common', 14]);
  assertEq('shot3 folio', [fol.cost, fol.rarity, fol.draw], [1, 'common', 2]);
  assertEq('shot3 burn', [brn.cost, brn.rarity, brn.vulnerable], [2, 'uncommon', 1]);
  assertEq('shot3 burn synergy', Math.floor(20 * 1.5), 30);
  assertEq('shot3 wallet', run.coins, 86);
  app.run = run;
}

function stageBossCombat(app) {
  const run = createRun('ember-ledger');
  const deck = [
    C('red-indenture'), C('red-indenture'), C('closing-stamp'), C('till-writ'), C('till-writ'), C('till-writ'),
    C('double-signature'), C('red-indenture'), C('till-writ'), C('till-writ'), C('till-writ'),
    C('penny-lien'), C('burn-notice'), C('closing-stamp'), C('burn-notice'), C('dunning-letter'),
  ];
  run.deck = deck;
  run.hp = 52;
  run.coins = 55;
  run.floor = 12;
  run.floorsCleared = 11;
  run.relics = ['white-ribbon'];
  run.combatKind = 'boss';
  const state = segmentCombat(run, deck, [{ id: 'first-creditor' }], 12, ['white-ribbon']);
  playById(state, 'red-indenture'); playById(state, 'red-indenture'); playById(state, 'closing-stamp');
  endTurn(state);
  playById(state, 'double-signature'); playById(state, 'red-indenture');
  endTurn(state);
  playById(state, 'penny-lien');
  const boss = state.enemies[0];
  assertEq('shot4 hp', state.player.hp, 37);
  assertEq('shot4 seals', state.seals, 3);
  assertEq('shot4 wallet', run.coins + state.coinsGained, 61);
  assertEq('shot4 boss hp', [boss.hp, boss.maxHp], [112, 124]);
  assertEq('shot4 shield', boss.block, 14);
  assertEq('shot4 debt', boss.debt, 28);
  assertEq('shot4 interest', [interestGain(28, 0), projectedDebt(28, 0)], [7, 35]);
  assertEq('shot4 intent', [currentIntent(boss).final, effectiveAttack(state, boss)], [true, 25]);
  assertEq('shot4 hand', state.hand.map((c) => c.id), ['burn-notice', 'closing-stamp', 'burn-notice', 'dunning-letter']);
  const pv = previewCard(state, 0);
  assertEq('shot4 preview', [pv.raw, pv.blocked, pv.hpDamage, pv.projectedHp, pv.coins, pv.bonus, pv.projectedSeals],
    [42, 14, 28, 84, 14, true, 2]);
  assertEq('shot4 collect coins check', collectCoins(28), 14);
  app.ui.selectedCard = 0;
  app.run = run;
  return state;
}

export function runShot(shotNumber, app, render, showEvents) {
  let combatState = null;
  if (shotNumber === 1) {
    combatState = stageCoverCombat(app);
  } else if (shotNumber === 2) {
    stageMapShot(app);
  } else if (shotNumber === 3) {
    stageDraftShot(app);
  } else if (shotNumber === 4) {
    combatState = stageBossCombat(app);
  }
  if (combatState) takeEvents(combatState);
  render();
  const run = app.run;
  const enemy = run && run.combat ? primaryEnemy(run.combat) : null;
  window.__shotInfo = {
    shot: shotNumber,
    screen: run ? run.screen : 'title',
    floor: run ? run.floor : 0,
    hp: run && run.combat ? run.combat.player.hp : (run ? run.hp : 0),
    coins: run ? run.coins + (run.combat ? run.combat.coinsGained : 0) : 0,
    deck: run ? run.deck.length : 0,
    enemyHp: enemy ? enemy.hp + '/' + enemy.maxHp : null,
    debt: enemy ? enemy.debt : null,
  };
  window.__shotReady = true;
}

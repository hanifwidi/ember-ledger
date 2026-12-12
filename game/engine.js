// engine.js — the pure combat state machine of Ember Ledger.
// No DOM, no clock, no Math.random: the same module runs in the
// browser UI and in the Node oracle tests. A combat is a plain
// state object; playCard and endTurn mutate it and record events
// (damage numbers, interest growth, collects) for the renderer.
//
// The core loop: Impose Debt on a debtor, let Interest grow it
// at the end of your turn, then Collect it as damage and coins —
// but wait too long and the debtor Defaults: the Debt explodes
// through its Block, a Bad Debt curse enters your discard pile,
// and the debtor enrages. Exactly one enemy fights at a time.
//
// Authoritative turn order: (1) clear player Block; (2) Seals=3;
// (3) turn-start Pacts/relics; (4) draw 5; (5) player actions;
// (6) discard hand; (7) end-turn relics; (8) interest;
// (9) Default; (10) remove expired enemy Block; (11) enemy
// intent; (12) decrement Weak/Vulnerable; (13) advance intent.
// endTurn runs (6)-(13) then the next turn's (1)-(4); the oracle
// snapshot is captured after (13), before the next draw.

import { cardDef, isFullBalanceReceipt } from './cards.js';
import { ENEMY_DEFS, ENEMY_FLAVOUR, FINAL_DEMAND_REDUCED_BASE } from './enemies.js';
import {
  HAND_SIZE, SEALS_PER_TURN, COLLECT_BONUS_THRESHOLD,
  interestGain, collectCoins, enemyHp, attackScaling,
} from './balance.js';
import { shuffleInPlace } from './rng.js';

export function makeCardInstance(id, upgraded) {
  return { id, upgraded: !!upgraded };
}

function makeEnemy(spec, floor) {
  const id = typeof spec === 'string' ? spec : spec.id;
  const elite = typeof spec === 'string' ? false : !!spec.elite;
  const def = ENEMY_DEFS[id];
  const hp = enemyHp(def.hp, def.g, floor, elite);
  return {
    id, name: def.name, shape: def.shape,
    hp, maxHp: hp, block: 0, debt: 0, rate: 0,
    strength: 0, vulnerable: 0, weak: 0,
    cycle: elite && def.eliteCycle ? def.eliteCycle : def.cycle,
    intentIndex: 0, elite, boss: !!def.boss,
    finalDemandSatisfied: false, intentCancelled: false,
    fled: false, alive: true,
  };
}

export function currentIntent(enemy) {
  return enemy.cycle[enemy.intentIndex % enemy.cycle.length];
}

// Effective attack damage before the player's Block: floor
// scaling and Strength add first, Weak then cuts the total to
// three quarters (floored). A satisfied FINAL DEMAND uses its
// reduced base.
export function effectiveAttack(state, enemy) {
  const intent = currentIntent(enemy);
  if (intent.kind !== 'attack') return 0;
  const base = intent.final && enemy.finalDemandSatisfied ? FINAL_DEMAND_REDUCED_BASE : intent.n;
  let amount = base + attackScaling(state.floor) + enemy.strength;
  if (enemy.weak > 0) amount = Math.floor(amount * 0.75);
  return amount;
}

export function createCombat(options) {
  const floor = options.floor || 1;
  const state = {
    rng: options.rng >>> 0,
    floor,
    turn: 1,
    phase: 'player', // 'player' | 'won' | 'lost' | 'fled'
    player: {
      hp: options.playerHp, maxHp: options.playerMaxHp,
      block: 0, strength: 0, vulnerable: 0, weak: 0,
    },
    seals: SEALS_PER_TURN,
    drawPile: [], hand: [], discardPile: [], exhaustedPile: [],
    enemies: options.enemies.map((spec) => makeEnemy(spec, floor)),
    relics: (options.relics || []).slice(),
    pacts: [], // {kind: 'cinder'|'silent', value}
    collectsThisTurn: 0,
    coinsGained: 0, totalCollected: 0, collectsMade: 0, cursesGained: 0,
    events: [], log: [], lastSnapshot: null,
  };
  const deck = options.deck.map((c) => makeCardInstance(c.id, c.upgraded));
  if (options.deckOrder === 'as-is') {
    // Tests and the screenshot driver stack the deck explicitly;
    // the draw pile pops from the end, so reverse to draw in order.
    state.drawPile = deck.slice().reverse();
  } else {
    state.drawPile = shuffleInPlace(state, deck);
  }
  for (const enemy of state.enemies) {
    if (state.relics.includes('copper-nib')) enemy.debt += 4;
    if (state.relics.includes('ratchet-quill')) enemy.rate += 1;
    if (ENEMY_FLAVOUR[enemy.id]) logLine(state, enemy.name + ': ' + ENEMY_FLAVOUR[enemy.id]);
  }
  startTurn(state, true);
  return state;
}

// Steps (1)-(4): clear Block, refill Seals, turn-start Pacts and
// relics, then draw. Player Block therefore protects during the
// enemy turn and only clears here.
function startTurn(state, firstTurn) {
  if (!firstTurn) state.turn += 1;
  state.player.block = 0;
  state.seals = SEALS_PER_TURN;
  state.collectsThisTurn = 0;
  for (const pact of state.pacts) {
    if (pact.kind === 'cinder') {
      for (const enemy of livingEnemies(state)) imposeDebt(state, enemy, pact.value);
    }
  }
  let drawCount = HAND_SIZE;
  if (firstTurn) {
    if (state.relics.includes('wax-key')) state.player.block += 6;
    if (state.relics.includes('seal-press')) state.seals += 1;
    if (state.relics.includes('white-ribbon')) drawCount += 1;
  }
  drawCards(state, drawCount);
  pushEvent(state, { kind: 'newTurn', turn: state.turn });
}

export function drawCards(state, count) {
  for (let i = 0; i < count; i++) {
    if (state.drawPile.length === 0) {
      if (state.discardPile.length === 0) return;
      state.drawPile = shuffleInPlace(state, state.discardPile);
      state.discardPile = [];
      pushEvent(state, { kind: 'reshuffle' });
    }
    state.hand.push(state.drawPile.pop());
  }
}

function pushEvent(state, event) {
  state.events.push(event);
}

function logLine(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.shift();
}

export function livingEnemies(state) {
  return state.enemies.filter((e) => e.alive && !e.fled);
}

export function primaryEnemy(state) {
  return livingEnemies(state)[0] || state.enemies[0];
}

function checkCombatEnd(state) {
  if (state.phase !== 'player') return;
  if (state.player.hp <= 0) {
    state.phase = 'lost';
    pushEvent(state, { kind: 'defeat' });
    return;
  }
  if (livingEnemies(state).length === 0) {
    state.phase = state.enemies.some((e) => e.fled) && !state.enemies.some((e) => !e.alive)
      ? 'fled' : 'won';
    pushEvent(state, { kind: state.phase === 'won' ? 'victory' : 'escaped' });
  }
}

// Blockable damage to an enemy. Collect and invoice damage are
// amplified by Vulnerable (floored once, before Block); Default
// explosions are not. Returns HP actually lost.
function damageEnemyRaw(state, enemy, rawAmount, source) {
  if (!enemy.alive || enemy.fled || rawAmount <= 0) return 0;
  const absorbed = Math.min(enemy.block, rawAmount);
  enemy.block -= absorbed;
  const dealt = rawAmount - absorbed;
  enemy.hp -= dealt;
  pushEvent(state, {
    kind: 'damage', target: state.enemies.indexOf(enemy),
    amount: dealt, blocked: absorbed, raw: rawAmount, source: source || 'attack',
  });
  if (enemy.hp <= 0) {
    enemy.hp = 0;
    enemy.alive = false;
    pushEvent(state, { kind: 'slain', target: state.enemies.indexOf(enemy), name: enemy.name });
    logLine(state, enemy.name + ' is written off.');
  }
  return dealt;
}

function vulnerableDamage(enemy, principal) {
  return enemy.vulnerable > 0 ? Math.floor(principal * 1.5) : principal;
}

function damagePlayer(state, amount) {
  if (amount <= 0) return 0;
  let dealt = amount;
  if (state.player.vulnerable > 0) dealt = Math.floor(dealt * 1.5);
  const absorbed = Math.min(state.player.block, dealt);
  state.player.block -= absorbed;
  dealt -= absorbed;
  state.player.hp -= dealt;
  pushEvent(state, { kind: 'playerDamage', amount: dealt, blocked: absorbed });
  return dealt;
}

function imposeDebt(state, enemy, amount) {
  if (!enemy.alive || enemy.fled || amount <= 0) return;
  enemy.debt += amount;
  pushEvent(state, { kind: 'debt', target: state.enemies.indexOf(enemy), amount, total: enemy.debt });
}

// Collect the enemy's full Debt balance. Coins and the 20+ bonus
// use the principal before Vulnerable, Block and overkill; a
// fully absorbed Collect still resets Debt and pays in full.
// Returns the principal collected.
export function collectFullBalance(state, enemy) {
  if (!enemy.alive || enemy.fled || enemy.debt <= 0) return 0;
  const principal = enemy.debt;
  enemy.debt = 0;
  state.totalCollected += principal;
  state.collectsMade += 1;
  state.collectsThisTurn += 1;
  const coins = collectCoins(principal);
  state.coinsGained += coins;
  const intent = currentIntent(enemy);
  if (enemy.boss && intent.final && principal >= COLLECT_BONUS_THRESHOLD) {
    enemy.finalDemandSatisfied = true;
    pushEvent(state, { kind: 'finalDemandMet', target: state.enemies.indexOf(enemy) });
    logLine(state, 'FINAL DEMAND answered: the blow falls to 9.');
  }
  const raw = vulnerableDamage(enemy, principal);
  pushEvent(state, {
    kind: 'collect', target: state.enemies.indexOf(enemy),
    amount: principal, coins, raw, debtLeft: 0,
  });
  logLine(state, 'Collected ' + principal + ' from ' + enemy.name + ' (+' + coins + ' coins).');
  damageEnemyRaw(state, enemy, raw, 'collect');
  if (state.relics.includes('brass-scales')) state.player.block += 2;
  if (state.collectsThisTurn === 1) {
    for (const pact of state.pacts) {
      if (pact.kind === 'silent') state.player.block += pact.value;
    }
  }
  if (principal >= COLLECT_BONUS_THRESHOLD) {
    drawCards(state, 1);
    state.seals += 1;
    pushEvent(state, { kind: 'collectBonus', amount: principal });
  }
  return principal;
}

// Till Writ: a separate stamped invoice, collected at once. It
// is not a full-balance collection: no 20+ bonus, no Brass
// Scales or Silent Guarantor trigger, no FINAL DEMAND credit.
function resolveInvoice(state, enemy, invoice) {
  const coins = collectCoins(invoice);
  state.coinsGained += coins;
  const raw = vulnerableDamage(enemy, invoice);
  pushEvent(state, {
    kind: 'invoice', target: state.enemies.indexOf(enemy),
    amount: invoice, coins, raw,
  });
  logLine(state, 'INVOICE ' + invoice + ' stamped on ' + enemy.name + ' (+' + coins + ' coins).');
  damageEnemyRaw(state, enemy, raw, 'invoice');
}

// Index (from the top of the draw pile) of the first
// full-balance Receipt Receipt Index would fetch, or -1. The
// draw pile pops from the end, so scan from the end backwards.
export function receiptIndexTarget(state) {
  for (let i = state.drawPile.length - 1; i >= 0; i--) {
    const card = state.drawPile[i];
    if (isFullBalanceReceipt(cardDef(card.id, card.upgraded))) return i;
  }
  return -1;
}

export function canPlay(state, handIndex) {
  if (state.phase !== 'player') return { ok: false, why: 'combat over' };
  const card = state.hand[handIndex];
  if (!card) return { ok: false, why: 'no such card' };
  const def = cardDef(card.id, card.upgraded);
  if (def.unplayable) return { ok: false, why: 'unplayable' };
  if (def.cost > state.seals) return { ok: false, why: 'not enough Seals' };
  const enemy = primaryEnemy(state);
  const debt = enemy ? enemy.debt : 0;
  if (def.collectFull && !def.debtThenCollect && debt <= 0) {
    return { ok: false, why: 'no Debt to collect' };
  }
  if (def.cancelDebt && debt < def.cancelDebt) return { ok: false, why: 'needs Debt 5 or more' };
  if (def.earlyAccrual && debt <= 0) return { ok: false, why: 'no Debt to accrue' };
  if (def.receiptIndex && receiptIndexTarget(state) < 0) {
    return { ok: false, why: 'no full-balance Receipt in draw pile' };
  }
  return { ok: true };
}

// Play the card at handIndex. Enemy-target cards need
// targetIndex; with one enemy it is always 0.
export function playCard(state, handIndex, targetIndex) {
  const check = canPlay(state, handIndex);
  if (!check.ok) return check;
  const card = state.hand[handIndex];
  const def = cardDef(card.id, card.upgraded);
  let target = primaryEnemy(state);
  if (def.target === 'enemy') {
    target = state.enemies[targetIndex === undefined ? 0 : targetIndex];
    if (!target || !target.alive || target.fled) return { ok: false, why: 'choose a living debtor' };
  }
  state.seals -= def.cost;
  state.hand.splice(handIndex, 1);
  pushEvent(state, { kind: 'played', cardId: card.id, name: def.name });
  applyCardEffects(state, def, target);
  if (def.exhaust) state.exhaustedPile.push(card);
  else state.discardPile.push(card);
  checkCombatEnd(state);
  return { ok: true };
}

function applyCardEffects(state, def, target) {
  const p = state.player;
  if (def.pact) {
    state.pacts.push({ kind: def.pact, value: def.pactValue });
    pushEvent(state, { kind: 'pact', pact: def.pact, name: def.name });
    logLine(state, def.name + ' is sealed into the ledger.');
    return;
  }
  if (def.invoice) resolveInvoice(state, target, def.invoice);
  if (def.removeBlock) {
    target.block = Math.max(0, target.block - def.removeBlock);
    pushEvent(state, { kind: 'blockRemoved', target: state.enemies.indexOf(target), amount: def.removeBlock });
  }
  if (def.vulnerable) target.vulnerable += def.vulnerable;
  if (def.debtThenCollect) imposeDebt(state, target, def.debtThenCollect);
  if (def.growNum) {
    const grown = Math.ceil((target.debt * def.growNum) / def.growDen);
    imposeDebt(state, target, grown);
  }
  if (def.earlyAccrual) {
    // One immediate accrual step; no Default check follows it.
    const grown = Math.ceil(target.debt / 4) + target.rate;
    imposeDebt(state, target, grown);
  }
  if (def.cancelDebt) {
    target.debt -= def.cancelDebt;
    p.block += def.cancelBlock;
    pushEvent(state, { kind: 'debtCancelled', target: state.enemies.indexOf(target), amount: def.cancelDebt, total: target.debt });
  }
  if (def.debt) {
    const amount = def.payDebt && currentIntent(target).kind === 'pay' ? def.payDebt : def.debt;
    imposeDebt(state, target, amount);
  }
  if (def.rate) {
    target.rate += def.rate;
    pushEvent(state, { kind: 'rate', target: state.enemies.indexOf(target), total: target.rate });
  }
  if (def.weak) target.weak += def.weak;
  if (def.cancelIntent) {
    target.intentCancelled = true;
    pushEvent(state, { kind: 'intentCancelled', target: state.enemies.indexOf(target) });
    logLine(state, 'The ' + target.name + ' intent is stayed.');
  }
  let principal = 0;
  if (def.collectFull) principal = collectFullBalance(state, target);
  if (def.debtIfSurvives && target.alive && !target.fled) imposeDebt(state, target, def.debtIfSurvives);
  if (def.block) {
    let gained = def.block;
    if (def.blockBonusAtDebt && target && target.debt >= def.blockBonusAtDebt) gained += def.blockBonus;
    p.block += gained;
  }
  if (def.blockAfter) p.block += def.blockAfter;
  if (def.drawIfPrincipalAtMost && principal > 0 && principal <= def.drawIfPrincipalAtMost) {
    drawCards(state, 1);
  }
  if (def.receiptIndex) {
    const at = receiptIndexTarget(state);
    if (at >= 0) {
      const fetched = state.drawPile.splice(at, 1)[0];
      state.hand.push(fetched);
      pushEvent(state, { kind: 'receiptFetched', cardId: fetched.id });
    }
  }
  if (def.draw) drawCards(state, def.draw);
  if (def.sealsGain) state.seals += def.sealsGain;
  if (def.addBadDebt) {
    for (let i = 0; i < def.addBadDebt; i++) {
      state.discardPile.push(makeCardInstance('bad-debt', false));
      state.cursesGained += 1;
    }
    pushEvent(state, { kind: 'cursed', target: -1 });
  }
}

// Steps (8)-(9): interest settles, then a Debt at or past the
// debtor's maximum HP Defaults — snapshot the post-interest
// Debt, zero it, curse the discard pile, enrage, and deal the
// snapshot as blockable damage (enemy Block absorbs; Vulnerable
// does not amplify it). The intent executes afterwards only if
// the debtor survives, with its new Strength.
function settleInterestAndDefault(state) {
  for (const enemy of livingEnemies(state)) {
    const gain = interestGain(enemy.debt, enemy.rate);
    if (gain > 0) {
      enemy.debt += gain;
      pushEvent(state, {
        kind: 'interest', target: state.enemies.indexOf(enemy),
        amount: gain, total: enemy.debt,
      });
    }
    if (enemy.debt >= enemy.maxHp) {
      const snapshot = enemy.debt;
      enemy.debt = 0;
      state.cursesGained += 1;
      state.discardPile.push(makeCardInstance('bad-debt', false));
      enemy.strength += 2;
      pushEvent(state, {
        kind: 'default', target: state.enemies.indexOf(enemy), amount: snapshot,
      });
      logLine(state, enemy.name + ' DEFAULTS at ' + snapshot + ' Debt!');
      damageEnemyRaw(state, enemy, snapshot, 'default');
    }
  }
}

function enemyActs(state, enemy) {
  const at = state.enemies.indexOf(enemy);
  const intent = currentIntent(enemy);
  if (enemy.intentCancelled) {
    pushEvent(state, { kind: 'intentStayed', target: at, intent: intent.kind });
    return;
  }
  pushEvent(state, { kind: 'intent', target: at, intent: intent.kind, n: intent.n || 0 });
  if (intent.kind === 'attack') {
    damagePlayer(state, effectiveAttack(state, enemy));
  } else if (intent.kind === 'shield') {
    enemy.block += intent.n;
  } else if (intent.kind === 'pay') {
    const paid = Math.min(enemy.debt, intent.n);
    enemy.debt -= paid;
    pushEvent(state, { kind: 'pay', target: at, amount: paid, total: enemy.debt });
  } else if (intent.kind === 'curse') {
    const count = intent.n || 1;
    for (let i = 0; i < count; i++) {
      state.cursesGained += 1;
      state.discardPile.push(makeCardInstance('bad-debt', false));
    }
    pushEvent(state, { kind: 'cursed', target: at });
    logLine(state, enemy.name + ' curses the deck with Bad Debt.');
  } else if (intent.kind === 'strength') {
    enemy.strength += intent.n;
  } else if (intent.kind === 'flee') {
    enemy.fled = true;
    pushEvent(state, { kind: 'fled', target: at, debt: enemy.debt, name: enemy.name });
    logLine(state, enemy.name + ' fled with ' + enemy.debt + ' Debt unpaid!');
  }
}

function tickStatuses(state) {
  if (state.player.vulnerable > 0) state.player.vulnerable -= 1;
  if (state.player.weak > 0) state.player.weak -= 1;
  for (const enemy of state.enemies) {
    if (enemy.vulnerable > 0) enemy.vulnerable -= 1;
    if (enemy.weak > 0) enemy.weak -= 1;
  }
}

export function captureSnapshot(state, handBefore) {
  return {
    turn: state.turn,
    phase: state.phase,
    playerHp: state.player.hp,
    playerBlock: state.player.block,
    seals: state.seals,
    handBefore: handBefore === undefined ? state.hand.length : handBefore,
    handAfter: state.hand.length,
    hand: state.hand.map((c) => c.id + (c.upgraded ? '+' : '')),
    draw: state.drawPile.length,
    discard: state.discardPile.length,
    exhausted: state.exhaustedPile.length,
    coins: state.coinsGained,
    totalCollected: state.totalCollected,
    badDebtInDiscard: state.discardPile.filter((c) => c.id === 'bad-debt').length,
    enemies: state.enemies.map((e) => ({
      id: e.id, hp: e.hp, maxHp: e.maxHp, block: e.block, debt: e.debt,
      rate: e.rate, strength: e.strength, vulnerable: e.vulnerable,
      weak: e.weak, alive: e.alive, fled: e.fled,
      intentIndex: e.intentIndex, finalDemandSatisfied: e.finalDemandSatisfied,
    })),
  };
}

// Steps (6)-(13). The snapshot is captured after the enemy
// resolution, before the next turn clears Block and draws.
export function resolveEndTurn(state) {
  if (state.phase !== 'player') return { ok: false, why: 'combat over' };
  const handBefore = state.hand.length;
  state.discardPile.push(...state.hand);
  state.hand = [];
  if (state.relics.includes('ash-abacus')) {
    const highest = livingEnemies(state).reduce((m, e) => Math.max(m, e.debt), 0);
    if (highest >= 10) state.player.block += 2;
  }
  settleInterestAndDefault(state);
  checkCombatEnd(state);
  if (state.phase === 'player') {
    for (const enemy of livingEnemies(state)) enemy.block = 0;
    for (const enemy of livingEnemies(state)) {
      enemyActs(state, enemy);
      if (state.player.hp <= 0) break;
    }
    tickStatuses(state);
    for (const enemy of state.enemies) {
      if (!enemy.alive || enemy.fled) continue;
      const acted = currentIntent(enemy);
      enemy.intentIndex += 1;
      enemy.intentCancelled = false;
      if (acted.final) enemy.finalDemandSatisfied = false;
    }
    checkCombatEnd(state);
  }
  state.lastSnapshot = captureSnapshot(state, handBefore);
  return { ok: true };
}

export function beginNextTurn(state) {
  if (state.phase !== 'player') return { ok: false, why: 'combat over' };
  startTurn(state, false);
  return { ok: true };
}

export function endTurn(state) {
  const resolved = resolveEndTurn(state);
  if (!resolved.ok) return resolved;
  if (state.phase === 'player') beginNextTurn(state);
  return { ok: true };
}

// What a full-balance Collect would do right now (for the
// always-visible payout preview), without mutating state.
export function collectPreview(state, enemy) {
  const principal = enemy ? enemy.debt : 0;
  const raw = enemy ? vulnerableDamage(enemy, principal) : 0;
  const blocked = enemy ? Math.min(enemy.block, raw) : 0;
  const hpDamage = raw - blocked;
  return {
    principal, raw, blocked, hpDamage,
    coins: collectCoins(principal),
    bonus: principal >= COLLECT_BONUS_THRESHOLD,
    projectedHp: enemy ? Math.max(0, enemy.hp - hpDamage) : 0,
  };
}

// Card-specific preview for the selected card: damage after
// Vulnerable and Block, coins, bonus, projected HP and Seals.
export function previewCard(state, handIndex) {
  const card = state.hand[handIndex];
  if (!card) return null;
  const def = cardDef(card.id, card.upgraded);
  const enemy = primaryEnemy(state);
  const out = {
    cardId: card.id, name: def.name, cost: def.cost,
    principal: 0, raw: 0, blocked: 0, hpDamage: 0, coins: 0,
    bonus: false, invoice: 0, projectedHp: enemy ? enemy.hp : 0,
    projectedSeals: state.seals - def.cost,
  };
  if (!enemy) return out;
  if (def.invoice) {
    out.invoice = def.invoice;
    out.raw = vulnerableDamage(enemy, def.invoice);
    out.blocked = Math.min(enemy.block, out.raw);
    out.hpDamage = out.raw - out.blocked;
    out.coins = collectCoins(def.invoice);
    out.projectedHp = Math.max(0, enemy.hp - out.hpDamage);
    return out;
  }
  if (def.collectFull) {
    let principal = enemy.debt;
    if (def.debtThenCollect) principal += def.debtThenCollect;
    if (def.growNum) principal += Math.ceil((enemy.debt * def.growNum) / def.growDen);
    const vuln = enemy.vulnerable + (def.vulnerable || 0);
    const raw = vuln > 0 ? Math.floor(principal * 1.5) : principal;
    const blockLeft = Math.max(0, enemy.block - (def.removeBlock || 0));
    out.principal = principal;
    out.raw = raw;
    out.blocked = Math.min(blockLeft, raw);
    out.hpDamage = raw - out.blocked;
    out.coins = collectCoins(principal);
    out.bonus = principal >= COLLECT_BONUS_THRESHOLD;
    out.projectedHp = Math.max(0, enemy.hp - out.hpDamage);
    if (out.bonus) out.projectedSeals += 1;
    return out;
  }
  return out;
}

// A compact, order-stable digest of the combat for oracle tests.
export function combatDigest(state) {
  const foes = state.enemies.map((e) => [
    e.id, e.hp, e.block, e.debt, e.rate, e.strength,
    e.vulnerable, e.weak, e.alive ? 1 : 0, e.fled ? 1 : 0,
  ].join(':')).join('|');
  return [
    'turn=' + state.turn,
    'phase=' + state.phase,
    'hp=' + state.player.hp,
    'block=' + state.player.block,
    'seals=' + state.seals,
    'hand=' + state.hand.map((c) => c.id + (c.upgraded ? '+' : '')).join(','),
    'draw=' + state.drawPile.length,
    'discard=' + state.discardPile.length,
    'exhausted=' + state.exhaustedPile.length,
    'coins=' + state.coinsGained,
    'collected=' + state.totalCollected,
    'pacts=' + state.pacts.map((p) => p.kind + p.value).join(','),
    'foes=' + foes,
  ].join(' ');
}

export function takeEvents(state) {
  const out = state.events;
  state.events = [];
  return out;
}

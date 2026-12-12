// oracle.test.mjs — headless combat oracle for Ember Ledger.
// Six fixed-deck scenarios pin the exact turn order, interest,
// Collect, Default, Pay, Shield and Weak arithmetic; snapshots
// are taken after the enemy resolution, before the next draw.
// Content counts and legality gates are checked too, and a
// checksum over all scenario end-states catches engine drift.

import {
  createCombat, playCard, canPlay, resolveEndTurn, beginNextTurn,
  combatDigest, effectiveAttack, previewCard,
} from '../game/engine.js';
import { CARD_DEFS, STARTER_DECK, playableCards, debtTouchingCards } from '../game/cards.js';
import { NORMAL_ENEMIES, BOSS_ENEMY } from '../game/enemies.js';
import { RELIC_IDS } from '../game/relics.js';
import { TOWER_FLOORS, interestGain } from '../game/balance.js';

let failures = 0;
const digests = [];

function check(label, actual, expected) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (!ok) failures += 1;
  console.log((ok ? 'PASS ' : 'FAIL ') + label + (ok ? '' : ' — got ' + JSON.stringify(actual) + ', want ' + JSON.stringify(expected)));
  return ok;
}

const IDS = {
  T: 'till-writ', G: 'escrow-fold', I: 'red-indenture', C: 'closing-stamp',
  P: 'penny-lien', R: 'usury-ink', B: 'burn-notice', W: 'grace-petition',
  D: 'double-signature', S: 'surety-slip', E: 'early-accrual',
  X: 'receipt-index', L: 'liquidation-bell', O: 'redline-option',
};

function parseDeck(spec) {
  return spec.map((token) => {
    const upgraded = token.endsWith('+');
    const letter = upgraded ? token.slice(0, -1) : token;
    return { id: IDS[letter], upgraded };
  });
}

function combat(deckSpec, enemyId, floor, relics) {
  return createCombat({
    rng: 12345, floor: floor || 1, playerHp: 70, playerMaxHp: 70,
    deck: parseDeck(deckSpec),
    enemies: [{ id: enemyId }], deckOrder: 'as-is', relics: relics || [],
  });
}

function play(state, token) {
  const upgraded = token.endsWith('+');
  const id = IDS[upgraded ? token.slice(0, -1) : token];
  const at = state.hand.findIndex((c) => c.id === id && c.upgraded === upgraded);
  if (at < 0) throw new Error('card not in hand: ' + token + ' (hand: ' + state.hand.map((c) => c.id + (c.upgraded ? '+' : '')).join(',') + ')');
  const result = playCard(state, at, 0);
  if (!result.ok) throw new Error('play failed: ' + token + ' — ' + result.why);
}

function endAndSnapshot(state) {
  const result = resolveEndTurn(state);
  if (!result.ok) throw new Error('end turn failed: ' + result.why);
  digests.push(JSON.stringify(state.lastSnapshot));
  return state.lastSnapshot;
}

function foe(snap) { return snap.enemies[0]; }

// S1: impose, interest 6->8, collect 8 through no Block.
{
  const s = combat(['I', 'G', 'T', 'T', 'I', 'C', 'G', 'G', 'T', 'T'], 'receipt-moth', 1);
  play(s, 'I'); play(s, 'G');
  let snap = endAndSnapshot(s);
  check('S1 T1 debt 8', foe(snap).debt, 8);
  check('S1 T1 player hp 68', snap.playerHp, 68);
  check('S1 T1 player block 0', snap.playerBlock, 0);
  check('S1 T1 enemy hp 30 block 0', [foe(snap).hp, foe(snap).block], [30, 0]);
  check('S1 T1 coins 0', snap.coins, 0);
  check('S1 T1 hand 3->0', [snap.handBefore, snap.handAfter], [3, 0]);
  check('S1 T1 seals 1', snap.seals, 1);
  beginNextTurn(s);
  check('S1 T2 draw pile 5->0', s.drawPile.length, 0);
  play(s, 'C'); play(s, 'G'); play(s, 'G');
  snap = endAndSnapshot(s);
  check('S1 T2 enemy hp 22', foe(snap).hp, 22);
  check('S1 T2 debt 0', foe(snap).debt, 0);
  check('S1 T2 coins 4', snap.coins, 4);
  check('S1 T2 player hp 68 block 1', [snap.playerHp, snap.playerBlock], [68, 1]);
  check('S1 T2 hand 2->0', [snap.handBefore, snap.handAfter], [2, 0]);
  check('S1 T2 seals 0', snap.seals, 0);
  check('S1 T2 discard 10', snap.discard, 10);
}

// S2: collect 20 earns the bonus draw and Seal; Rate accrues.
{
  const s = combat(['I+', 'I', 'G', 'T', 'T', 'C', 'T', 'G', 'G', 'T', 'R'], 'receipt-moth', 3);
  check('S2 moth hp 36 at floor 3', s.enemies[0].maxHp, 36);
  play(s, 'I+'); play(s, 'I'); play(s, 'G');
  let snap = endAndSnapshot(s);
  check('S2 T1 debt 20', foe(snap).debt, 20);
  check('S2 T1 player hp 68', snap.playerHp, 68);
  check('S2 T1 hand 2->0', [snap.handBefore, snap.handAfter], [2, 0]);
  beginNextTurn(s);
  play(s, 'C');
  check('S2 bonus drew Usury Ink', s.hand.some((c) => c.id === 'usury-ink'), true);
  check('S2 seals 3 after bonus', s.seals, 3);
  play(s, 'R'); play(s, 'G'); play(s, 'G');
  snap = endAndSnapshot(s);
  check('S2 T2 enemy hp 16', foe(snap).hp, 16);
  check('S2 T2 debt 6 rate 2', [foe(snap).debt, foe(snap).rate], [6, 2]);
  check('S2 T2 coins 10', snap.coins, 10);
  check('S2 T2 player hp 68 block 1', [snap.playerHp, snap.playerBlock], [68, 1]);
  check('S2 T2 hand 2->0 seals 0', [snap.handBefore, snap.handAfter, snap.seals], [2, 0, 0]);
}

// S3: interest reaches max HP; the Default explosion is
// blockable and its +2 Strength feeds the same-turn attack.
{
  const s = combat(['I', 'I', 'T', 'T', 'G', 'I', 'I', 'G', 'T', 'T'], 'vault-bailiff', 1);
  play(s, 'I'); play(s, 'I');
  let snap = endAndSnapshot(s);
  check('S3 T1 debt 15', foe(snap).debt, 15);
  check('S3 T1 enemy block 10', foe(snap).block, 10);
  check('S3 T1 player hp 70', snap.playerHp, 70);
  check('S3 T1 hand 3->0', [snap.handBefore, snap.handAfter], [3, 0]);
  beginNextTurn(s);
  play(s, 'I'); play(s, 'I'); play(s, 'G');
  snap = endAndSnapshot(s);
  check('S3 T2 default damage 34-10=24', foe(snap).hp, 10);
  check('S3 T2 debt 0 block 0', [foe(snap).debt, foe(snap).block], [0, 0]);
  check('S3 T2 strength 2', foe(snap).strength, 2);
  check('S3 T2 bad debt 1 discard 11', [snap.badDebtInDiscard, snap.discard], [1, 11]);
  check('S3 T2 player hp 64 block 0', [snap.playerHp, snap.playerBlock], [64, 0]);
  check('S3 T2 coins 0 hand 2->0', [snap.coins, snap.handBefore, snap.handAfter], [0, 2, 0]);
}

// S4: the Tithe Rat Pays its Debt down; Rate speeds accrual.
{
  const s = combat(['I', 'T', 'T', 'G', 'G', 'R', 'G', 'T', 'T', 'C'], 'tithe-rat', 1);
  play(s, 'I');
  let snap = endAndSnapshot(s);
  check('S4 T1 debt 8 pay 5 -> 3', foe(snap).debt, 3);
  check('S4 T1 player hp 70 hand 4->0', [snap.playerHp, snap.handBefore, snap.handAfter], [70, 4, 0]);
  beginNextTurn(s);
  play(s, 'R'); play(s, 'G');
  snap = endAndSnapshot(s);
  check('S4 T2 debt 10 rate 2', [foe(snap).debt, foe(snap).rate], [10, 2]);
  check('S4 T2 player hp 67 coins 0 hand 3->0', [snap.playerHp, snap.coins, snap.handBefore, snap.handAfter], [67, 0, 3, 0]);
}

// S5: a fully absorbed Collect still pays; the Till invoice
// then punches through the remaining Block.
{
  const s = combat(['I', 'T', 'T', 'G', 'I', 'C', 'T', 'G', 'G', 'T'], 'vault-bailiff', 1);
  play(s, 'I');
  let snap = endAndSnapshot(s);
  check('S5 T1 debt 8 block 10 hand 4->0', [foe(snap).debt, foe(snap).block, snap.handBefore, snap.handAfter], [8, 10, 4, 0]);
  beginNextTurn(s);
  play(s, 'C');
  check('S5 collect absorbed block 10->2', [s.enemies[0].hp, s.enemies[0].block], [34, 2]);
  check('S5 collect coins 4 debt 0', [s.coinsGained, s.enemies[0].debt], [4, 0]);
  play(s, 'T');
  check('S5 invoice 4 through block', [s.enemies[0].hp, s.coinsGained], [30, 7]);
  play(s, 'G');
  snap = endAndSnapshot(s);
  check('S5 T2 player hp 66 block 0', [snap.playerHp, snap.playerBlock], [66, 0]);
  check('S5 T2 enemy block 0 hand 2->0', [foe(snap).block, snap.handBefore, snap.handAfter], [0, 2, 0]);
}

// S6: Burn Notice collects 19 at x1.5 with no 20+ bonus;
// Weak cuts the 9 attack to 6 before Block.
{
  const s = combat(['I', 'I', 'P', 'T', 'G', 'B', 'W', 'T', 'T', 'G', 'R'], 'receipt-moth', 1);
  play(s, 'I'); play(s, 'I'); play(s, 'P');
  let snap = endAndSnapshot(s);
  check('S6 T1 debt 19 hp 63 hand 2->0', [foe(snap).debt, snap.playerHp, snap.handBefore, snap.handAfter], [19, 63, 2, 0]);
  beginNextTurn(s);
  play(s, 'B');
  check('S6 burn floor(19*1.5)=28', [s.enemies[0].hp, s.coinsGained], [2, 10]);
  check('S6 no bonus at 19 (seals 1)', s.seals, 1);
  play(s, 'W');
  snap = endAndSnapshot(s);
  check('S6 T2 weak attack 6-4 -> hp 61', [snap.playerHp, snap.playerBlock], [61, 0]);
  check('S6 T2 hand 3->0', [snap.handBefore, snap.handAfter], [3, 0]);
  check('S6 Usury Ink remains in draw pile', s.drawPile.map((c) => c.id), ['usury-ink']);
}

// Interest formula edges: zero Debt never accrues.
check('interest 0 debt with rate', interestGain(0, 3), 0);
check('interest 6 -> 2', interestGain(6, 0), 2);
check('interest 20 -> 5', interestGain(20, 0), 5);
check('interest 3 with rate 2 -> 3', interestGain(3, 2), 3);

// Till Writ is not a full-balance Collect: no Brass Scales
// Block, Debt balance untouched, invoice coins only.
{
  const s = combat(['T', 'G', 'G', 'G', 'G', 'G', 'G', 'G', 'G', 'G'], 'receipt-moth', 1, ['brass-scales']);
  play(s, 'T');
  check('Till invoice damage 6 coins 3', [s.enemies[0].hp, s.coinsGained], [24, 3]);
  check('Till grants no Brass Scales block', s.player.block, 0);
  check('Till leaves Debt balance 0', s.enemies[0].debt, 0);
  check('Till preview invoice', previewCard(s, s.hand.findIndex((c) => c.id === 'escrow-fold')).invoice, 0);
}

// FINAL DEMAND: a 20+ principal Collect while the intent shows
// cuts the blow to 9 at floor 12; a Till invoice does not.
{
  const s = combat(['I+', 'I+', 'C', 'G', 'G', 'G', 'G', 'G', 'G', 'G'], BOSS_ENEMY, 12);
  s.enemies[0].intentIndex = 2;
  check('boss hp 124 at floor 12', s.enemies[0].maxHp, 124);
  check('final demand shows 25', effectiveAttack(s, s.enemies[0]), 25);
  play(s, 'I+'); play(s, 'I+'); play(s, 'C');
  check('final demand met at 20 principal', s.enemies[0].finalDemandSatisfied, true);
  check('final demand falls to 9', effectiveAttack(s, s.enemies[0]), 9);
  const t = combat(['T', 'G', 'G', 'G', 'G', 'G', 'G', 'G', 'G', 'G'], BOSS_ENEMY, 12);
  t.enemies[0].intentIndex = 2;
  play(t, 'T');
  check('Till does not meet final demand', t.enemies[0].finalDemandSatisfied, false);
}

// Early Accrual grows Debt past max HP without a Default check;
// the end-turn interest then Defaults for real.
{
  const s = combat(['I+', 'I', 'P', 'G', 'T', 'E', 'G', 'G', 'G', 'G'], 'receipt-moth', 1);
  play(s, 'I+'); play(s, 'I'); play(s, 'P'); play(s, 'G');
  endAndSnapshot(s);
  beginNextTurn(s);
  check('accrual setup debt 24', s.enemies[0].debt, 24);
  play(s, 'E');
  check('accrual to 30, no default yet', [s.enemies[0].debt, s.enemies[0].alive, s.phase], [30, true, 'player']);
  const snap = endAndSnapshot(s);
  check('end-turn interest defaults and kills', [foe(snap).alive, snap.phase], [false, 'won']);
}

// Receipt Index fetches the first full-balance Receipt past
// the Till Writs, and Exhausts instead of discarding.
{
  const s = combat(['X', 'G', 'G', 'G', 'G', 'T', 'T', 'C', 'G', 'G'], 'receipt-moth', 1);
  play(s, 'X');
  check('index fetched Closing Stamp', s.hand.some((c) => c.id === 'closing-stamp'), true);
  check('index exhausted, not discarded', [s.exhaustedPile.length, s.discardPile.length], [1, 0]);
}

// Legality gates.
{
  const s = combat(['C', 'L', 'O', 'P', 'G', 'G', 'G', 'G', 'G', 'G'], 'receipt-moth', 1);
  const at = (id) => s.hand.findIndex((c) => c.id === id);
  check('Closing Stamp illegal at debt 0', canPlay(s, at('closing-stamp')).ok, false);
  check('Liquidation Bell legal at debt 0', canPlay(s, at('liquidation-bell')).ok, true);
  check('Redline illegal at debt 0', canPlay(s, at('redline-option')).ok, false);
  play(s, 'P');
  check('Redline illegal at debt 3', canPlay(s, at('redline-option')).ok, false);
  play(s, 'L');
  check('Liquidation collects 13 at debt 3', [s.enemies[0].hp, s.coinsGained, s.enemies[0].debt], [17, 7, 0]);
}

// Determinism: the same plays reproduce the same digest.
{
  const runOnce = () => {
    const s = combat(['I', 'G', 'T', 'T', 'I', 'C', 'G', 'G', 'T', 'T'], 'receipt-moth', 1);
    play(s, 'I'); play(s, 'G'); resolveEndTurn(s); beginNextTurn(s);
    play(s, 'C'); resolveEndTurn(s);
    return combatDigest(s);
  };
  check('deterministic digest', runOnce(), runOnce());
}

// Content counts.
check('28 playable cards', playableCards().length, 28);
check('29 defs incl curse', Object.keys(CARD_DEFS).length, 29);
check('22 debt-touching cards', debtTouchingCards().length, 22);
check('7 normal enemies + boss', [NORMAL_ENEMIES.length, BOSS_ENEMY], [7, 'first-creditor']);
check('8 relics', RELIC_IDS.length, 8);
check('12 floors', TOWER_FLOORS, 12);
check('starter deck 4/3/2/1', [
  STARTER_DECK.filter((id) => id === 'till-writ').length,
  STARTER_DECK.filter((id) => id === 'escrow-fold').length,
  STARTER_DECK.filter((id) => id === 'red-indenture').length,
  STARTER_DECK.filter((id) => id === 'closing-stamp').length,
], [4, 3, 2, 1]);

let checksum = 0;
for (const digest of digests) {
  for (let i = 0; i < digest.length; i++) checksum = (checksum * 31 + digest.charCodeAt(i)) >>> 0;
}
console.log('CHECKSUM ' + checksum.toString(16).padStart(8, '0') + ' over ' + digests.length + ' scenario snapshots');
console.log(failures === 0 ? 'ALL PASS' : failures + ' FAILURES');
process.exit(failures === 0 ? 0 : 1);

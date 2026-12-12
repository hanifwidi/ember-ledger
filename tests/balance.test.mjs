// balance.test.mjs — greedy-bot sanity over seeded full runs.
// The bot plays real runs through the engine; the win rate is
// printed for the record and must stay clear of degenerate
// 0% / >80% outcomes. Tuning numbers are not adjusted here.

import { createRun } from '../game/run.js';
import { autoPlayRun } from '../game/demo.js';

const SEEDS = 40;
let wins = 0;
let floorsTotal = 0;
for (let i = 1; i <= SEEDS; i++) {
  const run = autoPlayRun(createRun('balance-' + i));
  if (run.outcome === 'won') wins += 1;
  floorsTotal += run.floorsCleared;
  console.log('seed balance-' + i + ': ' + run.outcome + ' floors ' + run.floorsCleared + ' hp ' + run.hp);
}
const rate = wins / SEEDS;
console.log('WIN RATE ' + wins + '/' + SEEDS + ' = ' + (rate * 100).toFixed(2) + '%');
console.log('AVG FLOORS ' + (floorsTotal / SEEDS).toFixed(2));
const ok = rate > 0 && rate <= 0.8;
console.log(ok ? 'BALANCE PASS' : 'BALANCE FAIL (degenerate win rate)');
process.exit(ok ? 0 : 1);

# EMBER LEDGER — The Burning Archive

[![make.fun bounty](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)
[![rank](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/hanifwidi/ember-ledger/rank.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)
[![reward](https://make.fun/badge/best-roguelike-deckbuilder-game-20261212-1600/hanifwidi/ember-ledger/reward.svg)](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600)

A roguelike deckbuilder about collecting debts in a burning archive-tower.
You are the spirit collector of an archive that will not stop smouldering:
every floor holds one debtor who owes more than they can pay, and your cards
are the clauses of their contracts. Impose Debt, let Interest swell it turn
by turn, then Collect it as damage and coins — but wait too long and a
debtor Defaults: the Debt explodes through its Block, a curse enters your
deck, and the debtor enrages. Draft contracts, seal Pacts, choose your route
through fights, elites, rests, shops and events, and answer the First
Creditor's FINAL DEMAND on floor 12.

Entry for the [make.fun best roguelike deckbuilder game bounty](https://make.fun/bounty/best-roguelike-deckbuilder-game-20261212-1600).

## How to play

- **The ledger loop:** Writs **Impose Debt** instead of dealing damage. At
  the end of your turn **Interest** grows every Debt by 25% (rounded up,
  minimum 1) plus 1 per Rate stack; zero Debt accrues nothing. **Collect**
  turns the full Debt balance into damage and pays coins equal to half of
  it (rounded up). Collecting a principal of 20 or more also draws a card
  and grants a Seal. Vulnerable makes Collect damage half again as large;
  enemy Block still absorbs it, and a fully absorbed Collect still pays.
- **Till Writ** stamps a separate invoice (6, or 9 upgraded) and collects
  it at once for damage and coins — it is not a full-balance Collect, so it
  earns no 20+ bonus and cannot answer FINAL DEMAND.
- **Default:** if post-interest Debt reaches the debtor's maximum HP, the
  Debt explodes as blockable damage, a **Bad Debt** curse falls into your
  discard pile, and the debtor gains +2 Strength before it acts. The combat
  screen always previews next interest, the Default threshold and the
  Collect payout, and warns in red before a Default.
- **Intents:** every debtor shows its next move — Attack, Shield, Pay
  (cuts its own Debt), Curse, Strength, or Flee. Elites flee on their sixth
  intent with their Debt unpaid: you keep collection coins but earn no
  victory coins, relic or draft. The First Creditor's FINAL DEMAND hits for
  25 unless you Collect a 20+ principal while it shows, cutting it to 9.
- **Pacts** (Cinder Trust, Silent Guarantor) persist for the whole combat
  and stack. **Exhaust** cards leave the combat after one use.
- **Combat:** 70 HP, hand of 5, 3 Seals per turn, Block, Vulnerable and
  Weak. Starting deck: 4 Till Writ, 3 Escrow Fold, 2 Red Indenture,
  1 Closing Stamp. Player Block clears at your next turn start; enemy
  Shield lasts through your turn and its Default check.
- **The run:** 12 floors of three-route branching rooms — fights (8 coins),
  elites (18 coins and a relic), rests (heal 21 or upgrade a card), shops
  (cards 35/55/85, relic 95, removal 40 +20 per use) and ledger events
  (floor 7 always offers 20 coins for 18 HP). Draft 1 of 3 cards after
  every victory. 28 contract cards (22 touch Debt), 8 relics, 7 debtor
  types and the First Creditor. Permadeath; score is floors cleared plus
  gross coins earned.
- **Controls:** click a card to preview it, then click the debtor to play
  it. Keys 1–9 select, Enter plays, E ends the turn, Esc cancels.
- **Seeds:** every run is seeded (type one on the title screen or use
  `?seed=` in the URL). Same seed, same tower.

## Running

```sh
node serve.ts        # then open http://localhost:8080
node tests/oracle.test.mjs   # headless combat oracle (6 exact scenarios)
node tests/balance.test.mjs  # greedy-bot win rate over 40 seeds
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # build the entry
```

Static files only, no build step, no network: open `game/index.html` in
desktop Chrome. All art is inline SVG drawn in code and all sound is
procedural WebAudio.

## Structure

- `game/engine.js` — the pure combat state machine (Debt, Interest,
  Collect, Default, FINAL DEMAND), shared by the browser and the tests.
- `game/cards.js`, `game/enemies.js`, `game/relics.js`, `game/balance.js` —
  every tuning number, isolated for balance work.
- `game/run.js` — the tower map, drafting, rests, shop and events.
- `game/render.js` / `game/input.js` / `game/audio.js` — presentation,
  mouse and keyboard control, procedural sound.
- `game/demo.js` — a greedy auto-player that plays real runs through the
  engine; `?shot=1..4` stages the four entry screenshots from real play.

// render.js — draws every screen of Ember Ledger as DOM.
// Parchment panels carry big readable numbers over the dark
// burning archive; debtors are original inline-SVG silhouettes,
// cards are parchment contract slips with a wax-seal cost. The
// combat screen always shows Debt, the next-interest preview,
// the Default threshold and the Collect payout together.

import { cardDef } from './cards.js';
import { intentLabel } from './enemies.js';
import { RELIC_DEFS, RELIC_IDS } from './relics.js';
import {
  currentIntent, effectiveAttack, primaryEnemy,
  collectPreview, previewCard, canPlay,
} from './engine.js';
import { reachableNodes, runScore, removeCardPrice, elitePreview } from './run.js';
import { TOWER_FLOORS, interestGain, projectedDebt, willDefault, REST_HEAL } from './balance.js';

export function esc(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function richText(text) {
  // Bold the numbers and ledger keywords so cards scan at a glance.
  return esc(text)
    .replace(/(\d+)/g, '<b>$1</b>')
    .replace(/(Debt|Collect|Interest|Block|Seals?|Vulnerable|Weak|Strength|INVOICE|Exhaust|Pact|Rate|Default)/g, '<b>$1</b>');
}

const INTENT_ICONS = {
  attack: '\u2694', shield: '\u{1F6E1}', pay: '\u{1F4B0}',
  curse: '\u{1F480}', strength: '\u{1F4AA}', flee: '\u{1F3C3}',
};

export function intentBadge(state, enemy) {
  const intent = currentIntent(enemy);
  const label = intentLabel(intent, effectiveAttack(state, enemy));
  let html = '<div class="intent-badge"><span class="ic">' + INTENT_ICONS[intent.kind] + '</span>' + esc(label) + '</div>';
  if (intent.final) {
    html += '<div class="final-condition' + (enemy.finalDemandSatisfied ? ' met' : '') + '">' +
      (enemy.finalDemandSatisfied ? 'FINAL DEMAND ANSWERED' : 'COLLECT 20+ -&gt; ATTACK 9') + '</div>';
  }
  if (enemy.intentCancelled) html += '<div class="final-condition met">INTENT STAYED</div>';
  return html;
}

export function hpBar(hp, maxHp) {
  const pct = Math.max(0, Math.min(100, (hp / maxHp) * 100));
  return '<div class="hpbar"><div class="fill" style="width:' + pct + '%"></div>' +
    '<div class="num">' + hp + ' / ' + maxHp + '</div></div>';
}

// Original debtor silhouettes, drawn as simple SVG shapes: a
// receipt moth, a shielded bailiff, a tithe rat, a soot notary,
// a brass underwriter, an escrow hare, a warrant jackal, and
// the robed First Creditor with his ledger and gavel.
export function enemyArt(shape) {
  const dark = '#3d1e33';
  const mid = '#5d3049';
  const gold = '#b08d3e';
  const red = '#a31621';
  const ember = '#ff6948';
  const edge = ' stroke="' + gold + '" stroke-width="2"';
  const shapes = {
    moth: '<ellipse cx="52" cy="58" rx="48" ry="30" fill="' + mid + '" transform="rotate(-16 52 58)"/>' +
      '<ellipse cx="148" cy="58" rx="48" ry="30" fill="' + mid + '" transform="rotate(16 148 58)"/>' +
      '<ellipse cx="56" cy="88" rx="34" ry="20" fill="#4a2540" transform="rotate(14 56 88)"/>' +
      '<ellipse cx="144" cy="88" rx="34" ry="20" fill="#4a2540" transform="rotate(-14 144 88)"/>' +
      '<path d="M24 48 L72 66 M28 64 L70 76 M176 48 L128 66 M172 64 L130 76" stroke="' + gold + '" stroke-width="2.5" opacity="0.75"/>' +
      '<circle cx="42" cy="52" r="5" fill="' + ember + '" opacity="0.85"/><circle cx="158" cy="52" r="5" fill="' + ember + '" opacity="0.85"/>' +
      '<ellipse cx="100" cy="74" rx="15" ry="40" fill="' + dark + '"' + edge + '/>' +
      '<circle cx="100" cy="40" r="13" fill="' + dark + '"' + edge + '/>' +
      '<circle cx="94" cy="38" r="3.6" fill="' + ember + '"/><circle cx="106" cy="38" r="3.6" fill="' + ember + '"/>' +
      '<path d="M92 28 Q76 8 58 6 M108 28 Q124 8 142 6" stroke="' + gold + '" stroke-width="3" fill="none"/>' +
      '<circle cx="58" cy="6" r="3" fill="' + gold + '"/><circle cx="142" cy="6" r="3" fill="' + gold + '"/>' +
      '<rect x="82" y="66" width="36" height="44" rx="3" fill="#f3e5c3"/><path d="M88 76 H112 M88 85 H112 M88 94 H106" stroke="' + dark + '" stroke-width="3"/>' +
      '<circle cx="108" cy="103" r="6" fill="' + red + '"/>' +
      '<path d="M86 112 L76 130 M114 112 L124 130" stroke="' + mid + '" stroke-width="6" stroke-linecap="round"/>',
    bailiff: '<path d="M62 4 L78 4 L74 22 L66 22Z" fill="' + red + '"/>' +
      '<path d="M70 20 L94 32 L94 58 C94 70 84 79 70 82 C56 79 46 70 46 58 L46 32Z" fill="' + dark + '"' + edge + '/>' +
      '<rect x="58" y="46" width="24" height="6" rx="3" fill="' + ember + '"/>' +
      '<path d="M42 86 L98 86 L106 148 L34 148Z" fill="' + mid + '"' + edge + '/>' +
      '<path d="M52 104 H88 M52 120 H88" stroke="' + gold + '" stroke-width="3"/>' +
      '<path d="M106 84 L128 92 L128 120 C128 134 118 143 106 146 C94 143 84 134 84 120 L84 92Z" fill="' + gold + '"/>' +
      '<path d="M106 98 L106 132 M94 112 L118 112" stroke="' + dark + '" stroke-width="4"/>' +
      '<rect x="16" y="84" width="9" height="56" rx="4" fill="' + red + '"/>',
    rat: '<path d="M34 96 C30 62 54 40 84 44 C108 48 118 70 110 92 L118 138 L84 128 L52 138 L30 118Z" fill="' + dark + '"/>' +
      '<circle cx="52" cy="40" r="11" fill="' + mid + '"/><circle cx="90" cy="38" r="11" fill="' + mid + '"/>' +
      '<circle cx="66" cy="66" r="4.5" fill="' + ember + '"/><circle cx="88" cy="64" r="4.5" fill="' + ember + '"/>' +
      '<path d="M58 84 L66 92 L74 84 L82 92 L90 84" stroke="' + ember + '" stroke-width="3.5" fill="none"/>' +
      '<path d="M118 120 Q136 128 132 146" stroke="' + mid + '" stroke-width="5" fill="none"/>' +
      '<circle cx="48" cy="116" r="9" fill="' + gold + '"/><circle cx="68" cy="124" r="9" fill="' + gold + '"/>',
    notary: '<path d="M70 6 C38 6 24 36 24 72 L24 148 L38 132 L52 148 L66 132 L80 148 L94 132 L108 148 L116 148 L116 72 C116 36 102 6 70 6Z" fill="' + dark + '"' + edge + '/>' +
      '<path d="M70 16 C52 16 42 34 42 56 C42 76 54 90 70 90 C86 90 98 76 98 56 C98 34 88 16 70 16Z" fill="#170a12"/>' +
      '<ellipse cx="59" cy="54" rx="4.5" ry="7" fill="' + ember + '"/><ellipse cx="81" cy="54" rx="4.5" ry="7" fill="' + ember + '"/>' +
      '<rect x="46" y="100" width="48" height="36" rx="3" fill="#f3e5c3"/><path d="M54 112 H86 M54 122 H80" stroke="' + dark + '" stroke-width="3"/>' +
      '<circle cx="84" cy="128" r="7" fill="' + red + '"/>' +
      '<path d="M110 104 L126 128 L134 108" stroke="' + gold + '" stroke-width="4" fill="none"/>',
    underwriter: '<rect x="44" y="4" width="52" height="34" rx="4" fill="' + dark + '"/><rect x="34" y="36" width="72" height="8" rx="3" fill="' + dark + '"/>' +
      '<circle cx="70" cy="58" r="17" fill="' + mid + '"/>' +
      '<circle cx="63" cy="56" r="3.5" fill="' + ember + '"/><circle cx="77" cy="56" r="3.5" fill="' + ember + '"/>' +
      '<path d="M46 78 L94 78 L102 148 L38 148Z" fill="' + dark + '"/>' +
      '<circle cx="52" cy="108" r="10" fill="' + gold + '"/><circle cx="70" cy="116" r="10" fill="' + gold + '"/><circle cx="88" cy="108" r="10" fill="' + gold + '"/>' +
      '<path d="M70 84 L70 100" stroke="' + red + '" stroke-width="5"/>',
    hare: '<path d="M54 44 C46 18 50 4 58 4 C66 4 68 22 64 42Z" fill="' + mid + '"/>' +
      '<path d="M86 44 C94 18 90 4 82 4 C74 4 72 22 76 42Z" fill="' + mid + '"/>' +
      '<circle cx="70" cy="62" r="22" fill="' + dark + '"/>' +
      '<circle cx="62" cy="60" r="4" fill="' + ember + '"/><circle cx="78" cy="60" r="4" fill="' + ember + '"/>' +
      '<path d="M46 86 L94 86 L104 148 L36 148Z" fill="' + mid + '"' + edge + '/>' +
      '<rect x="54" y="102" width="32" height="26" rx="3" fill="' + gold + '"/><path d="M54 115 H86" stroke="' + dark + '" stroke-width="3"/>' +
      '<path d="M48 148 L38 156 M92 148 L102 156" stroke="' + dark + '" stroke-width="7" stroke-linecap="round"/>',
    jackal: '<path d="M48 36 L40 8 L60 24Z" fill="' + mid + '"/><path d="M92 36 L100 8 L80 24Z" fill="' + mid + '"/>' +
      '<path d="M44 44 C44 24 96 24 96 44 L88 78 L70 92 L52 78Z" fill="' + dark + '"' + edge + '/>' +
      '<circle cx="60" cy="50" r="4" fill="' + ember + '"/><circle cx="80" cy="50" r="4" fill="' + ember + '"/>' +
      '<path d="M62 74 L68 82 L72 74 L78 82" stroke="' + ember + '" stroke-width="3" fill="none"/>' +
      '<path d="M46 96 L94 96 L102 148 L38 148Z" fill="' + mid + '"/>' +
      '<rect x="52" y="108" width="36" height="24" rx="3" fill="#f3e5c3"/><circle cx="80" cy="124" r="6" fill="' + red + '"/>',
    creditor: '<path d="M140 34 C116 34 104 52 106 78 L98 140 L182 140 L174 78 C176 52 164 34 140 34Z" fill="' + dark + '"' + edge + '/>' +
      '<ellipse cx="140" cy="62" rx="15" ry="18" fill="#170a12"/>' +
      '<circle cx="133" cy="60" r="3.4" fill="' + ember + '"/><circle cx="147" cy="60" r="3.4" fill="' + ember + '"/>' +
      '<path d="M112 44 L118 24 L128 38 L140 18 L152 38 L162 24 L168 44 L164 52 L116 52Z" fill="' + gold + '" stroke="#7c5a1e" stroke-width="2"/>' +
      '<circle cx="140" cy="42" r="4" fill="' + red + '"/><circle cx="124" cy="44" r="3" fill="' + ember + '"/><circle cx="156" cy="44" r="3" fill="' + ember + '"/>' +
      '<path d="M18 92 L140 80 L262 92 L262 134 L140 122 L18 134Z" fill="#f3e5c3" stroke="' + gold + '" stroke-width="2.5"/>' +
      '<path d="M140 80 L140 122" stroke="' + dark + '" stroke-width="3"/>' +
      '<path d="M34 100 L124 92 M34 110 L124 102 M34 120 L110 113 M156 92 L246 100 M156 102 L246 110 M170 113 L246 120" stroke="' + dark + '" stroke-width="3"/>' +
      '<path d="M18 92 L262 92 L262 100 L18 100Z" fill="' + red + '" opacity="0.85"/>' +
      '<circle cx="140" cy="108" r="10" fill="' + red + '"/><circle cx="140" cy="108" r="5.5" fill="none" stroke="#f3e5c3" stroke-width="2"/>' +
      '<path d="M18 92 C10 84 12 74 20 68 C20 78 24 82 28 86Z M262 92 C270 84 268 74 260 68 C260 78 256 82 252 86Z" fill="' + ember + '"/>' +
      '<path d="M22 98 C16 92 18 86 23 82 C23 89 26 92 29 95Z M258 98 C264 92 262 86 257 82 C257 89 254 92 251 95Z" fill="#ffd66b"/>' +
      '<path d="M106 84 C84 92 66 104 56 120 M174 84 C196 92 214 104 224 120" stroke="' + gold + '" stroke-width="3" fill="none"/>' +
      '<circle cx="92" cy="92" r="6" fill="' + red + '"/><circle cx="72" cy="104" r="6" fill="' + red + '"/><circle cx="56" cy="120" r="6" fill="' + red + '"/>' +
      '<circle cx="188" cy="92" r="6" fill="' + red + '"/><circle cx="208" cy="104" r="6" fill="' + red + '"/><circle cx="224" cy="120" r="6" fill="' + red + '"/>' +
      '<path d="M174 78 L206 52" stroke="' + mid + '" stroke-width="8" stroke-linecap="round"/>' +
      '<rect x="200" y="38" width="26" height="13" rx="3" fill="' + red + '" transform="rotate(-40 213 44)"/>' +
      '<circle cx="140" cy="86" r="6" fill="' + red + '"/>',
  };
  const viewBox = shape === 'moth' ? '0 0 200 136' : shape === 'creditor' ? '0 0 280 144' : '0 0 140 160';
  return '<svg viewBox="' + viewBox + '" xmlns="http://www.w3.org/2000/svg">' + (shapes[shape] || shapes.moth) + '</svg>';
}

// Small contract glyphs for card art, by card family. Till Writ
// resolves as a stamped invoice, stamp and number included.
export function cardArt(def) {
  const ink = '#2b1a10';
  const red = '#a31621';
  const gold = '#b08d3e';
  let glyph;
  if (def.id === 'folio-tabs') {
    // An open ledger with coloured folio tabs down its edge.
    glyph = '<path d="M30 13 C22 8 13 8 7 11 L7 47 C13 44 22 44 30 49 C38 44 47 44 53 47 L53 11 C47 8 38 8 30 13Z" fill="#fff7e0" stroke="' + ink + '" stroke-width="2.5"/>' +
      '<path d="M30 13 L30 49" stroke="' + ink + '" stroke-width="2.5"/>' +
      '<path d="M12 19 L25 17 M12 26 L25 24 M12 33 L22 31 M35 17 L48 19 M35 24 L48 26 M38 31 L48 33" stroke="' + ink + '" stroke-width="2"/>' +
      '<rect x="51" y="14" width="7" height="6" fill="' + red + '"/><rect x="51" y="24" width="7" height="6" fill="' + gold + '"/><rect x="51" y="34" width="7" height="6" fill="#1f4d5c"/>' +
      '<path d="M7 11 C13 8 22 8 30 13 C38 8 47 8 53 11" stroke="' + gold + '" stroke-width="2.5" fill="none"/>';
  } else if (def.id === 'burn-notice') {
    // A wax seal already burning: flame, cracks and embers.
    glyph = '<path d="M30 3 C37 11 39 16 35 22 C33 25 27 25 25 22 C21 16 23 10 30 3Z" fill="#ff6948"/>' +
      '<path d="M30 10 C33 14 34 17 32 20 C31 22 29 22 28 20 C26 17 27 13 30 10Z" fill="#ffd66b"/>' +
      '<circle cx="30" cy="38" r="17" fill="' + red + '"/><circle cx="30" cy="38" r="11.5" fill="none" stroke="#f3e5c3" stroke-width="2.5"/>' +
      '<path d="M30 31 L30 45 M24 36 L36 36" stroke="#f3e5c3" stroke-width="2.5"/>' +
      '<path d="M20 28 L27 36 L23 44 M40 27 L34 35 L38 43" stroke="#5d0a10" stroke-width="2" fill="none"/>' +
      '<circle cx="18" cy="52" r="2.6" fill="#ff6948"/><circle cx="30" cy="55" r="2.2" fill="#ffb347"/><circle cx="43" cy="52" r="2.6" fill="#ff6948"/>' +
      '<path d="M14 44 C12 48 13 51 15 53 M46 44 C48 48 47 51 45 53" stroke="' + red + '" stroke-width="3" fill="none"/>';
  } else if (def.id === 'double-signature') {
    // Two signature flourishes, each closed with its own seal.
    glyph = '<rect x="9" y="7" width="42" height="46" rx="3" fill="#fff7e0" stroke="' + ink + '" stroke-width="2.5"/>' +
      '<path d="M15 22 C20 14 24 26 28 19 C31 14 34 20 40 17" stroke="' + ink + '" stroke-width="2.5" fill="none"/>' +
      '<path d="M15 38 C20 30 24 42 28 35 C31 30 34 36 40 33" stroke="' + ink + '" stroke-width="2.5" fill="none"/>' +
      '<circle cx="44" cy="24" r="5.5" fill="' + red + '"/><circle cx="44" cy="40" r="5.5" fill="' + red + '"/>' +
      '<path d="M15 48 L34 48" stroke="' + gold + '" stroke-width="2.5"/>';
  } else if (def.invoice) {
    glyph = '<rect x="12" y="8" width="36" height="44" rx="3" fill="#fff7e0" stroke="' + ink + '" stroke-width="2.5"/>' +
      '<path d="M18 20 H42 M18 28 H42 M18 36 H34" stroke="' + ink + '" stroke-width="2.5"/>' +
      '<circle cx="40" cy="42" r="11" fill="' + red + '"/><text x="40" y="46" text-anchor="middle" font-size="10" font-weight="900" fill="#fff">' + def.invoice + '</text>' +
      '<text x="30" y="16" text-anchor="middle" font-size="6.5" font-weight="900" fill="' + red + '">INVOICE</text>';
  } else if (def.collectFull) {
    glyph = '<circle cx="30" cy="30" r="17" fill="' + gold + '"/><circle cx="30" cy="30" r="11" fill="none" stroke="' + ink + '" stroke-width="3"/>' +
      '<path d="M30 22 L30 38 M24 27 Q30 22 36 27 Q30 33 24 36" stroke="' + ink + '" stroke-width="3" fill="none"/>';
  } else if (def.type === 'Pact') {
    glyph = '<circle cx="30" cy="30" r="19" fill="' + red + '"/><circle cx="30" cy="30" r="13" fill="none" stroke="#f3e5c3" stroke-width="3"/>' +
      '<path d="M30 20 L30 40 M22 28 L38 28" stroke="#f3e5c3" stroke-width="3.5"/>';
  } else if (def.type === 'Curse') {
    glyph = '<circle cx="30" cy="27" r="16" fill="#170a12"/><circle cx="24" cy="26" r="3.5" fill="#ff6948"/><circle cx="36" cy="26" r="3.5" fill="#ff6948"/>' +
      '<path d="M20 44 L40 44 M24 50 L36 50" stroke="#170a12" stroke-width="4"/>';
  } else if (def.type === 'Reserve') {
    glyph = '<path d="M30 5 L50 12 L50 30 C50 44 41 53 30 58 C19 53 10 44 10 30 L10 12Z" fill="#1f4d5c"/>' +
      '<path d="M30 14 L30 49 M18 27 L42 27" stroke="#72d6e8" stroke-width="4"/>';
  } else {
    glyph = '<path d="M44 8 C30 14 20 28 16 48 L12 54 L20 52 C36 46 46 30 48 14Z" fill="' + ink + '"/>' +
      '<path d="M18 48 Q30 30 42 16" stroke="' + gold + '" stroke-width="3" fill="none"/>';
  }
  return '<svg viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg">' + glyph + '</svg>';
}

export function cardHtml(card, options) {
  const opts = options || {};
  const def = cardDef(card.id, card.upgraded);
  const classes = ['card', 'rarity-' + def.rarity];
  if (opts.big) classes.push('big-card');
  if (opts.selected) classes.push('selected');
  if (opts.unaffordable) classes.push('unaffordable');
  if (def.unplayable) classes.push('unplayable');
  const cost = def.unplayable ? '\u2715' : def.cost;
  return '<div class="' + classes.join(' ') + '" data-card-index="' + (opts.index ?? '') + '" data-card-id="' + card.id + '"' +
    (opts.why ? ' title="' + esc(opts.why) + '"' : '') + '>' +
    '<div class="cost">' + cost + '</div>' +
    (opts.keyHint ? '<div class="key-hint">' + opts.keyHint + '</div>' : '') +
    '<div class="card-name">' + esc(def.name) + '</div>' +
    '<div class="card-type">' + def.type + '</div>' +
    '<div class="card-art">' + cardArt(def) + '</div>' +
    '<div class="card-text">' + richText(def.text) + '</div>' +
    '<div class="rarity">' + def.rarity + '</div></div>';
}

function relicChips(run) {
  return run.relics.map((id) =>
    '<span class="relic-chip" title="' + esc(RELIC_DEFS[id].name + ': ' + RELIC_DEFS[id].text) + '">' +
    '<b>' + RELIC_DEFS[id].mark + '</b> ' + esc(RELIC_DEFS[id].name) + '</span>').join('');
}

export function topbarHtml(run) {
  const combat = run.combat;
  const hp = combat ? combat.player.hp : run.hp;
  const wallet = run.coins + (combat ? combat.coinsGained : 0);
  return '<div class="topbar">' +
    '<div class="brand">EMBER LEDGER<small>THE BURNING ARCHIVE</small></div>' +
    '<div class="stat"><span>FLOOR</span>' + Math.max(1, run.floor) + ' / ' + TOWER_FLOORS + '</div>' +
    '<div class="stat hp-stat"><span>HP</span>' + hp + ' / ' + run.maxHp + '</div>' +
    (combat ? '<div class="stat block-stat"><span>BLOCK</span>' + combat.player.block + '</div>' +
      '<div class="stat seal-stat"><span>SEALS</span>' + combat.seals + ' / 3</div>' : '') +
    '<div class="stat"><span>COINS</span>\u{1F4B0} ' + wallet + '</div>' +
    '<div class="stat"><span>DECK</span>' + run.deck.length + ' cards</div>' +
    '<div class="stat"><span>RELICS</span>' + run.relics.length + ' / ' + RELIC_IDS.length + '</div>' +
    '<div class="stat"><span>SCORE</span>' + (runScore(run) + (combat ? combat.coinsGained : 0)) + '</div>' +
    '<div class="spacer"></div>' + relicChips(run) +
    '<div class="stat"><span>SEED</span>' + esc(run.seed) + '</div></div>';
}

export function towerBackdrop() {
  return '<svg class="tower-silhouette" width="520" height="560" viewBox="0 0 520 560" xmlns="http://www.w3.org/2000/svg">' +
    '<path d="M210 560 L225 180 L245 180 L245 120 L275 120 L275 180 L295 180 L310 560Z" fill="#0a060e"/>' +
    '<path d="M245 120 L260 70 L275 120Z" fill="#0a060e"/>' +
    '<rect x="252" y="210" width="16" height="26" fill="#ff6948" opacity="0.85"/><rect x="252" y="290" width="16" height="26" fill="#ffb347" opacity="0.6"/>' +
    '<rect x="252" y="370" width="16" height="26" fill="#ffd66b" opacity="0.9"/><rect x="252" y="450" width="16" height="26" fill="#ff6948" opacity="0.5"/>' +
    '<path d="M120 560 L150 380 L180 380 L200 560Z M330 560 L350 400 L385 400 L405 560Z" fill="#0a060e"/></svg>';
}

function enemyHtml(state, enemy, index, ui) {
  const targetable = ui.selectedCard !== null && enemy.alive && !enemy.fled;
  const statuses = [];
  if (enemy.vulnerable > 0) statuses.push('<span class="vuln">Vulnerable ' + enemy.vulnerable + '</span>');
  if (enemy.weak > 0) statuses.push('<span class="weak">Weak ' + enemy.weak + '</span>');
  if (enemy.strength > 0) statuses.push('<span class="str">Strength +' + enemy.strength + '</span>');
  const pulse = ui.pulseDebt && ui.pulseDebt.includes(index) ? ' pulse' : '';
  return '<div class="enemy shape-' + enemy.shape + (enemy.boss ? ' boss-enemy' : '') + (targetable ? ' targetable' : '') + (!enemy.alive || enemy.fled ? ' dead' : '') + '" data-enemy-index="' + index + '">' +
    (enemy.alive && !enemy.fled ? intentBadge(state, enemy) : '') +
    (enemy.debt > 0 ? '<div class="debt-stamp' + pulse + '">OWES ' + enemy.debt + '</div>' : '') +
    (enemy.rate > 0 ? '<div class="rate-chip">Rate +' + enemy.rate + '</div>' : '') +
    '<div class="enemy-art">' + enemyArt(enemy.shape) + '</div>' +
    '<div class="enemy-info"><div class="enemy-name">' + esc(enemy.name) + (enemy.fled ? ' (fled)' : '') + '</div>' +
    hpBar(enemy.hp, enemy.maxHp) +
    (enemy.block > 0 ? '<div class="block-badge"><span>\u{1F6E1} Block ' + enemy.block + '</span></div>' : '') +
    (statuses.length ? '<div class="status-chips">' + statuses.join('') + '</div>' : '') +
    '</div></div>';
}

// The timing decision, readable at thumbnail size: what the
// Debt is now, what End Turn makes it, and what Collecting it
// this instant pays. The selected card's preview drives the
// collect box; without a selection the full-balance preview
// stands in.
function previewLines(state, ui) {
  const enemy = primaryEnemy(state);
  const hpLabel = enemy.boss ? 'BOSS HP ' : 'ENEMY HP ';
  const sel = ui.selectedCard !== null && state.hand[ui.selectedCard] ? previewCard(state, ui.selectedCard) : null;
  const dmgLine = (pv) => (pv.blocked > 0
    ? '<div class="preview-dmg">' + pv.raw + ' - ' + pv.blocked + ' = ' + pv.hpDamage + '</div>' +
      '<div class="preview-coins">+' + pv.coins + ' COINS</div>'
    : '<div class="preview-dmg">' + pv.hpDamage + ' DAMAGE <span class="preview-coins">+' + pv.coins + ' COINS</span></div>');
  if (sel && sel.invoice) {
    return '<div class="preview-main">INVOICE ' + sel.invoice + '</div>' + dmgLine(sel) +
      '<div class="preview-sub">' + hpLabel + sel.projectedHp + '/' + enemy.maxHp + '</div>' +
      '<div class="preview-sub">SEALS ' + sel.projectedSeals + '/3</div>';
  }
  if (sel && sel.principal > 0) {
    return '<div class="preview-main">COLLECT ' + sel.principal + '</div>' + dmgLine(sel) +
      '<div class="preview-sub">' + hpLabel + sel.projectedHp + '/' + enemy.maxHp + '</div>' +
      '<div class="preview-bonus">' + (sel.bonus ? 'DRAW 1 +1 SEAL' : 'NO BONUS (NEEDS 20+)') + '</div>' +
      '<div class="preview-sub">SEALS ' + sel.projectedSeals + '/3</div>';
  }
  const full = collectPreview(state, enemy);
  if (full.principal > 0) {
    return '<div class="preview-main">COLLECT ' + full.principal + '</div>' + dmgLine(full) +
      '<div class="preview-sub">' + hpLabel + full.projectedHp + '/' + enemy.maxHp + '</div>' +
      '<div class="preview-bonus">' + (full.bonus ? 'DRAW 1 +1 SEAL' : 'NO BONUS (NEEDS 20+)') + '</div>';
  }
  return '<div class="preview-main">COLLECT 0</div>' +
    '<div class="preview-sub">NO DEBT TO COLLECT</div>' +
    '<div class="preview-bonus">IMPOSE DEBT FIRST</div>';
}

function ledgerPanelHtml(state, ui) {
  const enemy = primaryEnemy(state);
  const gain = interestGain(enemy.debt, enemy.rate);
  const projected = projectedDebt(enemy.debt, enemy.rate);
  const danger = willDefault(enemy.debt, enemy.rate, enemy.maxHp);
  return '<div class="ledger-panel parchment">' +
    '<div class="debt-line"><span class="debt-word">DEBT</span> <span class="debt-number">' + enemy.debt + '</span></div>' +
    '<div class="endturn-line">END TURN -&gt; ' + projected + '</div>' +
    '<div class="interest-line">INTEREST +' + gain + '</div>' +
    '<div class="collect-preview">' + previewLines(state, ui) + '</div>' +
    '<div class="threshold-line">DEFAULT AT ' + enemy.maxHp + '</div>' +
    (enemy.rate > 0 ? '<div class="rate-line">RATE +' + enemy.rate + ' PER TURN</div>' : '') +
    (danger ? '<div class="default-warning">DEFAULT: +1 BAD DEBT, +2 STR, 0 COINS</div>' : '') +
    '</div>';
}

// Gold targeting line from the lifted selected card to the
// debtor. Coordinates follow the fixed combat layout: the hand
// centres in the 980px field left of the ledger column, cards
// are 158px wide on a 168px pitch, and the debtor stands at
// the centre of the stage field.
function targetLineHtml(state, ui) {
  if (ui.selectedCard === null || !state.hand[ui.selectedCard]) return '';
  const def = cardDef(state.hand[ui.selectedCard].id, state.hand[ui.selectedCard].upgraded);
  if (def.target !== 'enemy') return '';
  const n = state.hand.length;
  const total = n * 158 + (n - 1) * 10;
  const x0 = (980 - total) / 2;
  const sx = Math.round(x0 + ui.selectedCard * 168 + 79);
  return '<svg class="target-line" width="1280" height="800" viewBox="0 0 1280 800" xmlns="http://www.w3.org/2000/svg">' +
    '<line x1="' + sx + '" y1="516" x2="625" y2="316" stroke="#ffd66b" stroke-width="3" stroke-linecap="round"/>' +
    '<circle cx="625" cy="316" r="8" fill="none" stroke="#ffd66b" stroke-width="3"/>' +
    '<circle cx="' + sx + '" cy="516" r="5" fill="#ffd66b"/></svg>';
}

export function combatHtml(run, ui) {
  const state = run.combat;
  const p = state.player;
  const seals = [];
  const maxSeals = Math.max(3, state.seals);
  for (let i = 0; i < maxSeals; i++) {
    seals.push('<div class="seal' + (i < state.seals ? ' lit' : '') + '">' + (i < state.seals ? '\u2726' : '') + '</div>');
  }
  const hand = state.hand.map((card, i) => {
    const check = canPlay(state, i);
    return cardHtml(card, {
      index: i,
      keyHint: i < 9 ? String(i + 1) : '',
      selected: ui.selectedCard === i,
      unaffordable: !check.ok,
      why: check.ok ? '' : check.why,
    });
  }).join('');
  const log = state.log.slice(-4).map((line) => '<div>' + esc(line) + '</div>').join('');
  let hint = 'Click a card to preview \u00B7 click the debtor to play \u00B7 E ends turn';
  if (ui.selectedCard !== null && state.hand[ui.selectedCard]) {
    hint = 'Click the debtor to play ' + cardDef(state.hand[ui.selectedCard].id, state.hand[ui.selectedCard].upgraded).name + ' \u00B7 Esc cancels';
  } else if (state.phase !== 'player') {
    hint = state.phase === 'won' ? 'The ledger balances. Victory!' : state.phase === 'fled' ? 'The debtor escaped with the Debt!' : 'The ledger closes on you\u2026';
  }
  const pactList = state.pacts.length
    ? '<div class="pact-line">Pacts: ' + state.pacts.map((x) => (x.kind === 'cinder' ? 'Cinder +' + x.value : 'Guarantor ' + x.value)).join(' \u00B7 ') + '</div>'
    : '';
  return topbarHtml(run) + towerBackdrop() +
    '<div class="turn-banner">FLOOR ' + run.floor + ' \u00B7 TURN ' + state.turn + '</div>' +
    '<div class="enemy-stage">' + state.enemies.map((e, i) => enemyHtml(state, e, i, ui)).join('') + '</div>' +
    '<div class="player-panel parchment"><h3>\u{1F4D6} The Collector</h3>' + hpBar(p.hp, p.maxHp) +
    '<div class="player-row"><span class="player-block">\u{1F6E1} Block ' + p.block + '</span></div>' +
    '<div class="player-row"><div class="seals">' + seals.join('') + '</div><span class="seal-label">SEALS ' + state.seals + '/3</span></div>' +
    pactList + '</div>' +
    '<div class="right-column">' + ledgerPanelHtml(state, ui) +
    '<div class="pile-row">' +
    '<div class="pile parchment" data-action="view-deck"><div class="count">' + state.drawPile.length + '</div><div class="label">DRAW PILE</div></div>' +
    '<div class="pile parchment" data-action="view-discard"><div class="count">' + state.discardPile.length + '</div><div class="label">DISCARD</div></div>' +
    '<div class="pile parchment"><div class="count">' + state.exhaustedPile.length + '</div><div class="label">EXHAUSTED</div></div></div>' +
    '<button id="end-turn" class="primary" data-action="end-turn" ' + (state.phase !== 'player' ? 'disabled' : '') + '>END TURN (E)</button>' +
    '<div class="log-box parchment">' + (log || '<div>Impose Debt, let Interest grow, then Collect.</div>') + '</div></div>' +
    targetLineHtml(state, ui) +
    '<div class="hint-line">' + esc(hint) + '</div>' +
    '<div class="hand">' + hand + '</div>';
}

const NODE_META = {
  fight: { icon: '\u2694', label: 'Fight', color: '#a31621' },
  elite: { icon: '\u{1F451}', label: 'Elite', color: '#7c0f18' },
  rest: { icon: '\u{1F525}', label: 'Rest', color: '#2e6b34' },
  shop: { icon: '\u{1F4B0}', label: 'Shop', color: '#8a6a35' },
  event: { icon: '\u2753', label: 'Event', color: '#33526b' },
  boss: { icon: '\u{1F480}', label: 'BOSS', color: '#170a12' },
};

function nodePreviewHtml(run, ui) {
  const floor = run.floor + 1;
  const reachable = reachableNodes(run);
  const selected = ui.mapSelection !== null && reachable.includes(ui.mapSelection)
    ? ui.mapSelection : reachable[0];
  const node = run.map[floor - 1][selected];
  const meta = NODE_META[node.type];
  let detail = '';
  if (node.type === 'fight') detail = '8 COINS, PICK 1 OF 3';
  else if (node.type === 'elite') {
    const preview = elitePreview(node, floor);
    detail = preview.name + ' ' + preview.hp + ' HP<br>18 COINS, 1 RELIC, PICK 1 OF 3';
  } else if (node.type === 'rest') detail = 'HEAL ' + REST_HEAL + ' HP OR UPGRADE 1 CARD';
  else if (node.type === 'shop') detail = 'CARDS 35/55/85 \u00B7 RELIC 95 \u00B7 REMOVAL ' + removeCardPrice(run);
  else if (node.type === 'event') detail = floor === 7 ? 'PAY 20 COINS TO HEAL 18 HP, OR DECLINE' : 'A LEDGER EVENT AWAITS';
  else if (node.type === 'boss') detail = 'THE FIRST CREDITOR \u00B7 FLOOR 12 \u00B7 30 COINS';
  return '<div class="map-preview parchment">' +
    '<div class="map-preview-title">FLOOR ' + floor + ' \u00B7 ' + meta.label.toUpperCase() + '</div>' +
    '<div class="map-preview-detail">' + detail + '</div>' +
    '<button class="big primary" data-action="enter-node">ENTER FLOOR ' + floor + '</button></div>';
}

export function mapHtml(run, ui) {
  const reachable = reachableNodes(run);
  const selected = ui.mapSelection !== null && reachable.includes(ui.mapSelection)
    ? ui.mapSelection : reachable[0];
  const W = 600;
  const H = 640;
  const rowH = H / TOWER_FLOORS;
  const pos = (floor, index, width) => ({
    x: width === 1 ? W / 2 : 90 + (index * (W - 180)) / (width - 1),
    y: H - rowH * (floor - 0.5),
  });
  let edges = '';
  let nodes = '';
  run.map.forEach((row, fi) => {
    const floor = fi + 1;
    row.forEach((node, ni) => {
      const from = pos(floor, ni, row.length);
      node.next.forEach((nj) => {
        const to = pos(floor + 1, nj, run.map[fi + 1].length);
        const onPath = run.visited.includes(floor + ':' + ni) && run.visited.includes((floor + 1) + ':' + nj);
        edges += '<line x1="' + from.x + '" y1="' + from.y + '" x2="' + to.x + '" y2="' + to.y + '" stroke="' +
          (onPath ? '#ffd66b' : 'rgba(255,240,210,0.55)') + '" stroke-width="' + (onPath ? 5 : 3) + '"/>';
      });
    });
  });
  run.map.forEach((row, fi) => {
    const floor = fi + 1;
    row.forEach((node, ni) => {
      const p = pos(floor, ni, row.length);
      const meta = NODE_META[node.type];
      const isCurrent = run.floor === floor && run.nodeIndex === ni;
      const isReachable = floor === run.floor + 1 && reachable.includes(ni);
      const isSelected = isReachable && ni === selected;
      const wasVisited = run.visited.includes(floor + ':' + ni);
      const r = node.type === 'boss' ? 36 : 18;
      const labelY = p.y + r + 15;
      nodes += '<g class="map-node' + (isReachable ? '' : ' locked') + (isSelected ? ' selected-node' : '') + '" data-node-index="' + ni + '" data-floor="' + floor + '">' +
        (isReachable ? '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + (r + 7) + '" fill="none" stroke="' + (isSelected ? '#ff6948' : '#ffd66b') + '" stroke-width="' + (isSelected ? 4 : 3) + '"><animate attributeName="r" values="' + (r + 5) + ';' + (r + 9) + ';' + (r + 5) + '" dur="1.6s" repeatCount="indefinite"/></circle>' : '') +
        '<circle cx="' + p.x + '" cy="' + p.y + '" r="' + r + '" fill="' + (wasVisited ? '#b08d3e' : '#f3e5c3') + '" stroke="' + meta.color + '" stroke-width="' + (isCurrent || isSelected ? 5 : 3) + '"/>' +
        '<text x="' + p.x + '" y="' + (p.y + 7) + '" text-anchor="middle" font-size="' + (node.type === 'boss' ? 32 : 19) + '">' + meta.icon + '</text>' +
        (node.type === 'boss'
          ? '<text x="' + (p.x + r + 10) + '" y="' + (p.y + 5) + '" font-size="14" font-weight="900" fill="#ffd66b">THE FIRST CREDITOR FLOOR 12</text>'
          : '<text x="' + p.x + '" y="' + labelY + '" text-anchor="middle" font-size="13.5" font-weight="700" fill="#fff0d2">' + meta.label + '</text>') +
        (isCurrent ? '<text x="' + p.x + '" y="' + (p.y - r - 6) + '" text-anchor="middle" font-size="12" font-weight="900" fill="#ffd66b">YOU</text>' : '') +
        '</g>';
    });
  });
  return topbarHtml(run) + towerBackdrop() +
    '<div class="screen"><div class="screen-title map-title">THE BURNING ARCHIVE</div>' +
    '<div class="screen-sub map-sub">' + run.floorsCleared + '/12 CLEARED \u00B7 HP ' + run.hp + '/' + run.maxHp +
    ' \u00B7 COINS ' + run.coins + ' \u00B7 DECK ' + run.deck.length + ' \u00B7 RELICS ' + run.relics.length + '/8</div>' +
    '<div class="map-wrap"><svg width="' + W + '" height="' + (H + 32) + '" viewBox="0 -16 ' + W + ' ' + (H + 32) + '">' + edges + nodes + '</svg></div>' +
    nodePreviewHtml(run, ui) +
    '<div class="map-legend parchment"><div class="legend-types">' +
    '\u2694 Fight \u00B7 \u{1F451} Elite \u00B7 \u{1F525} Rest \u00B7 \u{1F4B0} Shop \u00B7 \u2753 Event \u00B7 \u{1F480} Boss</div>' +
    'Click a glowing room to preview it, then ENTER. Elites drop relics but may flee. Rest heals ' +
    REST_HEAL + ' or upgrades. The First Creditor waits on floor 12.</div></div>';
}

function synergyText(cardId) {
  const def = cardDef(cardId, false);
  if (def.invoice) return 'INVOICE ' + def.invoice + ' -> ' + def.invoice + ' DAMAGE';
  if (def.collectFull) {
    let principal = 20;
    if (def.debtThenCollect) principal += def.debtThenCollect;
    if (def.growNum) principal += Math.ceil((20 * def.growNum) / def.growDen);
    const damage = def.vulnerable ? Math.floor(principal * 1.5) : principal;
    return '20 DEBT -> ' + damage + ' DAMAGE';
  }
  if (def.debt) return 'IMPOSE ' + def.debt + ' DEBT -> COLLECT ' + def.debt;
  if (def.draw) return 'DRAW ' + def.draw + ' CARDS';
  if (def.pact) return 'PACT: ' + def.text.split(':')[1].trim().toUpperCase();
  if (def.block) return 'GAIN ' + def.block + ' BLOCK';
  return def.text.toUpperCase();
}

export function draftHtml(run, ui) {
  const selected = ui.draftSelection !== null && run.draftOffer[ui.draftSelection] ? ui.draftSelection : 0;
  const cards = run.draftOffer.map((id, i) =>
    cardHtml({ id, upgraded: false }, { big: true, index: i, selected: i === selected })).join('');
  const relicNote = run.lastRelic && run.combatKind === 'elite'
    ? ' \u00B7 Relic gained: <b>' + esc(RELIC_DEFS[run.lastRelic].name) + '</b>' : '';
  return topbarHtml(run) + towerBackdrop() +
    '<div class="screen"><div class="screen-title">SIGN A NEW CLAUSE</div>' +
    '<div class="draft-context">CHOOSE 1 OF 3 \u00B7 HP ' + run.hp + '/' + run.maxHp + ' \u00B7 WALLET ' + run.coins + '</div>' +
    '<div class="draft-context earnings">+' + run.lastCollection + ' COLLECTION +' + run.lastReward + ' VICTORY' + relicNote + '</div>' +
    '<div class="draft-context">DECK ' + run.deck.length + ' -&gt; ' + (run.deck.length + 1) + '</div>' +
    '<div class="draft-row">' + cards + '</div>' +
    '<div class="synergy-box parchment">' + esc(synergyText(run.draftOffer[selected])) + '</div>' +
    '<div class="skip-row"><button class="big" data-action="skip-draft">SKIP</button> ' +
    '<button class="big primary" data-action="sign-clause">SIGN CLAUSE</button></div></div>';
}

export function restHtml(run) {
  const healAmount = Math.min(run.maxHp - run.hp, REST_HEAL);
  const upgradable = run.deck.map((card, i) => ({ card, i })).filter(({ card }) => !card.upgraded && card.id !== 'bad-debt');
  return topbarHtml(run) + towerBackdrop() +
    '<div class="screen"><div class="screen-title">\u{1F525} A Quiet Landing</div>' +
    '<div class="screen-sub">Rest heals ' + REST_HEAL + ' HP \u2014 or rewrite one contract stronger. HP ' + run.hp + '/' + run.maxHp + '</div>' +
    '<div class="skip-row"><button class="big primary" data-action="rest-heal">Rest \u00B7 heal ' + healAmount + ' HP</button></div>' +
    '<div class="screen-sub" style="margin-top:16px">\u2026or upgrade a card:</div>' +
    '<div class="deck-grid">' + upgradable.map(({ card, i }) => cardHtml(card, { index: i })).join('') + '</div></div>';
}

export function shopHtml(run, ui) {
  const stock = run.shopStock;
  const cardItems = stock.cards.map((item, i) =>
    '<div class="shop-item">' + cardHtml({ id: item.id, upgraded: false }, { big: true, index: i, unaffordable: run.coins < item.price }) +
    (item.sold ? '<div class="sold-tag">SOLD</div>' : '<div class="price-tag">\u{1F4B0} ' + item.price + '</div>') + '</div>').join('');
  const relicItem = stock.relic
    ? '<div class="shop-item"><div class="parchment" style="width:280px;height:392px;padding:28px 20px;text-align:center" data-action="buy-relic">' +
      '<div class="relic-chip big-relic">' + RELIC_DEFS[stock.relic.id].mark + '</div>' +
      '<div class="card-name" style="font-family:Georgia,serif;font-size:20px;font-weight:800">' + esc(RELIC_DEFS[stock.relic.id].name) + '</div>' +
      '<p style="font-size:15px;margin-top:10px;line-height:1.4">' + esc(RELIC_DEFS[stock.relic.id].text) + '</p></div>' +
      (stock.relic.sold ? '<div class="sold-tag">SOLD</div>' : '<div class="price-tag">\u{1F4B0} ' + stock.relic.price + '</div>') + '</div>'
    : '';
  const removePrice = removeCardPrice(run);
  const removeGrid = ui.removeMode
    ? '<div class="screen-sub" style="margin-top:14px">Choose a card to strike from the ledger (\u{1F4B0} ' + removePrice + '):</div>' +
      '<div class="deck-grid">' + run.deck.map((card, i) => cardHtml(card, { index: i })).join('') + '</div>'
    : '';
  return topbarHtml(run) + towerBackdrop() +
    '<div class="screen"><div class="screen-title">\u{1F4B0} The Pawnbroker of Ash</div>' +
    '<div class="screen-sub">Coins ' + run.coins + ' \u00B7 Click a contract to buy it \u00B7 Removing a card costs ' + removePrice + '</div>' +
    '<div class="shop-row">' + cardItems + relicItem + '</div>' + removeGrid +
    '<div class="skip-row"><button data-action="toggle-remove">Remove a card (\u{1F4B0} ' + removePrice + ')</button> ' +
    '<button class="big primary" data-action="leave-shop">Leave shop</button></div></div>';
}

export function eventHtml(run) {
  const ev = run.eventState;
  const body = ev.resolved
    ? '<p>' + esc(ev.resolved) + '</p><div class="choice-list"><button data-action="leave-event">Continue the descent</button></div>'
    : '<p>' + esc(ev.def.text) + '</p><div class="choice-list">' +
      ev.def.choices.map((c, i) => '<button data-choice-index="' + i + '">' + esc(c.label) + '</button>').join('') + '</div>';
  return topbarHtml(run) + towerBackdrop() +
    '<div class="screen"><div class="panel-center parchment"><h2>' + esc(ev.def.title) + '</h2>' + body + '</div></div>';
}

export function endHtml(run) {
  const won = run.outcome === 'won';
  return topbarHtml(run) + towerBackdrop() +
    '<div class="screen"><div class="screen-title">' + (won ? '\u{1F451} THE LEDGER BALANCES' : '\u{1F480} WRITTEN OFF') + '</div>' +
    '<div class="screen-sub">' + (won
      ? 'The First Creditor\u2019s account is settled. The archive cools.'
      : 'Your name is entered in red ink. The archive keeps the rest.') + '</div>' +
    '<div class="end-stats">' +
    '<div class="parchment"><div class="num">' + run.floorsCleared + '</div><div class="lab">FLOORS CLEARED</div></div>' +
    '<div class="parchment"><div class="num">' + run.totalCollected + '</div><div class="lab">DEBT COLLECTED</div></div>' +
    '<div class="parchment"><div class="num">' + run.coinsCollected + '</div><div class="lab">COINS EARNED</div></div>' +
    '<div class="parchment"><div class="num">' + runScore(run) + '</div><div class="lab">SCORE</div></div></div>' +
    '<div class="draft-context">Seed: ' + esc(run.seed) + ' \u00B7 Fights won: ' + run.fightsWon + ' \u00B7 Deck: ' + run.deck.length + ' cards \u00B7 Relics: ' + run.relics.length + '</div>' +
    '<div class="skip-row"><button class="big primary" data-action="retry-new">New descent (new seed)</button> ' +
    '<button class="big" data-action="retry-same">Retry this seed</button></div></div>';
}

export function titleHtml(seedText) {
  return towerBackdrop() +
    '<div class="title-screen"><h1>EMBER LEDGER</h1>' +
    '<div class="subtitle">THE BURNING ARCHIVE</div>' +
    '<div class="pitch parchment">You are the spirit collector of a burning archive-tower. ' +
    '<b>Impose Debt</b> on its debtors, let <b>Interest</b> swell it by 25% each turn, then <b>Collect</b> it as damage and coins \u2014 ' +
    'collect 20 or more for a bonus draw and Seal. Wait too long and a debtor <b>Defaults</b>: the Debt explodes through its Block, a curse enters your deck, and the debtor enrages. ' +
    'Stamp Till invoices, seal Pacts, draft contracts, climb 12 floors, and answer the First Creditor\u2019s FINAL DEMAND.</div>' +
    '<div class="seed-row"><input id="seed-input" value="' + esc(seedText) + '" aria-label="Run seed">' +
    '<button class="big primary" data-action="begin">Begin the Descent</button></div>' +
    '<div class="controls-line">Mouse: click a card to preview, click the debtor to play \u00B7 Keys 1\u20139: select \u00B7 Enter: play \u00B7 E: end turn \u00B7 Esc: cancel<br>' +
    'Every run is seeded and permadeath is final. Same seed, same tower.</div></div>';
}

export function deckModalHtml(title, cards) {
  return '<div class="modal-backdrop"><div class="modal parchment"><h2>' + esc(title) + ' (' + cards.length + ')</h2>' +
    '<div class="deck-grid">' + cards.map((card) => cardHtml(card, {})).join('') + '</div>' +
    '<div class="close-row"><button class="primary" data-action="close-modal">Close (Esc)</button></div></div></div>';
}

export function renderApp(run, ui) {
  if (!run) return titleHtml(ui.seedText || 'ember-ledger');
  switch (run.screen) {
    case 'combat': return combatHtml(run, ui);
    case 'map': return mapHtml(run, ui);
    case 'draft': return draftHtml(run, ui);
    case 'rest': return restHtml(run);
    case 'shop': return shopHtml(run, ui);
    case 'event': return eventHtml(run);
    case 'end': return endHtml(run);
    default: return mapHtml(run, ui);
  }
}

// Floating combat text: damage, interest growth, collects,
// invoices and defaults rise over the debtor they belong to.
export function spawnFloaters(events, stageEl) {
  const layer = stageEl.querySelector('#floaters');
  if (!layer) return [];
  const stageRect = stageEl.getBoundingClientRect();
  const spawned = [];
  const place = (x, y, text, cls) => {
    const el = document.createElement('div');
    el.className = 'floater ' + cls;
    el.textContent = text;
    el.style.left = x + 'px';
    el.style.top = y + 'px';
    layer.appendChild(el);
    spawned.push(el);
    setTimeout(() => el.remove(), 2600);
  };
  const enemyCenter = (index) => {
    const el = stageEl.querySelector('[data-enemy-index="' + index + '"]');
    if (!el) return { x: 640, y: 300 };
    const r = el.getBoundingClientRect();
    return { x: r.left - stageRect.left + r.width / 2, y: r.top - stageRect.top + 90 };
  };
  const interestByTarget = new Map();
  for (const ev of events) {
    if (ev.kind === 'interest') interestByTarget.set(ev.target, ev);
  }
  const lane = new Map();
  const nextLane = (target) => {
    const n = lane.get(target) || 0;
    lane.set(target, n + 1);
    return n;
  };
  for (const ev of events) {
    if (ev.kind === 'damage' && ev.amount > 0) {
      const p = enemyCenter(ev.target);
      place(p.x - 40, p.y - nextLane(ev.target) * 30, '-' + ev.amount, 'dmg');
    } else if (ev.kind === 'interest') {
      if (interestByTarget.get(ev.target) !== ev) continue;
      const p = enemyCenter(ev.target);
      place(p.x + 96, p.y - 96 - nextLane(ev.target) * 28, '+' + ev.amount + ' interest', 'interest');
    } else if (ev.kind === 'collect') {
      const p = enemyCenter(ev.target);
      place(p.x, p.y - 44 - nextLane(ev.target) * 28, 'COLLECTED ' + ev.amount + ' \u00B7 +' + ev.coins + ' coins', 'collect');
    } else if (ev.kind === 'invoice') {
      const p = enemyCenter(ev.target);
      place(p.x, p.y - 44 - nextLane(ev.target) * 28, 'INVOICE ' + ev.amount + ' \u00B7 +' + ev.coins + ' coins', 'collect');
    } else if (ev.kind === 'default') {
      const p = enemyCenter(ev.target);
      place(p.x, p.y - 44, 'DEFAULT! -' + ev.amount, 'bad');
    } else if (ev.kind === 'finalDemandMet') {
      const p = enemyCenter(ev.target);
      place(p.x, p.y - 110, 'FINAL DEMAND -> 9', 'collect');
    } else if (ev.kind === 'intentStayed') {
      const p = enemyCenter(ev.target);
      place(p.x, p.y - 110, 'INTENT STAYED', 'good');
    } else if (ev.kind === 'playerDamage' && ev.amount > 0) {
      place(330, 430, '-' + ev.amount + ' HP', 'bad');
    } else if (ev.kind === 'debt') {
      if (interestByTarget.has(ev.target)) continue;
      const p = enemyCenter(ev.target);
      place(p.x + 92, p.y - 30 - nextLane(ev.target) * 26, '+' + ev.amount + ' Debt', 'interest');
    } else if (ev.kind === 'fled') {
      const p = enemyCenter(ev.target);
      place(p.x, p.y - 44, 'FLED with ' + ev.debt + ' Debt!', 'bad');
    }
  }
  return spawned;
}

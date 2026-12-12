// input.js — mouse and keyboard control for Ember Ledger.
// Click a card to select it and read its Collect preview, then
// click the debtor to play it; self-target cards play at once.
// Keys 1-9 select, Enter plays the selection, E ends the turn,
// Esc cancels. This module also boots the app, reads ?seed= and
// ?shot= from the URL, and routes every screen's clicks back
// into run.js and engine.js.

import { cardDef } from './cards.js';
import { playCard, endTurn, takeEvents } from './engine.js';
import {
  createRun, chooseNode, finishCombat, takeDraft, restHeal, restUpgrade,
  buyShopCard, buyShopRelic, buyCardRemoval, leaveShop, chooseEvent, leaveEvent,
  reachableNodes,
} from './run.js';
import { renderApp, spawnFloaters, deckModalHtml } from './render.js';
import { initAudio, sfxPlayCard, sfxForEvents } from './audio.js';

const app = {
  run: null,
  ui: {
    selectedCard: null, targetIndex: 0, mapSelection: null,
    draftSelection: 0, removeMode: false, seedText: 'ember-ledger', pulseDebt: [],
  },
  busy: false,
};

const stageEl = document.getElementById('stage');
const appEl = document.getElementById('app');
const overlayEl = document.getElementById('overlay');

function render() {
  appEl.innerHTML = renderApp(app.run, app.ui);
}

function showEvents(events) {
  sfxForEvents(events);
  const interestTargets = events.filter((e) => e.kind === 'interest').map((e) => e.target);
  if (interestTargets.length) {
    app.ui.pulseDebt = interestTargets;
    render();
    setTimeout(() => { app.ui.pulseDebt = []; }, 800);
  }
  spawnFloaters(events, stageEl);
}

function afterCombatAction() {
  const state = app.run.combat;
  const events = takeEvents(state);
  render();
  showEvents(events);
  if (state.phase !== 'player') {
    app.busy = true;
    setTimeout(() => {
      finishCombat(app.run);
      app.ui.selectedCard = null;
      app.ui.mapSelection = null;
      app.ui.draftSelection = 0;
      app.busy = false;
      render();
    }, 1100);
  }
}

function tryPlayCard(handIndex, targetIndex) {
  const state = app.run.combat;
  const result = playCard(state, handIndex, targetIndex);
  if (!result.ok) {
    render();
    return false;
  }
  sfxPlayCard();
  app.ui.selectedCard = null;
  afterCombatAction();
  return true;
}

function pickCard(handIndex) {
  const state = app.run.combat;
  if (!state || state.phase !== 'player' || app.busy) return;
  const card = state.hand[handIndex];
  if (!card) return;
  const def = cardDef(card.id, card.upgraded);
  if (def.target === 'enemy') {
    if (app.ui.selectedCard === handIndex) {
      tryPlayCard(handIndex, 0);
      return;
    }
    app.ui.selectedCard = handIndex;
    app.ui.targetIndex = 0;
    render();
    return;
  }
  tryPlayCard(handIndex, undefined);
}

function pickEnemy(enemyIndex) {
  if (app.ui.selectedCard === null) return;
  tryPlayCard(app.ui.selectedCard, enemyIndex);
}

function doEndTurn() {
  const state = app.run.combat;
  if (!state || state.phase !== 'player' || app.busy) return;
  app.ui.selectedCard = null;
  endTurn(state);
  afterCombatAction();
}

function openDeckModal(title, cards) {
  overlayEl.innerHTML = deckModalHtml(title, cards);
}
function closeModal() {
  overlayEl.innerHTML = '';
}

function enterSelectedNode() {
  const run = app.run;
  const reachable = reachableNodes(run);
  const selected = app.ui.mapSelection !== null && reachable.includes(app.ui.mapSelection)
    ? app.ui.mapSelection : reachable[0];
  chooseNode(run, selected);
  app.ui.selectedCard = null;
  app.ui.mapSelection = null;
  app.ui.draftSelection = 0;
  render();
  if (run.screen === 'combat') showEvents(takeEvents(run.combat));
}

function handleAction(action, el) {
  const run = app.run;
  if (action === 'begin') {
    const input = document.getElementById('seed-input');
    const seed = input && input.value.trim() ? input.value.trim() : 'ember-ledger';
    app.run = createRun(seed);
    render();
    return;
  }
  if (!run) return;
  if (action === 'end-turn') doEndTurn();
  else if (action === 'enter-node') enterSelectedNode();
  else if (action === 'sign-clause') {
    takeDraft(run, run.draftOffer[app.ui.draftSelection] || run.draftOffer[0]);
    app.ui.draftSelection = 0;
    render();
  } else if (action === 'skip-draft') { takeDraft(run, null); app.ui.draftSelection = 0; render(); }
  else if (action === 'rest-heal') { restHeal(run); render(); }
  else if (action === 'leave-shop') { leaveShop(run); app.ui.removeMode = false; render(); }
  else if (action === 'toggle-remove') { app.ui.removeMode = !app.ui.removeMode; render(); }
  else if (action === 'buy-relic') { buyShopRelic(run); render(); }
  else if (action === 'leave-event') { leaveEvent(run); render(); }
  else if (action === 'close-modal') closeModal();
  else if (action === 'view-deck') {
    if (run.combat) openDeckModal('Draw pile', run.combat.drawPile);
    else openDeckModal('Your deck', run.deck);
  } else if (action === 'view-discard') {
    if (run.combat) openDeckModal('Discard pile', run.combat.discardPile);
  } else if (action === 'retry-new') {
    app.run = createRun(run.seed + '-again-' + (run.fightsWon + run.floorsCleared + 1));
    render();
  } else if (action === 'retry-same') {
    app.run = createRun(run.seed);
    render();
  }
}

function handleClick(event) {
  initAudio();
  const run = app.run;
  const actionEl = event.target.closest('[data-action]');
  if (actionEl) {
    handleAction(actionEl.dataset.action, actionEl);
    return;
  }
  const choiceEl = event.target.closest('[data-choice-index]');
  if (choiceEl && run && run.screen === 'event') {
    chooseEvent(run, Number(choiceEl.dataset.choiceIndex));
    render();
    return;
  }
  const nodeEl = event.target.closest('[data-node-index]');
  if (nodeEl && run && run.screen === 'map') {
    const floor = Number(nodeEl.dataset.floor);
    if (floor === run.floor + 1) {
      app.ui.mapSelection = Number(nodeEl.dataset.nodeIndex);
      render();
    }
    return;
  }
  const enemyEl = event.target.closest('[data-enemy-index]');
  if (enemyEl && run && run.screen === 'combat') {
    pickEnemy(Number(enemyEl.dataset.enemyIndex));
    return;
  }
  const cardEl = event.target.closest('[data-card-index]');
  if (cardEl && run) {
    const index = Number(cardEl.dataset.cardIndex);
    if (run.screen === 'combat') pickCard(index);
    else if (run.screen === 'draft') { app.ui.draftSelection = index; render(); }
    else if (run.screen === 'rest') { restUpgrade(run, index); render(); }
    else if (run.screen === 'shop') {
      if (app.ui.removeMode) { buyCardRemoval(run, index); app.ui.removeMode = false; }
      else buyShopCard(run, index);
      render();
    }
  }
}

function handleKey(event) {
  const run = app.run;
  if (event.key === 'Escape') {
    if (overlayEl.innerHTML) { closeModal(); return; }
    app.ui.selectedCard = null;
    render();
    return;
  }
  if (!run) {
    if (event.key === 'Enter') handleAction('begin');
    return;
  }
  if (run.screen === 'map' && event.key === 'Enter') {
    enterSelectedNode();
    return;
  }
  if (run.screen === 'draft' && event.key === 'Enter') {
    handleAction('sign-clause');
    return;
  }
  if (run.screen !== 'combat') return;
  if (event.key >= '1' && event.key <= '9') {
    pickCard(Number(event.key) - 1);
  } else if (event.key === 'Enter' || event.key === ' ') {
    if (app.ui.selectedCard !== null) pickEnemy(0);
    event.preventDefault();
  } else if (event.key === 'e' || event.key === 'E') {
    doEndTurn();
  }
}

function fitStage() {
  const scale = Math.min(window.innerWidth / 1280, window.innerHeight / 800, 1.4);
  stageEl.style.transform = 'scale(' + scale + ')';
  stageEl.style.transformOrigin = 'top center';
}

// Boot: read the seed from the URL, wire input, and either show
// the title screen or let the screenshot driver take over.
export function bootApp() {
  const params = new URLSearchParams(window.location.search);
  const seed = params.get('seed');
  if (seed) app.ui.seedText = seed;
  document.addEventListener('click', handleClick);
  document.addEventListener('keydown', handleKey);
  window.addEventListener('resize', fitStage);
  fitStage();
  const shot = params.get('shot');
  if (shot) {
    document.body.classList.add('shot');
    import('./demo.js').then((demo) => demo.runShot(Number(shot), app, render, showEvents));
    return;
  }
  render();
}

export { app, render, showEvents, afterCombatAction };

bootApp();

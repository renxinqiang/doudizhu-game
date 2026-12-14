(function (global) {
  'use strict';

  var DDZ = (global.DDZ = global.DDZ || {});

  // ---------------------------------------------------------------------------
  // Internal UI Controller State
  // ---------------------------------------------------------------------------
  var dom = {};
  var selectedIds = new Set();
  var cachedHints = [];
  var cachedHintKey = '';
  var hintIndex = 0;

  var aiTimerId = null;
  var endModalTimerId = null;
  var vfxTimerId = null;
  var shakeTimerId = null;
  var sessionToken = 0;

  var lastHandSignature = '';
  var prevBottomRevealed = false;
  var prevMultiplier = 1;
  var highlightBottomIds = new Set();
  var roundEndHandled = false;
  var audioUnlocked = false;

  // Drag-across range selection state
  var dragState = {
    active: false,
    startIdx: -1,
    lastIdx: -1,
    mode: 'select', // 'select' | 'deselect'
    snapshot: new Set(),
    handIds: []
  };

  // ---------------------------------------------------------------------------
  // Defensive Helpers
  // ---------------------------------------------------------------------------
  function getGame() {
    return global.DDZ && global.DDZ.Game ? global.DDZ.Game : null;
  }

  function getRules() {
    return global.DDZ && global.DDZ.Rules ? global.DDZ.Rules : null;
  }

  function getAudio() {
    return global.DDZ && global.DDZ.Audio ? global.DDZ.Audio : null;
  }

  function safeAudio(method) {
    var audio = getAudio();
    if (!audio || typeof audio[method] !== 'function') return undefined;
    try {
      var args = Array.prototype.slice.call(arguments, 1);
      return audio[method].apply(audio, args);
    } catch (_err) {
      return undefined;
    }
  }

  function unlockAudio() {
    if (audioUnlocked) return;
    audioUnlocked = true;
    safeAudio('init');
  }

  function formatNumber(n) {
    var num = Number(n) || 0;
    return num.toLocaleString('zh-CN');
  }

  function clearScheduledTimers() {
    if (aiTimerId !== null) {
      clearTimeout(aiTimerId);
      aiTimerId = null;
    }
    if (endModalTimerId !== null) {
      clearTimeout(endModalTimerId);
      endModalTimerId = null;
    }
    if (vfxTimerId !== null) {
      clearTimeout(vfxTimerId);
      vfxTimerId = null;
    }
    if (shakeTimerId !== null) {
      clearTimeout(shakeTimerId);
      shakeTimerId = null;
    }
  }

  function getActiveTargetCombo(state, seat) {
    if (!state || !state.lastPlay) return null;
    if (state.lastPlay.seat === seat) return null;
    return state.lastPlay.combo || null;
  }

  function buildHandSignature(hand) {
    if (!hand || !hand.length) return '';
    var parts = new Array(hand.length);
    for (var i = 0; i < hand.length; i++) {
      parts[i] = hand[i].id;
    }
    return parts.join(',');
  }

  // ---------------------------------------------------------------------------
  // DOM Caching & Event Binding
  // ---------------------------------------------------------------------------
  function cacheDom() {
    dom.tableFelt = document.getElementById('table-felt');
    dom.bottomSlots = document.getElementById('bottom-cards-slots');
    dom.hudBaseScore = document.getElementById('hud-base-score');
    dom.hudMultiplier = document.getElementById('hud-multiplier');
    dom.hudMultiplierPill = document.getElementById('hud-multiplier-pill');
    dom.hudBeans = document.getElementById('hud-beans');
    dom.hudStats = document.getElementById('hud-stats');
    dom.hudStreak = document.getElementById('hud-streak');

    dom.btnRules = document.getElementById('btn-rules');
    dom.btnMute = document.getElementById('btn-mute');
    dom.muteIcon = document.getElementById('mute-icon');
    dom.muteLabel = document.getElementById('mute-label');
    dom.btnRestart = document.getElementById('btn-restart');

    dom.tableMessage = document.getElementById('table-message');
    dom.handStage = document.getElementById('hand-stage');
    dom.humanHand = document.getElementById('human-hand');

    dom.biddingControls = document.getElementById('bidding-controls');
    dom.playingControls = document.getElementById('playing-controls');
    dom.waitIndicator = document.getElementById('wait-indicator');
    dom.waitText = document.getElementById('wait-text');

    dom.btnPass = document.getElementById('btn-pass');
    dom.btnHint = document.getElementById('btn-hint');
    dom.btnClear = document.getElementById('btn-clear');
    dom.btnPlay = document.getElementById('btn-play');
    dom.liveComboBadge = document.getElementById('live-combo-badge');

    dom.vfxOverlay = document.getElementById('vfx-overlay');
    dom.vfxBurst = document.getElementById('vfx-burst');
    dom.vfxTitle = document.getElementById('vfx-title');
    dom.vfxSubtitle = document.getElementById('vfx-subtitle');

    dom.welcomeOverlay = document.getElementById('welcome-overlay');
    dom.welcomeBeans = document.getElementById('welcome-beans');
    dom.welcomeStats = document.getElementById('welcome-stats');
    dom.btnStartGame = document.getElementById('btn-start-game');
    dom.btnWelcomeRefill = document.getElementById('btn-welcome-refill');

    dom.roundEndModal = document.getElementById('round-end-modal');
    dom.endModalCard = document.getElementById('end-modal-card');
    dom.endRoleResult = document.getElementById('end-role-result');
    dom.endTitle = document.getElementById('end-title');
    dom.endSpringTag = document.getElementById('end-spring-tag');
    dom.endYourRole = document.getElementById('end-your-role');
    dom.endFormula = document.getElementById('end-formula');
    dom.endBonuses = document.getElementById('end-bonuses');
    dom.endDelta = document.getElementById('end-delta');
    dom.endTotalBeans = document.getElementById('end-total-beans');
    dom.btnEndRefill = document.getElementById('btn-end-refill');
    dom.btnPlayAgain = document.getElementById('btn-play-again');

    dom.rulesModal = document.getElementById('rules-modal');
    dom.btnCloseRules = document.getElementById('btn-close-rules');
    dom.btnRulesOk = document.getElementById('btn-rules-ok');

    dom.seats = {};
    for (var s = 0; s < 3; s++) {
      dom.seats[s] = {
        panel: document.getElementById('seat-panel-' + s),
        name: document.getElementById('seat-name-' + s),
        roleBadge: document.getElementById('role-badge-' + s),
        turnTag: document.getElementById('turn-tag-' + s),
        cardCount: document.getElementById('card-count-' + s),
        warningTag: document.getElementById('warning-tag-' + s),
        cardStack: document.getElementById('card-stack-' + s),
        playedZone: document.getElementById('played-zone-' + s)
      };
    }
  }

  function bindEvents() {
    // Global first-gesture audio unlock
    document.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
    document.addEventListener('keydown', unlockAudio, { once: true, passive: true });

    // Start & Restart
    dom.btnStartGame.addEventListener('click', handleStartOrRestart);
    dom.btnRestart.addEventListener('click', handleStartOrRestart);
    dom.btnPlayAgain.addEventListener('click', handleStartOrRestart);

    // Refill beans
    dom.btnWelcomeRefill.addEventListener('click', handleRefillBeans);
    dom.btnEndRefill.addEventListener('click', handleRefillBeans);

    // Rules modal
    dom.btnRules.addEventListener('click', function () {
      unlockAudio();
      dom.rulesModal.classList.remove('hidden');
    });
    dom.btnCloseRules.addEventListener('click', closeRulesModal);
    dom.btnRulesOk.addEventListener('click', closeRulesModal);
    dom.rulesModal.addEventListener('click', function (e) {
      if (e.target === dom.rulesModal) closeRulesModal();
    });

    // Mute toggle
    dom.btnMute.addEventListener('click', function () {
      unlockAudio();
      var muted = safeAudio('toggleMute');
      updateMuteButton(Boolean(muted));
    });

    // Bidding buttons
    dom.biddingControls.addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-bid]');
      if (!btn || btn.disabled) return;
      unlockAudio();
      var bidVal = Number(btn.getAttribute('data-bid'));
      handleHumanBid(bidVal);
    });

    // Playing action buttons
    dom.btnPass.addEventListener('click', function () {
      if (dom.btnPass.disabled) return;
      unlockAudio();
      handleHumanPass();
    });

    dom.btnHint.addEventListener('click', function () {
      if (dom.btnHint.disabled) return;
      unlockAudio();
      handleHumanHint();
    });

    dom.btnClear.addEventListener('click', function () {
      if (dom.btnClear.disabled) return;
      unlockAudio();
      clearSelection(true);
    });

    dom.btnPlay.addEventListener('click', function () {
      if (dom.btnPlay.disabled) return;
      unlockAudio();
      handleHumanPlay();
    });

    // Pointer-based click & drag-across card selection
    dom.humanHand.addEventListener('pointerdown', handleHandPointerDown);
    global.addEventListener('pointermove', handleWindowPointerMove);
    global.addEventListener('pointerup', handleWindowPointerEnd);
    global.addEventListener('pointercancel', handleWindowPointerEnd);

    // Keyboard shortcuts
    global.addEventListener('keydown', handleKeyDown);

    // Responsive hand overlap on resize
    var resizeTimer = null;
    global.addEventListener('resize', function () {
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        var game = getGame();
        if (!game) return;
        var st = game.getState();
        if (st && st.players && st.players[0]) {
          applyHandOverlap(st.players[0].hand.length);
        }
      }, 90);
    });
  }

  function closeRulesModal() {
    dom.rulesModal.classList.add('hidden');
  }

  // ---------------------------------------------------------------------------
  // Card Element Factory
  // ---------------------------------------------------------------------------
  function createCardElement(card, variant) {
    var el = document.createElement('div');
    var isJoker = card.suit === 'JOKER';
    var classes = ['playing-card', variant === 'table' ? 'table-card' : 'hand-card', card.color === 'red' ? 'red' : 'black'];

    if (isJoker) {
      classes.push('is-joker');
    } else if (card.rank >= 11 && card.rank <= 13) {
      classes.push('is-face-card');
    } else if (card.rank === 14 || card.rank === 15) {
      classes.push('is-ace-two');
    }

    el.className = classes.join(' ');
    el.dataset.cardId = card.id;

    // Top-left corner (unobstructed in overlapped fan!)
    var corner = document.createElement('div');
    corner.className = 'card-corner';

    if (isJoker) {
      var crown = document.createElement('span');
      crown.className = 'joker-crown';
      crown.textContent = card.rank === 17 ? '👑' : '☆';

      var vLabel = document.createElement('span');
      vLabel.className = 'joker-vertical-label';
      var chars = (card.label || (card.rank === 17 ? '大王' : '小王')).split('');
      for (var c = 0; c < chars.length; c++) {
        var chSpan = document.createElement('span');
        chSpan.textContent = chars[c];
        vLabel.appendChild(chSpan);
      }

      corner.appendChild(crown);
      corner.appendChild(vLabel);
    } else {
      var rankEl = document.createElement('span');
      rankEl.className = 'card-rank' + (card.label === '10' ? ' is-ten' : '');
      rankEl.textContent = card.label;

      var suitEl = document.createElement('span');
      suitEl.className = 'card-suit';
      suitEl.textContent = card.suit;

      corner.appendChild(rankEl);
      corner.appendChild(suitEl);
    }

    // Center ornament / big suit pip
    var center = document.createElement('div');
    center.className = 'card-center-art';
    if (isJoker) {
      center.textContent = card.rank === 17 ? '♛' : '♝';
    } else {
      center.textContent = card.suit;
    }

    el.appendChild(corner);
    el.appendChild(center);
    return el;
  }

  function createMiniCardElement(card, faceUp, animateFlip) {
    var el = document.createElement('div');
    if (!faceUp || !card) {
      el.className = 'mini-card face-down';
      var pattern = document.createElement('div');
      pattern.className = 'card-back-pattern';
      el.appendChild(pattern);
      return el;
    }

    var isJoker = card.suit === 'JOKER';
    el.className =
      'mini-card face-up ' +
      (card.color === 'red' ? 'red' : 'black') +
      (isJoker ? ' is-joker' : '') +
      (animateFlip ? ' flip-reveal' : '');

    var rankEl = document.createElement('span');
    rankEl.className = 'mini-rank';
    rankEl.textContent = card.label;
    el.appendChild(rankEl);

    if (!isJoker) {
      var suitEl = document.createElement('span');
      suitEl.className = 'mini-suit';
      suitEl.textContent = card.suit;
      el.appendChild(suitEl);
    }
    return el;
  }

  // ---------------------------------------------------------------------------
  // Drag-Across & Click Selection for Human Hand
  // ---------------------------------------------------------------------------
  function handleHandPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    var cardEl = e.target.closest('.hand-card');
    if (!cardEl) return;

    var game = getGame();
    if (!game) return;
    var state = game.getState();
    if (!state || (state.phase !== 'playing' && state.phase !== 'bidding')) return;

    unlockAudio();
    var idx = Number(cardEl.dataset.index);
    var cardId = cardEl.dataset.cardId;
    if (isNaN(idx) || !cardId) return;

    var hand = state.players[0].hand || [];
    var handIds = hand.map(function (c) { return c.id; });

    dragState.active = true;
    dragState.startIdx = idx;
    dragState.lastIdx = idx;
    dragState.mode = selectedIds.has(cardId) ? 'deselect' : 'select';
    dragState.snapshot = new Set(selectedIds);
    dragState.handIds = handIds;

    applyDragRange(idx);
    safeAudio('playSelect');
    e.preventDefault();
  }

  function handleWindowPointerMove(e) {
    if (!dragState.active) return;
    var target = document.elementFromPoint(e.clientX, e.clientY);
    if (!target) return;
    var cardEl = target.closest('.hand-card');
    if (!cardEl) return;

    var idx = Number(cardEl.dataset.index);
    if (isNaN(idx) || idx === dragState.lastIdx) return;

    dragState.lastIdx = idx;
    applyDragRange(idx);
    safeAudio('playSelect');
  }

  function handleWindowPointerEnd() {
    if (!dragState.active) return;
    dragState.active = false;
  }

  function applyDragRange(endIdx) {
    var lo = Math.min(dragState.startIdx, endIdx);
    var hi = Math.max(dragState.startIdx, endIdx);

    selectedIds = new Set(dragState.snapshot);
    for (var i = lo; i <= hi; i++) {
      var id = dragState.handIds[i];
      if (!id) continue;
      if (dragState.mode === 'select') {
        selectedIds.add(id);
      } else {
        selectedIds.delete(id);
      }
    }

    syncHandSelectionDOM();
    var game = getGame();
    if (game) {
      updatePlayingActionBar(game.getState());
    }
  }

  function syncHandSelectionDOM() {
    var cards = dom.humanHand.querySelectorAll('.hand-card');
    for (var i = 0; i < cards.length; i++) {
      var id = cards[i].dataset.cardId;
      if (selectedIds.has(id)) {
        cards[i].classList.add('selected');
      } else {
        cards[i].classList.remove('selected');
      }
    }
  }

  function clearSelection(playSound) {
    if (selectedIds.size === 0) return;
    selectedIds.clear();
    syncHandSelectionDOM();
    if (playSound) safeAudio('playSelect');
    var game = getGame();
    if (game) {
      updatePlayingActionBar(game.getState());
    }
  }

  // ---------------------------------------------------------------------------
  // Keyboard Shortcuts
  // ---------------------------------------------------------------------------
  function handleKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) {
      return;
    }

    // Escape closes Rules modal first if open
    if (e.key === 'Escape' && !dom.rulesModal.classList.contains('hidden')) {
      closeRulesModal();
      e.preventDefault();
      return;
    }

    if (!dom.rulesModal.classList.contains('hidden')) return;

    var game = getGame();
    if (!game) return;
    var state = game.getState();
    if (!state || state.phase !== 'playing' || state.currentTurn !== 0) return;

    var key = e.key;
    if (key === 'Enter') {
      if (!dom.btnPlay.disabled) {
        e.preventDefault();
        handleHumanPlay();
      }
    } else if (key === 'h' || key === 'H') {
      e.preventDefault();
      handleHumanHint();
    } else if (key === 'Escape') {
      e.preventDefault();
      clearSelection(true);
    } else if (key === 'p' || key === 'P') {
      if (!dom.btnPass.disabled) {
        e.preventDefault();
        handleHumanPass();
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Game Actions (Start, Bid, Play, Pass, Hint, Refill, AI Scheduling)
  // ---------------------------------------------------------------------------
  function handleStartOrRestart() {
    var game = getGame();
    if (!game) return;
    unlockAudio();

    sessionToken++;
    clearScheduledTimers();
    selectedIds.clear();
    cachedHints = [];
    cachedHintKey = '';
    hintIndex = 0;
    lastHandSignature = '';
    prevBottomRevealed = false;
    prevMultiplier = 1;
    highlightBottomIds.clear();
    roundEndHandled = false;

    dom.welcomeOverlay.classList.add('hidden');
    dom.roundEndModal.classList.add('hidden');
    dom.vfxOverlay.classList.add('hidden');

    safeAudio('playDeal');
    game.startNewRound();
    var state = game.getState();
    renderAll(state);
    scheduleAIIfNeeded(state, sessionToken);
  }

  function handleRefillBeans() {
    var game = getGame();
    if (!game || typeof game.refillBeans !== 'function') return;
    unlockAudio();
    game.refillBeans();
    safeAudio('playBid', 3);
    var state = game.getState();
    renderAll(state);
    if (state.phase === 'ended' && !dom.roundEndModal.classList.contains('hidden')) {
      populateRoundEndModal(state);
    }
  }

  function handleHumanBid(bid) {
    var game = getGame();
    if (!game) return;
    var before = game.getState();
    if (!before || before.phase !== 'bidding' || before.currentTurn !== 0) return;

    var prevBidCount = before.bidHistory ? before.bidHistory.length : 0;
    game.submitBid(0, bid);
    var after = game.getState();

    // Detect automatic redeal when all 3 passed
    var redealt =
      after.phase === 'bidding' &&
      after.bidHistory &&
      after.bidHistory.length === 0 &&
      prevBidCount > 0;

    if (redealt) {
      selectedIds.clear();
      lastHandSignature = '';
      safeAudio('playDeal');
    } else {
      safeAudio('playBid', bid);
    }

    checkLandlordTransition(before, after);
    renderAll(after);
    scheduleAIIfNeeded(after, sessionToken);
  }

  function handleHumanPlay() {
    var game = getGame();
    var rules = getRules();
    if (!game || !rules) return;

    var before = game.getState();
    if (!before || before.phase !== 'playing' || before.currentTurn !== 0) return;

    var hand = before.players[0].hand || [];
    var chosenCards = hand.filter(function (c) { return selectedIds.has(c.id); });
    if (!chosenCards.length) return;

    var targetCombo = getActiveTargetCombo(before, 0);
    var analyzed = rules.analyzeHand(chosenCards);
    if (!analyzed || !rules.canBeat(chosenCards, targetCombo)) {
      return;
    }

    var cardIds = chosenCards.map(function (c) { return c.id; });
    game.playCards(0, cardIds);
    var after = game.getState();

    // Verify play actually succeeded (hand shrank or round ended)
    var playedOk =
      after.players[0].hand.length < before.players[0].hand.length ||
      after.phase === 'ended';

    if (playedOk) {
      selectedIds.clear();
      cachedHints = [];
      cachedHintKey = '';
      hintIndex = 0;

      var playedCombo =
        (after.players[0].lastAction && after.players[0].lastAction.combo) || analyzed;
      triggerPlayFeedback(playedCombo);
      renderAll(after);

      if (after.phase === 'ended') {
        handleRoundEnded(after, sessionToken);
      } else {
        scheduleAIIfNeeded(after, sessionToken);
      }
    }
  }

  function handleHumanPass() {
    var game = getGame();
    if (!game) return;
    var before = game.getState();
    if (!before || before.phase !== 'playing' || before.currentTurn !== 0) return;
    if (!getActiveTargetCombo(before, 0)) return; // cannot pass on free lead

    selectedIds.clear();
    cachedHints = [];
    cachedHintKey = '';
    hintIndex = 0;

    game.passTurn(0);
    safeAudio('playPass');

    var after = game.getState();
    renderAll(after);
    scheduleAIIfNeeded(after, sessionToken);
  }

  function handleHumanHint() {
    var game = getGame();
    if (!game) return;
    var state = game.getState();
    if (!state || state.phase !== 'playing' || state.currentTurn !== 0) return;

    var hand = state.players[0].hand || [];
    var target = getActiveTargetCombo(state, 0);
    var key =
      state.phase +
      '|' +
      state.currentTurn +
      '|' +
      (target ? target.type + ':' + target.rank + ':' + target.length : 'free') +
      '|' +
      buildHandSignature(hand);

    if (key !== cachedHintKey) {
      var rawHints = game.getHints(0) || [];
      cachedHints = rawHints
        .map(function (group) {
          if (!Array.isArray(group)) return [];
          return group.map(function (item) {
            return typeof item === 'string' ? item : item && item.id;
          }).filter(Boolean);
        })
        .filter(function (ids) { return ids.length > 0; });
      cachedHintKey = key;
      hintIndex = 0;
    }

    if (!cachedHints.length) {
      selectedIds.clear();
      syncHandSelectionDOM();
      updatePlayingActionBar(state);
      dom.tableMessage.textContent = '没有大过上家的牌，请点击「不出」';
      safeAudio('playPass');
      return;
    }

    var pick = cachedHints[hintIndex % cachedHints.length];
    hintIndex = (hintIndex + 1) % cachedHints.length;

    selectedIds = new Set(pick);
    syncHandSelectionDOM();
    updatePlayingActionBar(state);
    safeAudio('playSelect');
  }

  // ---------------------------------------------------------------------------
  // AI Turn Pacing & Feedback
  // ---------------------------------------------------------------------------
  function scheduleAIIfNeeded(state, token) {
    if (aiTimerId !== null) {
      clearTimeout(aiTimerId);
      aiTimerId = null;
    }
    if (!state) return;
    if (state.phase !== 'bidding' && state.phase !== 'playing') return;

    var activePlayer = state.players && state.players[state.currentTurn];
    if (!activePlayer || !activePlayer.isAI) return;

    var delay = 650 + Math.floor(Math.random() * 250);
    aiTimerId = setTimeout(function () {
      aiTimerId = null;
      if (token !== sessionToken) return;
      executeAITurn(token);
    }, delay);
  }

  function executeAITurn(token) {
    var game = getGame();
    if (!game) return;
    var before = game.getState();
    if (!before || (before.phase !== 'bidding' && before.phase !== 'playing')) return;

    var actingSeat = before.currentTurn;
    if (!before.players[actingSeat] || !before.players[actingSeat].isAI) return;

    var prevPhase = before.phase;
    var prevBidLen = before.bidHistory ? before.bidHistory.length : 0;

    var res = game.stepAI();
    var after = game.getState();

    // Audio & VFX based on what AI just did
    if (prevPhase === 'bidding') {
      var redealt =
        (res && res.redealt) ||
        (after.phase === 'bidding' &&
          after.bidHistory &&
          after.bidHistory.length === 0 &&
          prevBidLen > 0);

      if (redealt) {
        selectedIds.clear();
        lastHandSignature = '';
        safeAudio('playDeal');
      } else {
        var bidVal = 0;
        if (res && typeof res.bid === 'number') {
          bidVal = res.bid;
        } else {
          var act = after.players[actingSeat] && after.players[actingSeat].lastAction;
          if (act && act.type === 'bid' && typeof act.bid === 'number') {
            bidVal = act.bid;
          } else if (after.bidHistory && after.bidHistory.length > 0) {
            var lastEntry = after.bidHistory[after.bidHistory.length - 1];
            if (lastEntry && typeof lastEntry.bid === 'number') {
              bidVal = lastEntry.bid;
            }
          }
        }
        safeAudio('playBid', bidVal);
      }
      checkLandlordTransition(before, after);
    } else if (prevPhase === 'playing') {
      var playCombo =
        (res && res.action === 'play' && res.combo) ||
        (after.players[actingSeat] &&
          after.players[actingSeat].lastAction &&
          after.players[actingSeat].lastAction.type === 'play' &&
          after.players[actingSeat].lastAction.combo);
      var passed =
        (res && res.action === 'pass') ||
        (after.players[actingSeat] &&
          after.players[actingSeat].lastAction &&
          after.players[actingSeat].lastAction.type === 'pass');

      if (playCombo) {
        triggerPlayFeedback(playCombo);
      } else if (passed) {
        safeAudio('playPass');
      }
    }

    renderAll(after);

    if (after.phase === 'ended') {
      handleRoundEnded(after, token);
    } else {
      scheduleAIIfNeeded(after, token);
    }
  }

  function checkLandlordTransition(before, after) {
    if (before.landlordSeat === null && after.landlordSeat !== null) {
      if (after.landlordSeat === 0 && after.bottomCards && after.bottomCards.length) {
        highlightBottomIds = new Set(after.bottomCards.map(function (c) { return c.id; }));
        lastHandSignature = ''; // force re-render to show highlight shimmer
      }
    }
  }

  function triggerPlayFeedback(combo) {
    if (!combo) return;
    safeAudio('playCard', combo.type);

    switch (combo.type) {
      case 'rocket':
        showVfx('王炸!', '天下无双 · 倍数 ×2', 'vfx-rocket', true);
        break;
      case 'bomb':
        showVfx('炸弹!', '势不可挡 · 倍数 ×2', 'vfx-bomb', true);
        break;
      case 'straight':
        showVfx('顺子!', '行云流水', 'vfx-straight', false);
        break;
      case 'double_straight':
        showVfx('连对!', '珠联璧合', 'vfx-straight', false);
        break;
      case 'airplane':
      case 'airplane_wings_single':
      case 'airplane_wings_pair':
        showVfx('飞机!', '扶摇直上', 'vfx-straight', false);
        break;
      default:
        break;
    }
  }

  function showVfx(title, subtitle, themeClass, shakeTable) {
    if (vfxTimerId !== null) {
      clearTimeout(vfxTimerId);
      vfxTimerId = null;
    }

    dom.vfxTitle.textContent = title;
    dom.vfxSubtitle.textContent = subtitle || '';
    dom.vfxBurst.className = 'vfx-burst ' + (themeClass || 'vfx-straight');

    // Restart CSS animation cleanly
    dom.vfxOverlay.classList.remove('hidden');
    void dom.vfxBurst.offsetWidth;

    if (shakeTable && dom.tableFelt) {
      dom.tableFelt.classList.remove('table-shake');
      void dom.tableFelt.offsetWidth;
      dom.tableFelt.classList.add('table-shake');
      if (shakeTimerId !== null) clearTimeout(shakeTimerId);
      shakeTimerId = setTimeout(function () {
        dom.tableFelt.classList.remove('table-shake');
        shakeTimerId = null;
      }, 520);
    }

    vfxTimerId = setTimeout(function () {
      dom.vfxOverlay.classList.add('hidden');
      vfxTimerId = null;
    }, 1350);
  }

  function handleRoundEnded(state, token) {
    if (roundEndHandled) return;
    roundEndHandled = true;

    var humanRole = state.players[0] && state.players[0].role;
    var humanWon = Boolean(humanRole && state.winnerRole && humanRole === state.winnerRole);

    if (state.isSpring) {
      var springName = state.winnerRole === 'landlord' ? '春天!' : '反春天!';
      showVfx(springName, '一骑绝尘 · 倍数 ×2', 'vfx-spring', false);
    }

    var modalDelay = state.isSpring ? 1150 : 680;
    endModalTimerId = setTimeout(function () {
      endModalTimerId = null;
      if (token !== sessionToken) return;
      safeAudio(humanWon ? 'playWin' : 'playLose');
      populateRoundEndModal(state);
      dom.roundEndModal.classList.remove('hidden');
    }, modalDelay);
  }

  // ---------------------------------------------------------------------------
  // Rendering Pipeline
  // ---------------------------------------------------------------------------
  function renderAll(state) {
    if (!state) return;

    renderHud(state);
    renderBottomCards(state);
    renderOpponents(state);
    renderHumanSeatInfo(state);
    renderPlayedZones(state);
    renderHumanHand(state);
    renderControls(state);
    renderStatusMessage(state);
    renderWelcomeOverlay(state);
  }

  function updateMuteButton(isMuted) {
    dom.btnMute.setAttribute('aria-pressed', isMuted ? 'true' : 'false');
    dom.btnMute.classList.toggle('is-muted', isMuted);
    dom.muteIcon.textContent = isMuted ? '🔇' : '🔊';
    dom.muteLabel.textContent = isMuted ? '已静音' : '音效';
  }

  function renderHud(state) {
    dom.hudBaseScore.textContent = String(state.baseScore || 0);
    var mult = state.multiplier || 1;
    dom.hudMultiplier.textContent = '×' + mult;

    if (mult > prevMultiplier) {
      dom.hudMultiplierPill.classList.remove('pulse-boost');
      void dom.hudMultiplierPill.offsetWidth;
      dom.hudMultiplierPill.classList.add('pulse-boost');
    }
    prevMultiplier = mult;

    dom.hudBeans.textContent = formatNumber(state.beans);

    var stats = state.stats || { wins: 0, losses: 0, streak: 0 };
    var recordEl = dom.hudStats.querySelector('.stats-record');
    if (recordEl) {
      recordEl.textContent = (stats.wins || 0) + '胜 ' + (stats.losses || 0) + '负';
    }
    if (stats.streak && stats.streak >= 2) {
      dom.hudStreak.textContent = '连胜 ' + stats.streak;
      dom.hudStreak.classList.remove('hidden');
    } else {
      dom.hudStreak.classList.add('hidden');
    }
  }

  function renderBottomCards(state) {
    var justRevealed = !prevBottomRevealed && Boolean(state.bottomRevealed);
    prevBottomRevealed = Boolean(state.bottomRevealed);

    dom.bottomSlots.innerHTML = '';
    var cards = state.bottomCards || [];
    for (var i = 0; i < 3; i++) {
      var card = cards[i] || null;
      var el = createMiniCardElement(card, Boolean(state.bottomRevealed && card), justRevealed);
      dom.bottomSlots.appendChild(el);
    }
  }

  function renderRoleBadge(badgeEl, role) {
    if (!badgeEl) return;
    if (role === 'landlord') {
      badgeEl.textContent = '👑 地主';
      badgeEl.className = 'role-badge role-landlord';
    } else if (role === 'peasant') {
      badgeEl.textContent = '👒 农民';
      badgeEl.className = 'role-badge role-peasant';
    } else {
      badgeEl.textContent = '';
      badgeEl.className = 'role-badge hidden';
    }
  }

  function renderOpponents(state) {
    var oppSeats = [1, 2];
    for (var i = 0; i < oppSeats.length; i++) {
      var s = oppSeats[i];
      var player = state.players && state.players[s];
      var refs = dom.seats[s];
      if (!player || !refs) continue;

      refs.name.textContent = player.name || (s === 1 ? '青云居士' : '玉面书生');
      renderRoleBadge(refs.roleBadge, player.role);

      var isActive =
        (state.phase === 'bidding' || state.phase === 'playing') &&
        state.currentTurn === s;
      refs.panel.classList.toggle('is-active', isActive);

      if (isActive) {
        refs.turnTag.textContent = state.phase === 'bidding' ? '叫分中…' : '思考中…';
        refs.turnTag.classList.remove('hidden');
      } else {
        refs.turnTag.classList.add('hidden');
      }

      var count = player.hand ? player.hand.length : 0;
      var numEl = refs.cardCount.querySelector('.count-num');
      if (numEl) numEl.textContent = String(count);

      var lowWarning = state.phase === 'playing' && count > 0 && count <= 2;
      refs.cardCount.classList.toggle('warning-pulse', lowWarning);

      if (lowWarning) {
        refs.warningTag.textContent = count === 1 ? '报单!' : '报双!';
        refs.warningTag.classList.remove('hidden');
      } else {
        refs.warningTag.classList.add('hidden');
      }

      // Visual mini card-back stack proportional to remaining cards
      renderOpponentCardStack(refs.cardStack, count);
    }
  }

  function renderOpponentCardStack(container, count) {
    if (!container) return;
    var layers = count === 0 ? 0 : Math.min(5, Math.max(1, Math.ceil(count / 4)));
    if (Number(container.dataset.layers) === layers) return;
    container.dataset.layers = String(layers);
    container.innerHTML = '';

    for (var i = 0; i < layers; i++) {
      var back = document.createElement('div');
      back.className = 'stack-card-back';
      var offset = (i - (layers - 1) / 2) * 5;
      var rot = (i - (layers - 1) / 2) * 3;
      back.style.transform = 'translateX(' + offset + 'px) rotate(' + rot + 'deg)';
      container.appendChild(back);
    }
  }

  function renderHumanSeatInfo(state) {
    var player = state.players && state.players[0];
    var refs = dom.seats[0];
    if (!player || !refs) return;

    refs.name.textContent = player.name || '你';
    renderRoleBadge(refs.roleBadge, player.role);

    var isActive =
      (state.phase === 'bidding' || state.phase === 'playing') &&
      state.currentTurn === 0;
    refs.panel.classList.toggle('is-active', isActive);

    if (isActive) {
      refs.turnTag.textContent = state.phase === 'bidding' ? '请你叫分' : '你的回合';
      refs.turnTag.classList.remove('hidden');
    } else {
      refs.turnTag.classList.add('hidden');
    }

    var count = player.hand ? player.hand.length : 0;
    var numEl = refs.cardCount.querySelector('.count-num');
    if (numEl) numEl.textContent = String(count);

    var lowWarning = state.phase === 'playing' && count > 0 && count <= 2;
    refs.cardCount.classList.toggle('warning-pulse', lowWarning);

    if (lowWarning) {
      refs.warningTag.textContent = count === 1 ? '报单!' : '报双!';
      refs.warningTag.classList.remove('hidden');
    } else {
      refs.warningTag.classList.add('hidden');
    }
  }

  function renderPlayedZones(state) {
    for (var s = 0; s < 3; s++) {
      var zone = dom.seats[s].playedZone;
      var player = state.players && state.players[s];
      if (!zone) continue;

      zone.innerHTML = '';
      if (!player || !player.lastAction || state.phase === 'idle') continue;

      var act = player.lastAction;

      if (state.phase === 'bidding') {
        if (act.type === 'bid') {
          var bubble = document.createElement('div');
          var isPassBid = !act.bid || act.bid === 0;
          bubble.className =
            'speech-bubble' +
            (isPassBid ? ' is-pass' : act.bid === 3 ? ' is-bid-high' : '');
          bubble.textContent = isPassBid ? '不叫' : '叫 ' + act.bid + ' 分';
          zone.appendChild(bubble);
        }
        continue;
      }

      // Playing / Ended phase: ignore stale bid actions
      if (act.type === 'pass') {
        var passBubble = document.createElement('div');
        passBubble.className = 'speech-bubble is-pass';
        passBubble.textContent = '不出';
        zone.appendChild(passBubble);
      } else if (act.type === 'play' && act.cards && act.cards.length > 0) {
        var wrap = document.createElement('div');
        var isCurrentTop = Boolean(state.lastPlay && state.lastPlay.seat === s);
        wrap.className = 'played-cards-wrap' + (isCurrentTop ? ' is-winning-play' : '');

        var row = document.createElement('div');
        row.className = 'played-cards-row';

        // Dynamically tighten overlap for long straights / airplanes
        var n = act.cards.length;
        var tableOverlap = n <= 5 ? -30 : n <= 8 ? -36 : n <= 12 ? -41 : -45;
        row.style.setProperty('--table-overlap', tableOverlap + 'px');

        for (var i = 0; i < n; i++) {
          row.appendChild(createCardElement(act.cards[i], 'table'));
        }

        wrap.appendChild(row);

        if (act.combo && act.combo.label) {
          var tag = document.createElement('div');
          tag.className = 'played-combo-tag';
          tag.textContent = act.combo.label;
          wrap.appendChild(tag);
        }

        zone.appendChild(wrap);
      }
    }
  }

  function renderHumanHand(state) {
    var hand = (state.players && state.players[0] && state.players[0].hand) || [];
    var sig = buildHandSignature(hand);

    // Prune any selected IDs that are no longer in hand
    var validIdSet = new Set(hand.map(function (c) { return c.id; }));
    selectedIds.forEach(function (id) {
      if (!validIdSet.has(id)) selectedIds.delete(id);
    });

    if (sig === lastHandSignature) {
      syncHandSelectionDOM();
      return;
    }

    lastHandSignature = sig;
    dom.humanHand.innerHTML = '';

    var n = hand.length;
    for (var i = 0; i < n; i++) {
      var card = hand[i];
      var el = createCardElement(card, 'hand');
      el.dataset.index = String(i);

      // Gentle fan curve keeping top-left corners razor-sharp readable
      var norm = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
      el.style.setProperty('--card-rot', (norm * 2.2).toFixed(2) + 'deg');
      el.style.setProperty('--arc-y', (norm * norm * 5.5).toFixed(1) + 'px');
      el.style.zIndex = String(i + 1);

      if (selectedIds.has(card.id)) {
        el.classList.add('selected');
      }
      if (highlightBottomIds.has(card.id)) {
        el.classList.add('is-new-bottom');
      }

      dom.humanHand.appendChild(el);
    }

    if (highlightBottomIds.size > 0) {
      setTimeout(function () {
        highlightBottomIds.clear();
      }, 1900);
    }

    applyHandOverlap(n);
  }

  function applyHandOverlap(count) {
    if (!dom.humanHand || !dom.handStage) return;
    if (count <= 1) {
      dom.humanHand.style.setProperty('--hand-overlap', '0px');
      return;
    }

    var stageWidth = dom.handStage.clientWidth || 960;
    var cardWidth = global.innerHeight <= 750 ? 82 : 90;
    var usableWidth = Math.max(360, stageWidth - 36);

    var idealStep = count <= 10 ? 54 : count <= 15 ? 48 : 44;
    var maxStep = Math.floor((usableWidth - cardWidth) / (count - 1));
    var step = Math.max(28, Math.min(idealStep, maxStep));
    var overlap = -(cardWidth - step);

    dom.humanHand.style.setProperty('--hand-overlap', overlap + 'px');
  }

  function renderControls(state) {
    dom.biddingControls.classList.add('hidden');
    dom.playingControls.classList.add('hidden');
    dom.waitIndicator.classList.add('hidden');

    if (state.phase === 'idle' || state.phase === 'ended') {
      return;
    }

    if (state.phase === 'bidding') {
      if (state.currentTurn === 0) {
        dom.biddingControls.classList.remove('hidden');
        var highest = state.highestBid || 0;
        var bidBtns = dom.biddingControls.querySelectorAll('button[data-bid]');
        for (var i = 0; i < bidBtns.length; i++) {
          var val = Number(bidBtns[i].getAttribute('data-bid'));
          bidBtns[i].disabled = val > 0 && val <= highest;
        }
      } else {
        var bidderName =
          (state.players[state.currentTurn] && state.players[state.currentTurn].name) || '对手';
        dom.waitText.textContent = '等待 ' + bidderName + ' 叫分…';
        dom.waitIndicator.classList.remove('hidden');
      }
      return;
    }

    if (state.phase === 'playing') {
      if (state.currentTurn === 0) {
        dom.playingControls.classList.remove('hidden');
        updatePlayingActionBar(state);
      } else {
        var oppName =
          (state.players[state.currentTurn] && state.players[state.currentTurn].name) || '对手';
        dom.waitText.textContent = '等待 ' + oppName + ' 出牌…';
        dom.waitIndicator.classList.remove('hidden');
      }
    }
  }

  function updatePlayingActionBar(state) {
    if (!state || state.phase !== 'playing' || state.currentTurn !== 0) return;

    var targetCombo = getActiveTargetCombo(state, 0);
    var isFreeLead = !targetCombo;

    // Disable 不出 on free lead
    dom.btnPass.disabled = isFreeLead;

    // Disable 重选 when nothing selected
    dom.btnClear.disabled = selectedIds.size === 0;

    // Evaluate live combo & legality for 出牌
    var rules = getRules();
    var hand = (state.players[0] && state.players[0].hand) || [];
    var chosen = hand.filter(function (c) { return selectedIds.has(c.id); });

    var analyzed = rules && chosen.length > 0 ? rules.analyzeHand(chosen) : null;
    var canPlay = Boolean(analyzed && rules.canBeat(chosen, targetCombo));

    dom.btnPlay.disabled = !canPlay;

    if (canPlay && analyzed && analyzed.label) {
      dom.liveComboBadge.textContent = analyzed.label;
      dom.liveComboBadge.classList.remove('hidden');
    } else {
      dom.liveComboBadge.textContent = '';
      dom.liveComboBadge.classList.add('hidden');
    }
  }

  function renderStatusMessage(state) {
    if (state.message) {
      dom.tableMessage.textContent = state.message;
      return;
    }

    if (state.phase === 'idle') {
      dom.tableMessage.textContent = '点击「开始游戏」入座开局';
    } else if (state.phase === 'bidding') {
      var bidder = state.players[state.currentTurn];
      dom.tableMessage.textContent =
        state.currentTurn === 0 ? '轮到你叫分，请选择叫分或「不叫」' : (bidder ? bidder.name : '对手') + ' 叫分中…';
    } else if (state.phase === 'playing') {
      if (state.currentTurn === 0) {
        var freeLead = !getActiveTargetCombo(state, 0);
        dom.tableMessage.textContent = freeLead ? '轮到你自由出牌' : '轮到你出牌（或点击「提示」/「不出」）';
      } else {
        var cur = state.players[state.currentTurn];
        dom.tableMessage.textContent = (cur ? cur.name : '对手') + ' 思考出牌中…';
      }
    } else if (state.phase === 'ended') {
      dom.tableMessage.textContent = state.winnerRole === 'landlord' ? '本局结束 · 地主获胜！' : '本局结束 · 农民获胜！';
    }
  }

  function renderWelcomeOverlay(state) {
    var stats = state.stats || { wins: 0, losses: 0 };
    dom.welcomeBeans.textContent = formatNumber(state.beans);
    dom.welcomeStats.textContent = (stats.wins || 0) + '胜 ' + (stats.losses || 0) + '负';
    dom.btnWelcomeRefill.classList.toggle('hidden', (state.beans || 0) > 0);

    if (state.phase === 'idle') {
      dom.welcomeOverlay.classList.remove('hidden');
    } else {
      dom.welcomeOverlay.classList.add('hidden');
    }
  }

  function populateRoundEndModal(state) {
    var humanRole = state.players[0] && state.players[0].role;
    var humanWon = Boolean(humanRole && state.winnerRole && humanRole === state.winnerRole);

    dom.endModalCard.classList.toggle('is-win', humanWon);
    dom.endModalCard.classList.toggle('is-lose', !humanWon);

    dom.endRoleResult.textContent = state.winnerRole === 'landlord' ? '👑 地主获胜' : '👒 农民获胜';
    dom.endTitle.textContent = humanWon ? '大获全胜' : '惜败一局';

    if (state.isSpring) {
      dom.endSpringTag.textContent =
        state.winnerRole === 'landlord' ? '🌸 达成「春天」！总倍数 ×2' : '🌸 达成「反春天」！总倍数 ×2';
      dom.endSpringTag.classList.remove('hidden');
    } else {
      dom.endSpringTag.classList.add('hidden');
    }

    dom.endYourRole.textContent = humanRole === 'landlord' ? '👑 地主（双倍结算）' : '👒 农民（单倍结算）';

    var base = state.baseScore || 100;
    var mult = state.multiplier || 1;
    dom.endFormula.textContent =
      humanRole === 'landlord'
        ? '底分 ' + base + ' × 倍数 ' + mult + ' × 2（地主）'
        : '底分 ' + base + ' × 倍数 ' + mult;

    var bonusParts = [];
    if (state.bombCount && state.bombCount > 0) {
      bonusParts.push('炸弹/王炸 ×' + state.bombCount);
    }
    if (state.isSpring) {
      bonusParts.push(state.winnerRole === 'landlord' ? '春天 ×2' : '反春天 ×2');
    }
    dom.endBonuses.textContent = bonusParts.length ? bonusParts.join(' · ') : '无特殊加倍';

    var delta = Number(state.lastRoundDelta) || 0;
    dom.endDelta.textContent = (delta >= 0 ? '+' : '') + formatNumber(delta) + ' 豆';
    dom.endDelta.className = 'score-delta ' + (delta >= 0 ? 'positive' : 'negative');

    dom.endTotalBeans.textContent = formatNumber(state.beans) + ' 豆';
    dom.btnEndRefill.classList.toggle('hidden', (state.beans || 0) > 0);
  }

  // ---------------------------------------------------------------------------
  // Bootstrapping
  // ---------------------------------------------------------------------------
  function initUI() {
    cacheDom();
    bindEvents();

    // Sync initial mute state from Audio module if present
    var initialMuted = Boolean(safeAudio('isMuted'));
    updateMuteButton(initialMuted);

    var game = getGame();
    if (game && typeof game.getState === 'function') {
      var state = game.getState();
      prevBottomRevealed = Boolean(state.bottomRevealed);
      prevMultiplier = state.multiplier || 1;
      renderAll(state);
    }
  }

  DDZ.UI = {
    init: initUI,
    render: function () {
      var game = getGame();
      if (game) renderAll(game.getState());
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initUI);
  } else {
    initUI();
  }
})(window);

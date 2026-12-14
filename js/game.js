(function (root) {
  'use strict';

  var STORAGE_BEANS_KEY = 'ddz_beans_v1';
  var STORAGE_STATS_KEY = 'ddz_stats_v1';
  var DEFAULT_BEANS = 3000;
  var BASE_UNIT = 100;

  function getRules() {
    if (typeof window !== 'undefined' && window.DDZ && window.DDZ.Rules) {
      return window.DDZ.Rules;
    }
    if (typeof require === 'function') {
      return require('./rules.js');
    }
    throw new Error('DDZ.Rules must be loaded before DDZ.Game');
  }

  function getAI() {
    if (typeof window !== 'undefined' && window.DDZ && window.DDZ.AI) {
      return window.DDZ.AI;
    }
    if (typeof require === 'function') {
      return require('./ai.js');
    }
    throw new Error('DDZ.AI must be loaded before DDZ.Game');
  }

  function loadStorage(key, fallback) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        var raw = localStorage.getItem(key);
        if (raw !== null && raw !== undefined) {
          return JSON.parse(raw);
        }
      }
    } catch (e) {
      // Ignore storage access errors (Node.js or private browsing)
    }
    return fallback;
  }

  function saveStorage(key, value) {
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    } catch (e) {
      // Ignore storage access errors
    }
  }

  function shuffle(array) {
    var arr = array.slice();
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  function createGameEngine() {
    var savedBeans = loadStorage(STORAGE_BEANS_KEY, DEFAULT_BEANS);
    var savedStats = loadStorage(STORAGE_STATS_KEY, { wins: 0, losses: 0, streak: 0 });

    var state = {
      phase: 'idle',
      players: [
        { seat: 0, name: '你', isAI: false, role: null, hand: [], lastAction: null },
        { seat: 1, name: '青云居士', isAI: true, role: null, hand: [], lastAction: null },
        { seat: 2, name: '玉面书生', isAI: true, role: null, hand: [], lastAction: null }
      ],
      bottomCards: [],
      bottomRevealed: false,
      currentTurn: 0,
      highestBid: 0,
      highestBidder: null,
      bidHistory: [],
      landlordSeat: null,
      lastPlay: null,
      passCount: 0,
      baseScore: 0,
      multiplier: 1,
      bombCount: 0,
      winnerRole: null,
      isSpring: false,
      beans: (typeof savedBeans === 'number' && !isNaN(savedBeans) && savedBeans >= 0) ? savedBeans : DEFAULT_BEANS,
      stats: {
        wins: (savedStats && typeof savedStats.wins === 'number') ? savedStats.wins : 0,
        losses: (savedStats && typeof savedStats.losses === 'number') ? savedStats.losses : 0,
        streak: (savedStats && typeof savedStats.streak === 'number') ? savedStats.streak : 0
      },
      lastRoundDelta: 0,
      message: '欢迎来到锦绣斗地主，点击开始游戏'
    };

    var roundCounter = 0;
    var landlordPlayCount = 0;
    var peasantPlayCount = 0;

    function persistMeta() {
      saveStorage(STORAGE_BEANS_KEY, state.beans);
      saveStorage(STORAGE_STATS_KEY, state.stats);
    }

    function dealCards(startingBidder, customMessage) {
      var Rules = getRules();
      var deck = shuffle(Rules.createDeck());

      state.phase = 'bidding';
      state.bottomCards = Rules.sortCards(deck.slice(51, 54));
      state.bottomRevealed = false;
      state.currentTurn = startingBidder;
      state.highestBid = 0;
      state.highestBidder = null;
      state.bidHistory = [];
      state.landlordSeat = null;
      state.lastPlay = null;
      state.passCount = 0;
      state.baseScore = 0;
      state.multiplier = 1;
      state.bombCount = 0;
      state.winnerRole = null;
      state.isSpring = false;
      state.lastRoundDelta = 0;

      landlordPlayCount = 0;
      peasantPlayCount = 0;

      for (var i = 0; i < 3; i++) {
        state.players[i].role = null;
        state.players[i].hand = Rules.sortCards(deck.slice(i * 17, (i + 1) * 17));
        state.players[i].lastAction = null;
      }

      state.message = customMessage || ('发牌完成，请 ' + state.players[startingBidder].name + ' 叫地主');
    }

    function startNewRound() {
      // Round 1 starts bidding with player 0 for crisp UX, then rotates each round
      var starter = roundCounter % 3;
      roundCounter++;
      dealCards(starter, null);
      return getState();
    }

    function finalizeLandlord(seat) {
      var Rules = getRules();
      state.landlordSeat = seat;
      state.bottomRevealed = true;
      state.baseScore = state.highestBid * BASE_UNIT;
      state.multiplier = 1;
      state.bombCount = 0;
      state.lastPlay = null;
      state.passCount = 0;

      for (var i = 0; i < 3; i++) {
        state.players[i].role = (i === seat) ? 'landlord' : 'peasant';
        state.players[i].lastAction = null;
      }

      state.players[seat].hand = Rules.sortCards(state.players[seat].hand.concat(state.bottomCards));
      state.phase = 'playing';
      state.currentTurn = seat;
      state.message = state.players[seat].name + ' 成为地主，请出牌';
    }

    function submitBid(seat, bid) {
      if (state.phase !== 'bidding') {
        return { ok: false, error: '当前不在叫地主阶段' };
      }
      if (seat !== state.currentTurn) {
        return { ok: false, error: '尚未轮到该玩家叫分' };
      }
      if (bid !== 0 && bid !== 1 && bid !== 2 && bid !== 3) {
        return { ok: false, error: '无效的叫分数值' };
      }
      if (bid > 0 && bid <= state.highestBid) {
        return { ok: false, error: '叫分必须高于当前最高分' };
      }

      state.bidHistory.push({ seat: seat, bid: bid });
      state.players[seat].lastAction = { type: 'bid', bid: bid };

      if (bid > state.highestBid) {
        state.highestBid = bid;
        state.highestBidder = seat;
      }

      // Bid 3 immediately wins landlord
      if (bid === 3) {
        finalizeLandlord(seat);
        return { ok: true, decided: true, landlordSeat: seat };
      }

      // All 3 players have bid
      if (state.bidHistory.length >= 3) {
        if (state.highestBidder !== null) {
          finalizeLandlord(state.highestBidder);
          return { ok: true, decided: true, landlordSeat: state.highestBidder };
        }
        // All 3 passed -> redeal cleanly
        var nextStarter = (seat + 1) % 3;
        dealCards(nextStarter, '无人叫地主，已重新发牌');
        return { ok: true, redealt: true };
      }

      state.currentTurn = (seat + 1) % 3;
      state.message = bid === 0
        ? (state.players[seat].name + ' 不叫，轮到 ' + state.players[state.currentTurn].name)
        : (state.players[seat].name + ' 叫 ' + bid + ' 分，轮到 ' + state.players[state.currentTurn].name);
      return { ok: true, decided: false };
    }

    function finishRound(winnerSeat) {
      state.phase = 'ended';
      state.winnerRole = state.players[winnerSeat].role;

      // Check 春天 / 反春天
      var isSpring = false;
      var springLabel = '';
      if (state.winnerRole === 'landlord' && peasantPlayCount === 0) {
        isSpring = true;
        springLabel = '春天！';
      } else if (state.winnerRole === 'peasant' && landlordPlayCount <= 1) {
        isSpring = true;
        springLabel = '反春天！';
      }

      state.isSpring = isSpring;
      if (isSpring) {
        state.multiplier *= 2;
      }

      var humanRole = state.players[0].role;
      var humanWon = (humanRole === state.winnerRole);
      var unit = state.baseScore * state.multiplier;
      var amount = (humanRole === 'landlord') ? unit * 2 : unit;

      state.lastRoundDelta = humanWon ? amount : -amount;
      state.beans = Math.max(0, state.beans + state.lastRoundDelta);

      if (humanWon) {
        state.stats.wins += 1;
        state.stats.streak += 1;
      } else {
        state.stats.losses += 1;
        state.stats.streak = 0;
      }

      persistMeta();

      var roleText = (state.winnerRole === 'landlord') ? '地主获胜' : '农民获胜';
      state.message = springLabel + state.players[winnerSeat].name + ' 出完手牌，' + roleText + '！';
    }

    function playCards(seat, cardIds) {
      var Rules = getRules();
      if (state.phase !== 'playing') {
        return { ok: false, error: '当前不在出牌阶段' };
      }
      if (seat !== state.currentTurn) {
        return { ok: false, error: '尚未轮到该玩家出牌' };
      }
      if (!Array.isArray(cardIds) || cardIds.length === 0) {
        return { ok: false, error: '请选择要打出的牌' };
      }

      // Normalize IDs (accept string[] or Card[])
      var ids = [];
      var seenId = Object.create(null);
      for (var i = 0; i < cardIds.length; i++) {
        var rawId = (typeof cardIds[i] === 'string') ? cardIds[i] : (cardIds[i] && cardIds[i].id);
        if (!rawId || seenId[rawId]) {
          return { ok: false, error: '无效或重复的牌' };
        }
        seenId[rawId] = true;
        ids.push(rawId);
      }

      var hand = state.players[seat].hand;
      var handMap = Object.create(null);
      for (var h = 0; h < hand.length; h++) {
        handMap[hand[h].id] = hand[h];
      }

      var selected = [];
      for (var k = 0; k < ids.length; k++) {
        if (!handMap[ids[k]]) {
          return { ok: false, error: '手牌中不包含所选牌张' };
        }
        selected.push(handMap[ids[k]]);
      }

      var lastCombo = (state.lastPlay && state.lastPlay.seat !== seat) ? state.lastPlay.combo : null;
      if (!Rules.canBeat(selected, lastCombo)) {
        return { ok: false, error: '出牌不符合规则或无法压过上家' };
      }

      var combo = Rules.analyzeHand(selected);
      if (lastCombo && lastCombo.type === 'airplane_wings_single' && combo.type === 'airplane' && combo.length === lastCombo.length) {
        combo = {
          type: 'airplane_wings_single',
          rank: combo.rank,
          length: combo.length,
          cards: combo.cards,
          label: Rules.TYPE_LABELS.airplane_wings_single
        };
      }

      // Remove played cards from player's hand
      state.players[seat].hand = hand.filter(function (c) { return !seenId[c.id]; });

      // Track play counts for Spring / Anti-Spring
      if (state.players[seat].role === 'landlord') {
        landlordPlayCount += 1;
      } else {
        peasantPlayCount += 1;
      }

      // Multiplier on bomb / rocket
      if (combo.type === 'bomb' || combo.type === 'rocket') {
        state.bombCount += 1;
        state.multiplier *= 2;
      }

      state.players[seat].lastAction = {
        type: 'play',
        cards: combo.cards.slice(),
        combo: combo
      };
      state.lastPlay = {
        seat: seat,
        combo: combo
      };
      state.passCount = 0;

      // Check victory
      if (state.players[seat].hand.length === 0) {
        finishRound(seat);
        return { ok: true, combo: combo, ended: true };
      }

      state.currentTurn = (seat + 1) % 3;
      state.players[state.currentTurn].lastAction = null;
      state.message = state.players[seat].name + ' 打出 ' + combo.label;
      return { ok: true, combo: combo, ended: false };
    }

    function passTurn(seat) {
      if (state.phase !== 'playing') {
        return { ok: false, error: '当前不在出牌阶段' };
      }
      if (seat !== state.currentTurn) {
        return { ok: false, error: '尚未轮到该玩家操作' };
      }
      if (!state.lastPlay || state.lastPlay.seat === seat) {
        return { ok: false, error: '当前为您先手出牌，不能不出' };
      }

      state.players[seat].lastAction = { type: 'pass' };
      state.passCount += 1;
      state.currentTurn = (seat + 1) % 3;

      if (state.passCount >= 2 || state.currentTurn === state.lastPlay.seat) {
        state.lastPlay = null;
        state.passCount = 0;
      }

      state.players[state.currentTurn].lastAction = null;
      state.message = state.players[seat].name + ' 不出，轮到 ' + state.players[state.currentTurn].name;
      return { ok: true };
    }

    function getHints(seat) {
      var Rules = getRules();
      var targetSeat = (typeof seat === 'number') ? seat : state.currentTurn;
      if (state.phase !== 'playing' || !state.players[targetSeat]) {
        return [];
      }
      var lastCombo = (state.lastPlay && state.lastPlay.seat !== targetSeat) ? state.lastPlay.combo : null;
      return Rules.findHints(state.players[targetSeat].hand, lastCombo);
    }

    function stepAI(forceAI) {
      var AI = getAI();
      var seat = state.currentTurn;
      var player = state.players[seat];
      if (!player || (!player.isAI && !forceAI)) {
        return { ok: false, skipped: true };
      }

      if (state.phase === 'bidding') {
        var bid = AI.decideBid(player.hand, state.highestBid);
        var bidRes = submitBid(seat, bid);
        return {
          ok: bidRes.ok,
          action: 'bid',
          seat: seat,
          bid: bid,
          redealt: !!bidRes.redealt,
          decided: !!bidRes.decided
        };
      }

      if (state.phase === 'playing') {
        var chosen = AI.choosePlay(getState(), seat);
        if (chosen && chosen.length > 0) {
          var ids = chosen.map(function (c) { return c.id; });
          var playRes = playCards(seat, ids);
          if (playRes.ok) {
            return {
              ok: true,
              action: 'play',
              seat: seat,
              cards: chosen,
              combo: playRes.combo,
              ended: !!playRes.ended
            };
          }
        }
        // Fallback safety: if free lead and AI somehow failed, force first hint
        if (!state.lastPlay || state.lastPlay.seat === seat) {
          var hints = getHints(seat);
          if (hints.length > 0) {
            var fbIds = hints[0].map(function (c) { return c.id; });
            var fbRes = playCards(seat, fbIds);
            return {
              ok: fbRes.ok,
              action: 'play',
              seat: seat,
              cards: hints[0],
              combo: fbRes.combo,
              ended: !!fbRes.ended
            };
          }
        }
        var passRes = passTurn(seat);
        return {
          ok: passRes.ok,
          action: 'pass',
          seat: seat
        };
      }

      return { ok: false, skipped: true };
    }

    function refillBeans() {
      if (state.beans < DEFAULT_BEANS) {
        state.beans = DEFAULT_BEANS;
        persistMeta();
        state.message = '已领取救济豆，当前欢乐豆 ' + state.beans;
      }
      return state.beans;
    }

    function getState() {
      return {
        phase: state.phase,
        players: state.players.map(function (p) {
          return {
            seat: p.seat,
            name: p.name,
            isAI: p.isAI,
            role: p.role,
            hand: p.hand.slice(),
            lastAction: p.lastAction ? {
              type: p.lastAction.type,
              bid: p.lastAction.bid,
              cards: p.lastAction.cards ? p.lastAction.cards.slice() : undefined,
              combo: p.lastAction.combo ? {
                type: p.lastAction.combo.type,
                rank: p.lastAction.combo.rank,
                length: p.lastAction.combo.length,
                cards: p.lastAction.combo.cards.slice(),
                label: p.lastAction.combo.label
              } : undefined
            } : null
          };
        }),
        bottomCards: state.bottomCards.slice(),
        bottomRevealed: state.bottomRevealed,
        currentTurn: state.currentTurn,
        highestBid: state.highestBid,
        highestBidder: state.highestBidder,
        bidHistory: state.bidHistory.slice(),
        landlordSeat: state.landlordSeat,
        lastPlay: state.lastPlay ? {
          seat: state.lastPlay.seat,
          combo: {
            type: state.lastPlay.combo.type,
            rank: state.lastPlay.combo.rank,
            length: state.lastPlay.combo.length,
            cards: state.lastPlay.combo.cards.slice(),
            label: state.lastPlay.combo.label
          }
        } : null,
        passCount: state.passCount,
        baseScore: state.baseScore,
        multiplier: state.multiplier,
        bombCount: state.bombCount,
        winnerRole: state.winnerRole,
        isSpring: state.isSpring,
        beans: state.beans,
        stats: {
          wins: state.stats.wins,
          losses: state.stats.losses,
          streak: state.stats.streak
        },
        lastRoundDelta: state.lastRoundDelta,
        message: state.message
      };
    }

    return {
      getState: getState,
      startNewRound: startNewRound,
      submitBid: submitBid,
      playCards: playCards,
      passTurn: passTurn,
      getHints: getHints,
      stepAI: stepAI,
      refillBeans: refillBeans
    };
  }

  var defaultGame = createGameEngine();
  defaultGame.createInstance = createGameEngine;

  if (typeof window !== 'undefined') {
    window.DDZ = window.DDZ || {};
    window.DDZ.Game = defaultGame;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = defaultGame;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

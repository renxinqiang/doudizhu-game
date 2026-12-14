(function (root) {
  'use strict';

  function getRules() {
    if (typeof window !== 'undefined' && window.DDZ && window.DDZ.Rules) {
      return window.DDZ.Rules;
    }
    if (typeof require === 'function') {
      return require('./rules.js');
    }
    throw new Error('DDZ.Rules must be loaded before DDZ.AI');
  }

  function groupByRank(cards) {
    var groups = Object.create(null);
    for (var i = 0; i < cards.length; i++) {
      var c = cards[i];
      if (!groups[c.rank]) groups[c.rank] = [];
      groups[c.rank].push(c);
    }
    return groups;
  }

  function subtractCards(hand, toRemove) {
    var removeIds = Object.create(null);
    for (var i = 0; i < toRemove.length; i++) {
      removeIds[toRemove[i].id] = true;
    }
    var rem = [];
    for (var j = 0; j < hand.length; j++) {
      if (!removeIds[hand[j].id]) rem.push(hand[j]);
    }
    return rem;
  }

  function cloneGroups(groups) {
    var copy = Object.create(null);
    var keys = Object.keys(groups);
    for (var i = 0; i < keys.length; i++) {
      copy[keys[i]] = groups[keys[i]].slice();
    }
    return copy;
  }

  function getSortedRanksAsc(groups) {
    return Object.keys(groups)
      .filter(function (k) { return groups[k] && groups[k].length > 0; })
      .map(function (k) { return Number(k); })
      .sort(function (a, b) { return a - b; });
  }

  /**
   * Greedy structural decomposition of a hand into natural Dou Dizhu plays.
   * Returns array of { combo, cards, isPower }.
   */
  function decomposeHand(handCards, Rules) {
    var sorted = Rules.sortCards(handCards);
    var groups = groupByRank(sorted);
    var plays = [];

    function take(rank, count) {
      var out = groups[rank].splice(0, count);
      if (groups[rank].length === 0) delete groups[rank];
      return out;
    }

    // 1. Rocket
    if (groups[16] && groups[17]) {
      var rocketCards = take(17, 1).concat(take(16, 1));
      plays.push({ combo: Rules.analyzeHand(rocketCards), cards: rocketCards, isPower: true });
    }

    // 2. Bombs
    var ranks = getSortedRanksAsc(groups);
    for (var b = 0; b < ranks.length; b++) {
      var rb = ranks[b];
      if (groups[rb] && groups[rb].length === 4) {
        var bombCards = take(rb, 4);
        plays.push({ combo: Rules.analyzeHand(bombCards), cards: bombCards, isPower: true });
      }
    }

    // 3. Airplanes (>= 2 consecutive triples, max A=14)
    var airBases = [];
    while (true) {
      var tRanks = getSortedRanksAsc(groups).filter(function (r) {
        return r <= 14 && groups[r].length === 3;
      });
      var bestAir = null;
      for (var ai = 0; ai < tRanks.length; ai++) {
        var seq = [tRanks[ai]];
        for (var aj = ai + 1; aj < tRanks.length; aj++) {
          if (tRanks[aj] === seq[seq.length - 1] + 1) {
            seq.push(tRanks[aj]);
          } else {
            break;
          }
        }
        if (seq.length >= 2 && (!bestAir || seq.length > bestAir.length)) {
          bestAir = seq;
        }
      }
      if (!bestAir) break;
      var aCards = [];
      for (var ak = 0; ak < bestAir.length; ak++) {
        aCards = aCards.concat(take(bestAir[ak], 3));
      }
      airBases.push({ cards: aCards, count: bestAir.length });
    }

    // 4. Double straights (>= 3 consecutive pairs, max A=14)
    while (true) {
      var pRanks = getSortedRanksAsc(groups).filter(function (r) {
        return r <= 14 && groups[r].length >= 2;
      });
      var bestDS = null;
      for (var di = 0; di < pRanks.length; di++) {
        var dSeq = [pRanks[di]];
        for (var dj = di + 1; dj < pRanks.length; dj++) {
          if (pRanks[dj] === dSeq[dSeq.length - 1] + 1) {
            dSeq.push(pRanks[dj]);
          } else {
            break;
          }
        }
        if (dSeq.length >= 3 && (!bestDS || dSeq.length > bestDS.length)) {
          bestDS = dSeq;
        }
      }
      if (!bestDS) break;
      var dsCards = [];
      for (var dk = 0; dk < bestDS.length; dk++) {
        dsCards = dsCards.concat(take(bestDS[dk], 2));
      }
      plays.push({ combo: Rules.analyzeHand(dsCards), cards: dsCards, isPower: false });
    }

    // 5. Straights (>= 5 consecutive singles, max A=14)
    while (true) {
      var sRanks = getSortedRanksAsc(groups).filter(function (r) {
        return r <= 14 && groups[r].length >= 1;
      });
      var bestSt = null;
      for (var si = 0; si < sRanks.length; si++) {
        var sSeq = [sRanks[si]];
        for (var sj = si + 1; sj < sRanks.length; sj++) {
          if (sRanks[sj] === sSeq[sSeq.length - 1] + 1) {
            sSeq.push(sRanks[sj]);
          } else {
            break;
          }
        }
        if (sSeq.length >= 5 && (!bestSt || sSeq.length > bestSt.length)) {
          bestSt = sSeq;
        }
      }
      if (!bestSt) break;
      var stCards = [];
      for (var sk = 0; sk < bestSt.length; sk++) {
        stCards = stCards.concat(take(bestSt[sk], 1));
      }
      plays.push({ combo: Rules.analyzeHand(stCards), cards: stCards, isPower: false });
    }

    // 6. Remaining Triples
    var tripleBases = [];
    var remRanks = getSortedRanksAsc(groups);
    for (var ti = 0; ti < remRanks.length; ti++) {
      var rt = remRanks[ti];
      if (groups[rt] && groups[rt].length === 3) {
        tripleBases.push(take(rt, 3));
      }
    }

    // Collect remaining singles and pairs (low to high)
    var singles = [];
    var pairs = [];
    var leftRanks = getSortedRanksAsc(groups);
    for (var li = 0; li < leftRanks.length; li++) {
      var rl = leftRanks[li];
      if (groups[rl].length === 1) singles.push(take(rl, 1));
      else if (groups[rl].length === 2) pairs.push(take(rl, 2));
    }

    // Attach wings to airplanes (prefer low singles <= 13, else low pairs <= 12)
    for (var ab = 0; ab < airBases.length; ab++) {
      var air = airBases[ab];
      var lowSingles = singles.filter(function (s) { return s[0].rank <= 13; });
      var lowPairs = pairs.filter(function (p) { return p[0].rank <= 12; });
      if (lowSingles.length >= air.count) {
        var wCardsS = air.cards.slice();
        for (var ws = 0; ws < air.count; ws++) {
          var pickedS = singles.shift();
          wCardsS = wCardsS.concat(pickedS);
        }
        var cS = Rules.analyzeHand(wCardsS);
        if (cS) {
          plays.push({ combo: cS, cards: cS.cards, isPower: false });
          continue;
        }
      }
      if (lowPairs.length >= air.count) {
        var wCardsP = air.cards.slice();
        for (var wp = 0; wp < air.count; wp++) {
          var pickedP = pairs.shift();
          wCardsP = wCardsP.concat(pickedP);
        }
        var cP = Rules.analyzeHand(wCardsP);
        if (cP) {
          plays.push({ combo: cP, cards: cP.cards, isPower: false });
          continue;
        }
      }
      var cPure = Rules.analyzeHand(air.cards);
      if (cPure) plays.push({ combo: cPure, cards: cPure.cards, isPower: false });
    }

    // Attach kickers to triples
    for (var tb = 0; tb < tripleBases.length; tb++) {
      var tri = tripleBases[tb];
      if (singles.length > 0 && singles[0][0].rank <= 13) {
        var kS = singles.shift();
        var cT1 = Rules.analyzeHand(tri.concat(kS));
        plays.push({ combo: cT1, cards: cT1.cards, isPower: false });
      } else if (pairs.length > 0 && pairs[0][0].rank <= 12) {
        var kP = pairs.shift();
        var cT2 = Rules.analyzeHand(tri.concat(kP));
        plays.push({ combo: cT2, cards: cT2.cards, isPower: false });
      } else if (singles.length > 0 && singles[0][0].rank <= 14) {
        var kS2 = singles.shift();
        var cT1b = Rules.analyzeHand(tri.concat(kS2));
        plays.push({ combo: cT1b, cards: cT1b.cards, isPower: false });
      } else {
        var cT0 = Rules.analyzeHand(tri);
        plays.push({ combo: cT0, cards: cT0.cards, isPower: false });
      }
    }

    // Add remaining pairs and singles
    for (var pi = 0; pi < pairs.length; pi++) {
      var cp = Rules.analyzeHand(pairs[pi]);
      plays.push({ combo: cp, cards: cp.cards, isPower: false });
    }
    for (var si2 = 0; si2 < singles.length; si2++) {
      var cs = Rules.analyzeHand(singles[si2]);
      plays.push({ combo: cs, cards: cs.cards, isPower: false });
    }

    return plays;
  }

  /**
   * Evaluate hand strength and decide bid: 0 (pass) | 1 | 2 | 3.
   * If > 0, strictly greater than currentHighestBid.
   */
  function decideBid(handCards, currentHighestBid) {
    var Rules = getRules();
    var highest = Number(currentHighestBid) || 0;
    if (highest >= 3 || !Array.isArray(handCards) || handCards.length === 0) {
      return 0;
    }

    var groups = groupByRank(handCards);
    var score = 0;

    // Jokers
    var hasSmallJoker = !!groups[16];
    var hasBigJoker = !!groups[17];
    if (hasBigJoker) score += 4.2;
    if (hasSmallJoker) score += 3.0;
    if (hasBigJoker && hasSmallJoker) score += 3.2; // Rocket bonus

    // 2s and As
    var twos = groups[15] ? groups[15].length : 0;
    var aces = groups[14] ? groups[14].length : 0;
    score += twos * 2.2;
    score += aces * 0.85;

    // Bombs & triples
    var ranks = getSortedRanksAsc(groups);
    for (var i = 0; i < ranks.length; i++) {
      var r = ranks[i];
      var cnt = groups[r].length;
      if (cnt === 4) {
        score += 5.8 + (r >= 10 ? 0.8 : 0);
      } else if (cnt === 3 && r <= 14) {
        score += 1.0;
      }
    }

    // Hand compactness (fewer decomposed turns = stronger hand)
    var parts = decomposeHand(handCards, Rules);
    if (parts.length <= 5) score += 3.0;
    else if (parts.length <= 7) score += 1.5;
    else if (parts.length >= 11) score -= 1.8;

    // Determine desired bid
    var desired = 0;
    if (score >= 12.2) desired = 3;
    else if (score >= 8.6) desired = 2;
    else if (score >= 5.6) desired = 1;
    else desired = 0;

    if (desired <= highest) return 0;
    return desired;
  }

  function isHandValidSubset(hand, chosen) {
    var idSet = Object.create(null);
    for (var i = 0; i < hand.length; i++) idSet[hand[i].id] = true;
    var used = Object.create(null);
    for (var j = 0; j < chosen.length; j++) {
      var id = chosen[j].id;
      if (!idSet[id] || used[id]) return false;
      used[id] = true;
    }
    return true;
  }

  function choosePlay(state, seatIndex) {
    var Rules = getRules();
    if (!state || !state.players || !state.players[seatIndex]) return [];
    var player = state.players[seatIndex];
    var hand = player.hand || [];
    if (hand.length === 0) return [];

    var isFreeLead = !state.lastPlay || state.lastPlay.seat === seatIndex;
    var lastCombo = isFreeLead ? null : state.lastPlay.combo;

    // 1. Immediate win if entire hand beats lastCombo (or is valid on free lead)
    if (Rules.canBeat(hand, lastCombo)) {
      return Rules.sortCards(hand);
    }

    var myRole = player.role;
    var nextSeat = (seatIndex + 1) % 3;
    var prevSeat = (seatIndex + 2) % 3;

    var oppMinCards = 99;
    var teammateSeat = null;
    var teammateCards = 99;
    var landlordSeat = state.landlordSeat;

    for (var s = 0; s < state.players.length; s++) {
      if (s === seatIndex) continue;
      var p = state.players[s];
      var cnt = p.hand ? p.hand.length : 0;
      if (p.role === myRole) {
        teammateSeat = s;
        teammateCards = cnt;
      } else {
        if (cnt < oppMinCards) oppMinCards = cnt;
      }
    }

    var chosen = [];

    if (isFreeLead) {
      chosen = chooseFreeLead(hand, Rules, myRole, nextSeat, oppMinCards, teammateSeat, teammateCards);
      // Guarantee non-empty legal play on free lead
      if (!chosen || chosen.length === 0 || !Rules.canBeat(chosen, null) || !isHandValidSubset(hand, chosen)) {
        var fallbackHints = Rules.findHints(hand, null);
        chosen = fallbackHints.length > 0 ? fallbackHints[0] : [Rules.sortCards(hand)[hand.length - 1]];
      }
      return Rules.sortCards(chosen);
    }

    // Following someone else's play
    var lastSeat = state.lastPlay.seat;
    var lastPlayer = state.players[lastSeat];
    var isTeammateLast = !!(lastPlayer && lastPlayer.role === myRole);
    var lastPlayerCards = lastPlayer && lastPlayer.hand ? lastPlayer.hand.length : 99;

    var hints = Rules.findHints(hand, lastCombo);
    if (hints.length === 0) return [];

    chosen = chooseFollow(
      hand,
      hints,
      lastCombo,
      Rules,
      myRole,
      seatIndex,
      nextSeat,
      landlordSeat,
      isTeammateLast,
      teammateCards,
      oppMinCards,
      lastPlayerCards
    );

    // Final safety verification
    if (chosen && chosen.length > 0) {
      if (!Rules.canBeat(chosen, lastCombo) || !isHandValidSubset(hand, chosen)) {
        return [];
      }
      return Rules.sortCards(chosen);
    }
    return [];
  }

  function chooseFreeLead(hand, Rules, myRole, nextSeat, oppMinCards, teammateSeat, teammateCards) {
    var parts = decomposeHand(hand, Rules);
    if (parts.length === 0) {
      var h0 = Rules.findHints(hand, null);
      return h0[0] || [];
    }

    var normalParts = parts.filter(function (p) { return !p.isPower; });
    var powerParts = parts.filter(function (p) { return p.isPower; });

    // If only power plays left, lead smallest bomb/rocket
    if (normalParts.length === 0) {
      powerParts.sort(function (a, b) {
        if (a.combo.type !== b.combo.type) return a.combo.type === 'bomb' ? -1 : 1;
        return a.combo.rank - b.combo.rank;
      });
      return powerParts[0].cards;
    }

    // If only 2 parts left and one is a power play (guaranteed 2-turn win!), play power play first
    if (parts.length === 2 && powerParts.length === 1) {
      return powerParts[0].cards;
    }

    // Peasant feeding next-seat teammate who is at 1 or 2 cards
    if (myRole === 'peasant' && teammateSeat === nextSeat) {
      if (teammateCards === 1) {
        // Feed smallest single
        var sortedAsc = Rules.sortCards(hand).reverse();
        return [sortedAsc[0]];
      }
      if (teammateCards === 2) {
        var lowPair = normalParts.filter(function (p) {
          return p.combo.type === 'pair' && p.combo.rank <= 11;
        });
        if (lowPair.length > 0) {
          lowPair.sort(function (a, b) { return a.combo.rank - b.combo.rank; });
          return lowPair[0].cards;
        }
      }
    }

    // Opponent is at 1 card: avoid leading small singles!
    if (oppMinCards === 1) {
      var nonSingles = normalParts.filter(function (p) { return p.combo.type !== 'single'; });
      if (nonSingles.length > 0) {
        nonSingles.sort(function (a, b) {
          if (b.cards.length !== a.cards.length) return b.cards.length - a.cards.length;
          return a.combo.rank - b.combo.rank;
        });
        return nonSingles[0].cards;
      }
      // Only singles remain: lead highest single so 1-card opponent can't slip out!
      normalParts.sort(function (a, b) { return b.combo.rank - a.combo.rank; });
      return normalParts[0].cards;
    }

    // Opponent is at 2 cards: avoid leading small pairs if we have other options
    if (oppMinCards === 2) {
      var nonPairs = normalParts.filter(function (p) { return p.combo.type !== 'pair'; });
      if (nonPairs.length > 0) {
        nonPairs.sort(function (a, b) {
          var scoreA = a.combo.rank - a.cards.length * 1.4;
          var scoreB = b.combo.rank - b.cards.length * 1.4;
          return scoreA - scoreB;
        });
        return nonPairs[0].cards;
      }
      // Only pairs remain: lead highest pair
      normalParts.sort(function (a, b) { return b.combo.rank - a.combo.rank; });
      return normalParts[0].cards;
    }

    // Standard lead: prefer shedding low multi-card combos first, keeping 2s/Jokers for control
    var best = null;
    var bestScore = Infinity;

    for (var i = 0; i < normalParts.length; i++) {
      var part = normalParts[i];
      var c = part.combo;
      // Lower score is better to lead
      var s = c.rank * 1.15;

      // Strongly encourage shedding multi-card structures (straights, airplanes, triples, double straights)
      if (c.type === 'airplane' || c.type === 'airplane_wings_single' || c.type === 'airplane_wings_pair') {
        s -= 7.5;
      } else if (c.type === 'straight' || c.type === 'double_straight') {
        s -= 5.8;
      } else if (c.type === 'triple_one' || c.type === 'triple_two' || c.type === 'triple') {
        s -= 4.2;
      } else if (c.type === 'pair') {
        s -= 1.4;
      }

      // Discourage leading high control cards early
      if (c.rank >= 15) s += 6.0;
      if (c.rank >= 16) s += 4.0;

      if (s < bestScore) {
        bestScore = s;
        best = part;
      }
    }

    return best ? best.cards : normalParts[0].cards;
  }

  function chooseFollow(
    hand,
    hints,
    lastCombo,
    Rules,
    myRole,
    seatIndex,
    nextSeat,
    landlordSeat,
    isTeammateLast,
    teammateCards,
    oppMinCards,
    lastPlayerCards
  ) {
    var normalHints = [];
    var powerHints = [];

    for (var i = 0; i < hints.length; i++) {
      var hc = Rules.analyzeHand(hints[i]);
      if (!hc) continue;
      if (hc.type === 'bomb' || hc.type === 'rocket') {
        powerHints.push({ cards: hints[i], combo: hc });
      } else {
        normalHints.push({ cards: hints[i], combo: hc });
      }
    }

    // Teammate Cooperation (peasant following peasant)
    if (isTeammateLast) {
      // Never fight teammate if teammate is close to winning or played a big card/combo
      if (teammateCards <= 3) return [];
      if (lastCombo.type === 'bomb' || lastCombo.type === 'rocket') return [];
      if (lastCombo.rank >= 12) return [];

      // If I am directly before landlord (地主上家) and teammate played a very small single (<= 9),
      // try to block landlord with a medium-high single (J..A) if we have one cleanly.
      if (nextSeat === landlordSeat && lastCombo.type === 'single' && lastCombo.rank <= 9 && normalHints.length > 0) {
        var groups = groupByRank(hand);
        for (var b = 0; b < normalHints.length; b++) {
          var cand = normalHints[b];
          if (cand.combo.rank >= 11 && cand.combo.rank <= 14 && groups[cand.combo.rank].length === 1) {
            return cand.cards;
          }
        }
      }

      // Otherwise let teammate keep control!
      return [];
    }

    // Opponent played
    var urgent = (oppMinCards <= 2) || (lastPlayerCards <= 3);
    var baseTurns = decomposeHand(hand, Rules).length;
    var groupsHand = groupByRank(hand);
    var hasRocket = !!(groupsHand[16] && groupsHand[17]);

    if (normalHints.length > 0) {
      // Evaluate top normal candidates by resulting remaining turns + rank cost
      var bestCand = null;
      var bestCost = Infinity;
      var limit = Math.min(normalHints.length, 10);

      for (var n = 0; n < limit; n++) {
        var item = normalHints[n];
        var rem = subtractCards(hand, item.cards);
        if (rem.length === 0) return item.cards; // instant win

        var remTurns = decomposeHand(rem, Rules).length;
        var turnDelta = remTurns - baseTurns; // negative is great (reduced turns!)

        var cost = turnDelta * 5.0 + item.combo.rank * 0.65;

        // Avoid breaking a rocket to follow a single unless urgent
        if (hasRocket && item.combo.type === 'single' && item.combo.rank >= 16) {
          cost += urgent ? 6.0 : 25.0;
        }

        // Slight penalty for spending 2s or Jokers on modest plays early
        if (!urgent && item.combo.rank >= 15 && lastCombo.rank <= 11 && hand.length > 8) {
          cost += 4.5;
        }

        if (cost < bestCost) {
          bestCost = cost;
          bestCand = item;
        }
      }

      if (bestCand) {
        // Decide whether it's better to pass than make an awful play
        if (!urgent && hand.length > 8) {
          if (hasRocket && bestCand.combo.type === 'single' && bestCand.combo.rank >= 16) {
            return [];
          }
          if (bestCand.combo.type === 'single' && bestCand.combo.rank >= 16 && lastCombo.rank <= 11) {
            return [];
          }
          // If playing forces +2 extra turns (shattering our hand) and opponent has plenty of cards, pass
          var remCheck = subtractCards(hand, bestCand.cards);
          var remTurnsCheck = decomposeHand(remCheck, Rules).length;
          if (remTurnsCheck >= baseTurns + 2 && lastPlayerCards > 6) {
            return [];
          }
        }
        return bestCand.cards;
      }
    }

    // Consider bombs / rocket
    if (powerHints.length > 0) {
      var smallestPower = powerHints[0];
      var remAfterBomb = subtractCards(hand, smallestPower.cards);
      var remTurnsAfterBomb = remAfterBomb.length === 0 ? 0 : decomposeHand(remAfterBomb, Rules).length;

      // Always bomb if we win right after or in 1-2 turns!
      if (remTurnsAfterBomb <= 1) return smallestPower.cards;
      if (remTurnsAfterBomb === 2 && hand.length <= 8) return smallestPower.cards;

      // Bomb to stop an opponent about to win
      if (urgent || lastPlayerCards <= 4) return smallestPower.cards;

      // Bomb a huge combo if opponent is getting low
      if (lastCombo.length >= 6 && lastPlayerCards <= 7) return smallestPower.cards;

      // Counter-bomb if opponent bombed and is low on cards
      if (lastCombo.type === 'bomb' && (lastPlayerCards <= 6 || hand.length <= 6)) {
        return smallestPower.cards;
      }
    }

    return [];
  }

  var AI = {
    decideBid: decideBid,
    choosePlay: choosePlay
  };

  if (typeof window !== 'undefined') {
    window.DDZ = window.DDZ || {};
    window.DDZ.AI = AI;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = AI;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

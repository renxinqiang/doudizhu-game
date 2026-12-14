(function (root) {
  'use strict';

  var SUITS = ['♠', '♥', '♣', '♦'];
  var SUIT_WEIGHT = { '♠': 4, '♥': 3, '♣': 2, '♦': 1, 'JOKER': 0 };

  var RANK_LABELS = {
    3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10',
    11: 'J', 12: 'Q', 13: 'K', 14: 'A', 15: '2', 16: '小王', 17: '大王'
  };

  var TYPE_LABELS = {
    single: '单张',
    pair: '对子',
    triple: '三张',
    triple_one: '三带一',
    triple_two: '三带二',
    straight: '顺子',
    double_straight: '连对',
    airplane: '飞机',
    airplane_wings_single: '飞机带翅膀',
    airplane_wings_pair: '飞机带翅膀',
    four_two_single: '四带二',
    four_two_pair: '四带二',
    bomb: '炸弹',
    rocket: '王炸'
  };

  function createDeck() {
    var deck = [];
    for (var rank = 3; rank <= 15; rank++) {
      for (var s = 0; s < SUITS.length; s++) {
        var suit = SUITS[s];
        var color = (suit === '♥' || suit === '♦') ? 'red' : 'black';
        deck.push({
          id: suit + '-' + rank,
          rank: rank,
          suit: suit,
          label: RANK_LABELS[rank],
          color: color
        });
      }
    }
    deck.push({
      id: 'JOKER-16',
      rank: 16,
      suit: 'JOKER',
      label: '小王',
      color: 'black'
    });
    deck.push({
      id: 'JOKER-17',
      rank: 17,
      suit: 'JOKER',
      label: '大王',
      color: 'red'
    });
    return deck;
  }

  function sortCards(cards) {
    if (!Array.isArray(cards)) return [];
    return cards.slice().sort(function (a, b) {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return (SUIT_WEIGHT[b.suit] || 0) - (SUIT_WEIGHT[a.suit] || 0);
    });
  }

  function groupByRank(cards) {
    var groups = Object.create(null);
    var sorted = sortCards(cards);
    for (var i = 0; i < sorted.length; i++) {
      var c = sorted[i];
      if (!groups[c.rank]) groups[c.rank] = [];
      groups[c.rank].push(c);
    }
    return groups;
  }

  function getSortedRanksDesc(groups) {
    return Object.keys(groups)
      .map(function (r) { return Number(r); })
      .sort(function (a, b) { return b - a; });
  }

  function getSortedRanksAsc(groups) {
    return Object.keys(groups)
      .map(function (r) { return Number(r); })
      .sort(function (a, b) { return a - b; });
  }

  function isConsecutiveAsc(ranks) {
    if (ranks.length === 0) return false;
    if (ranks[ranks.length - 1] > 14) return false;
    for (var i = 1; i < ranks.length; i++) {
      if (ranks[i] !== ranks[i - 1] + 1) return false;
    }
    return true;
  }

  function orderComboCards(groups, mainRanksDesc, takePerMain) {
    var mainSet = Object.create(null);
    var result = [];
    var leftovers = [];

    for (var i = 0; i < mainRanksDesc.length; i++) {
      var r = mainRanksDesc[i];
      mainSet[r] = takePerMain;
      var bucket = groups[r];
      for (var j = 0; j < takePerMain; j++) {
        result.push(bucket[j]);
      }
      for (var k = takePerMain; k < bucket.length; k++) {
        leftovers.push(bucket[k]);
      }
    }

    var allRanksDesc = getSortedRanksDesc(groups);
    for (var a = 0; a < allRanksDesc.length; a++) {
      var rk = allRanksDesc[a];
      if (!mainSet[rk]) {
        var arr = groups[rk];
        for (var b = 0; b < arr.length; b++) {
          leftovers.push(arr[b]);
        }
      }
    }

    leftovers = sortCards(leftovers);
    return result.concat(leftovers);
  }

  function findBestTripleSequence(groups, seqLen) {
    var candidateRanks = [];
    var ranksAsc = getSortedRanksAsc(groups);
    for (var i = 0; i < ranksAsc.length; i++) {
      var r = ranksAsc[i];
      if (r <= 14 && groups[r].length >= 3) {
        candidateRanks.push(r);
      }
    }
    if (candidateRanks.length < seqLen) return null;

    var bestSeq = null;
    for (var start = 0; start <= candidateRanks.length - seqLen; start++) {
      var slice = candidateRanks.slice(start, start + seqLen);
      if (isConsecutiveAsc(slice)) {
        bestSeq = slice; // higher sequence wins as we scan ascending
      }
    }
    return bestSeq;
  }

  function makeCombo(type, rank, cards) {
    return {
      type: type,
      rank: rank,
      length: cards.length,
      cards: cards,
      label: TYPE_LABELS[type]
    };
  }

  /**
   * Parse cards specifically as airplane_wings_single (handles edge case where
   * 4 consecutive triples like 666777888999 can also be played as 3 triples + 3 single wings).
   */
  function analyzeAsAirplaneWingsSingle(cards) {
    var n = cards.length;
    if (n < 8 || n % 4 !== 0) return null;
    var seqLen = n / 4;
    if (seqLen < 2) return null;
    var groups = groupByRank(cards);
    var bestSeq = findBestTripleSequence(groups, seqLen);
    if (!bestSeq) return null;
    var mainDesc = bestSeq.slice().reverse();
    return makeCombo('airplane_wings_single', bestSeq[bestSeq.length - 1], orderComboCards(groups, mainDesc, 3));
  }

  function analyzeHand(cards) {
    if (!Array.isArray(cards) || cards.length === 0) return null;

    var n = cards.length;
    var sorted = sortCards(cards);
    var groups = groupByRank(sorted);
    var ranksAsc = getSortedRanksAsc(groups);
    var ranksDesc = ranksAsc.slice().reverse();
    var uniqueCount = ranksAsc.length;

    // 1. Single
    if (n === 1) {
      return makeCombo('single', sorted[0].rank, sorted);
    }

    // 2. Rocket & Pair
    if (n === 2) {
      if (sorted[0].rank === 17 && sorted[1].rank === 16) {
        return makeCombo('rocket', 17, sorted);
      }
      if (uniqueCount === 1) {
        return makeCombo('pair', sorted[0].rank, sorted);
      }
      return null;
    }

    // 3. Triple
    if (n === 3) {
      if (uniqueCount === 1) {
        return makeCombo('triple', sorted[0].rank, sorted);
      }
      return null;
    }

    // 4. Bomb & Triple + 1
    if (n === 4) {
      if (uniqueCount === 1) {
        return makeCombo('bomb', sorted[0].rank, sorted);
      }
      if (uniqueCount === 2) {
        for (var i4 = 0; i4 < ranksDesc.length; i4++) {
          var r4 = ranksDesc[i4];
          if (groups[r4].length === 3) {
            return makeCombo('triple_one', r4, orderComboCards(groups, [r4], 3));
          }
        }
      }
      return null;
    }

    // 5. Triple + 2 (must be a pair) or 5-card Straight
    if (n === 5) {
      if (uniqueCount === 2) {
        var tripleRank5 = null;
        var hasPair5 = false;
        for (var i5 = 0; i5 < ranksDesc.length; i5++) {
          var r5 = ranksDesc[i5];
          if (groups[r5].length === 3) tripleRank5 = r5;
          if (groups[r5].length === 2) hasPair5 = true;
        }
        if (tripleRank5 !== null && hasPair5) {
          return makeCombo('triple_two', tripleRank5, orderComboCards(groups, [tripleRank5], 3));
        }
      }
      if (uniqueCount === 5 && isConsecutiveAsc(ranksAsc)) {
        return makeCombo('straight', ranksAsc[ranksAsc.length - 1], sorted);
      }
      return null;
    }

    // Straight (>= 5 cards, all singles, max A=14)
    if (n >= 5 && uniqueCount === n && isConsecutiveAsc(ranksAsc)) {
      return makeCombo('straight', ranksAsc[ranksAsc.length - 1], sorted);
    }

    // Double straight (>= 3 consecutive pairs, max A=14)
    if (n >= 6 && n % 2 === 0 && uniqueCount === n / 2) {
      var allPairs = true;
      for (var ds = 0; ds < ranksAsc.length; ds++) {
        if (groups[ranksAsc[ds]].length !== 2) {
          allPairs = false;
          break;
        }
      }
      if (allPairs && isConsecutiveAsc(ranksAsc)) {
        return makeCombo('double_straight', ranksAsc[ranksAsc.length - 1], sorted);
      }
    }

    // Pure Airplane (>= 2 consecutive triples, max A=14)
    if (n >= 6 && n % 3 === 0 && uniqueCount === n / 3) {
      var allTriples = true;
      for (var ap = 0; ap < ranksAsc.length; ap++) {
        if (groups[ranksAsc[ap]].length !== 3) {
          allTriples = false;
          break;
        }
      }
      if (allTriples && isConsecutiveAsc(ranksAsc)) {
        return makeCombo('airplane', ranksAsc[ranksAsc.length - 1], sorted);
      }
    }

    // Four + 2 singles (6 cards)
    if (n === 6) {
      for (var f6 = 0; f6 < ranksDesc.length; f6++) {
        var r6 = ranksDesc[f6];
        if (groups[r6].length === 4) {
          return makeCombo('four_two_single', r6, orderComboCards(groups, [r6], 4));
        }
      }
    }

    // Four + 2 pairs (8 cards)
    if (n === 8) {
      var quadRanks8 = [];
      for (var f8 = 0; f8 < ranksDesc.length; f8++) {
        var r8 = ranksDesc[f8];
        if (groups[r8].length === 4) quadRanks8.push(r8);
      }
      if (quadRanks8.length === 1) {
        var qRank = quadRanks8[0];
        var otherPairsOk = true;
        for (var o8 = 0; o8 < ranksDesc.length; o8++) {
          var or8 = ranksDesc[o8];
          if (or8 !== qRank && groups[or8].length !== 2) {
            otherPairsOk = false;
            break;
          }
        }
        if (otherPairsOk) {
          return makeCombo('four_two_pair', qRank, orderComboCards(groups, [qRank], 4));
        }
      } else if (quadRanks8.length === 2) {
        // Two 4-of-a-kinds (e.g. 8888 + 3333): valid as four_two_pair using higher quad as main
        // unless consecutive? Wait: even if consecutive, 4+2+2 is cleaner as four_two_pair or airplane_wings_single;
        // standard Dou Dizhu treats non-consecutive quads as four_two_pair (higher quad + 2 pairs of lower rank).
        return makeCombo('four_two_pair', quadRanks8[0], orderComboCards(groups, [quadRanks8[0]], 4));
      }
    }

    // Airplane + single wings (4 * k cards, k >= 2)
    if (n >= 8 && n % 4 === 0) {
      var airSingle = analyzeAsAirplaneWingsSingle(sorted);
      if (airSingle) return airSingle;
    }

    // Airplane + pair wings (5 * k cards, k >= 2)
    if (n >= 10 && n % 5 === 0) {
      var seqLen5 = n / 5;
      if (seqLen5 >= 2) {
        // Find highest consecutive sequence of seqLen5 triples where all remaining cards form pairs
        var tripleCands = [];
        for (var tc = 0; tc < ranksAsc.length; tc++) {
          var tr = ranksAsc[tc];
          if (tr <= 14 && groups[tr].length >= 3) {
            tripleCands.push(tr);
          }
        }
        if (tripleCands.length >= seqLen5) {
          var bestPairWingSeq = null;
          for (var st = 0; st <= tripleCands.length - seqLen5; st++) {
            var sl = tripleCands.slice(st, st + seqLen5);
            if (!isConsecutiveAsc(sl)) continue;
            var slSet = Object.create(null);
            for (var m = 0; m < sl.length; m++) slSet[sl[m]] = true;

            var wingsAllPairs = true;
            var pairCount = 0;
            for (var rIdx = 0; rIdx < ranksAsc.length; rIdx++) {
              var rk = ranksAsc[rIdx];
              var rem = groups[rk].length - (slSet[rk] ? 3 : 0);
              if (rem < 0 || rem % 2 !== 0) {
                wingsAllPairs = false;
                break;
              }
              pairCount += rem / 2;
            }
            if (wingsAllPairs && pairCount === seqLen5) {
              bestPairWingSeq = sl;
            }
          }
          if (bestPairWingSeq) {
            var mainDesc5 = bestPairWingSeq.slice().reverse();
            return makeCombo(
              'airplane_wings_pair',
              bestPairWingSeq[bestPairWingSeq.length - 1],
              orderComboCards(groups, mainDesc5, 3)
            );
          }
        }
      }
    }

    return null;
  }

  function canBeat(playCards, lastPlayCombo) {
    if (!Array.isArray(playCards) || playCards.length === 0) return false;
    var combo = analyzeHand(playCards);
    if (!combo) return false;
    if (!lastPlayCombo) return true;

    if (lastPlayCombo.type === 'rocket') return false;
    if (combo.type === 'rocket') return true;

    if (combo.type === 'bomb') {
      if (lastPlayCombo.type !== 'bomb') return true;
      return combo.rank > lastPlayCombo.rank;
    }

    if (lastPlayCombo.type === 'bomb') return false;

    if (combo.type === lastPlayCombo.type && combo.length === lastPlayCombo.length) {
      return combo.rank > lastPlayCombo.rank;
    }

    // Edge case: 4 consecutive triples (e.g. 666777888999) played to beat 3-triple airplane_wings_single
    if (lastPlayCombo.type === 'airplane_wings_single' && playCards.length === lastPlayCombo.length) {
      var alt = analyzeAsAirplaneWingsSingle(playCards);
      if (alt && alt.rank > lastPlayCombo.rank) return true;
    }

    return false;
  }

  // ---- Hint Generation Helpers ----

  function cardsSignature(cards) {
    return sortCards(cards).map(function (c) { return c.rank; }).join(',');
  }

  function pickSmallestSingleKickers(groups, excludeRanksSet, count) {
    // Priority: 1) pure single (not joker), 2) cards from pair, 3) cards from triple, 4) joker, 5) bomb
    var ranksAsc = getSortedRanksAsc(groups);
    var buckets = [[], [], [], [], []];

    for (var i = 0; i < ranksAsc.length; i++) {
      var r = ranksAsc[i];
      if (excludeRanksSet[r]) continue;
      var arr = groups[r];
      var len = arr.length;
      if (r >= 16) {
        buckets[3].push(arr[0]);
      } else if (len === 1) {
        buckets[0].push(arr[0]);
      } else if (len === 2) {
        buckets[1].push(arr[0], arr[1]);
      } else if (len === 3) {
        buckets[2].push(arr[0], arr[1], arr[2]);
      } else if (len === 4) {
        buckets[4].push(arr[0], arr[1], arr[2], arr[3]);
      }
    }

    var picked = [];
    for (var b = 0; b < buckets.length && picked.length < count; b++) {
      for (var j = 0; j < buckets[b].length && picked.length < count; j++) {
        picked.push(buckets[b][j]);
      }
    }
    return picked.length === count ? picked : null;
  }

  function pickSmallestPairKickers(groups, excludeRanksSet, pairCount) {
    // Priority: 1) pure pairs ascending, 2) pairs from triples ascending, 3) pairs from bombs ascending
    var ranksAsc = getSortedRanksAsc(groups);
    var buckets = [[], [], []];

    for (var i = 0; i < ranksAsc.length; i++) {
      var r = ranksAsc[i];
      if (excludeRanksSet[r] || r >= 16) continue;
      var arr = groups[r];
      if (arr.length === 2) {
        buckets[0].push([arr[0], arr[1]]);
      } else if (arr.length === 3) {
        buckets[1].push([arr[0], arr[1]]);
      } else if (arr.length === 4) {
        buckets[2].push([arr[0], arr[1]]);
        buckets[2].push([arr[2], arr[3]]);
      }
    }

    var picked = [];
    for (var b = 0; b < buckets.length && picked.length < pairCount; b++) {
      for (var j = 0; j < buckets[b].length && picked.length < pairCount; j++) {
        picked.push(buckets[b][j]);
      }
    }
    if (picked.length < pairCount) return null;
    var flat = [];
    for (var k = 0; k < picked.length; k++) {
      flat.push(picked[k][0], picked[k][1]);
    }
    return flat;
  }

  function findBombsAndRocket(groups, minBombRank) {
    var result = [];
    var ranksAsc = getSortedRanksAsc(groups);
    for (var i = 0; i < ranksAsc.length; i++) {
      var r = ranksAsc[i];
      if (groups[r].length === 4 && r > minBombRank) {
        result.push(groups[r].slice(0, 4));
      }
    }
    if (groups[16] && groups[17]) {
      result.push([groups[17][0], groups[16][0]]);
    }
    return result;
  }

  function findFreeLeadHints(handCards) {
    var hints = [];
    var seen = Object.create(null);

    function addHint(cards) {
      if (!cards || cards.length === 0) return;
      if (!analyzeHand(cards)) return;
      var sig = cardsSignature(cards);
      if (!seen[sig]) {
        seen[sig] = true;
        hints.push(sortCards(cards));
      }
    }

    var sorted = sortCards(handCards);
    var groups = groupByRank(sorted);
    var ranksAsc = getSortedRanksAsc(groups);

    // If entire hand can be played in one go, put it first!
    if (analyzeHand(sorted)) {
      addHint(sorted);
    }

    // Non-bomb ranks
    var nonBombRanks = ranksAsc.filter(function (r) { return groups[r].length < 4; });

    // 1. Smallest natural singles (not part of rocket if both jokers present)
    var hasRocket = !!(groups[16] && groups[17]);
    for (var s1 = 0; s1 < nonBombRanks.length; s1++) {
      var r1 = nonBombRanks[s1];
      if (groups[r1].length === 1 && !(hasRocket && r1 >= 16)) {
        addHint([groups[r1][0]]);
      }
    }

    // 2. Natural pairs
    for (var p1 = 0; p1 < nonBombRanks.length; p1++) {
      var rp = nonBombRanks[p1];
      if (groups[rp].length === 2) {
        addHint(groups[rp].slice(0, 2));
      }
    }

    // 3. Straights (longest first from smallest start, length >= 5, excluding bombs)
    var straightRanks = nonBombRanks.filter(function (r) { return r <= 14; });
    for (var si = 0; si < straightRanks.length; si++) {
      var seq = [straightRanks[si]];
      for (var sj = si + 1; sj < straightRanks.length; sj++) {
        if (straightRanks[sj] === seq[seq.length - 1] + 1) {
          seq.push(straightRanks[sj]);
          if (seq.length >= 5) {
            var stCards = [];
            for (var sk = 0; sk < seq.length; sk++) stCards.push(groups[seq[sk]][0]);
            addHint(stCards);
          }
        } else {
          break;
        }
      }
    }

    // 4. Double straights (>= 3 consecutive pairs)
    var pairRanks = nonBombRanks.filter(function (r) { return r <= 14 && groups[r].length >= 2; });
    for (var di = 0; di < pairRanks.length; di++) {
      var dSeq = [pairRanks[di]];
      for (var dj = di + 1; dj < pairRanks.length; dj++) {
        if (pairRanks[dj] === dSeq[dSeq.length - 1] + 1) {
          dSeq.push(pairRanks[dj]);
          if (dSeq.length >= 3) {
            var dsCards = [];
            for (var dk = 0; dk < dSeq.length; dk++) {
              dsCards.push(groups[dSeq[dk]][0], groups[dSeq[dk]][1]);
            }
            addHint(dsCards);
          }
        } else {
          break;
        }
      }
    }

    // 5. Airplanes (and with wings)
    var tripleRanks = nonBombRanks.filter(function (r) { return r <= 14 && groups[r].length === 3; });
    for (var ai = 0; ai < tripleRanks.length; ai++) {
      var aSeq = [tripleRanks[ai]];
      for (var aj = ai + 1; aj < tripleRanks.length; aj++) {
        if (tripleRanks[aj] === aSeq[aSeq.length - 1] + 1) {
          aSeq.push(tripleRanks[aj]);
          if (aSeq.length >= 2) {
            var baseAir = [];
            var exclAir = Object.create(null);
            for (var ak = 0; ak < aSeq.length; ak++) {
              exclAir[aSeq[ak]] = true;
              baseAir.push(groups[aSeq[ak]][0], groups[aSeq[ak]][1], groups[aSeq[ak]][2]);
            }
            var wSingle = pickSmallestSingleKickers(groups, exclAir, aSeq.length);
            if (wSingle) addHint(baseAir.concat(wSingle));
            var wPair = pickSmallestPairKickers(groups, exclAir, aSeq.length);
            if (wPair) addHint(baseAir.concat(wPair));
            addHint(baseAir);
          }
        } else {
          break;
        }
      }
    }

    // 6. Triples (with single, with pair, or pure)
    for (var ti = 0; ti < nonBombRanks.length; ti++) {
      var rt = nonBombRanks[ti];
      if (groups[rt].length === 3) {
        var exclT = Object.create(null);
        exclT[rt] = true;
        var tCards = groups[rt].slice(0, 3);
        var k1 = pickSmallestSingleKickers(groups, exclT, 1);
        if (k1) addHint(tCards.concat(k1));
        var k2 = pickSmallestPairKickers(groups, exclT, 1);
        if (k2) addHint(tCards.concat(k2));
        addHint(tCards);
      }
    }

    // 7. Fallback singles from pairs/triples if no natural singles existed
    for (var fb = 0; fb < ranksAsc.length; fb++) {
      var rfb = ranksAsc[fb];
      if (groups[rfb].length < 4) {
        addHint([groups[rfb][0]]);
      }
    }

    // 8. Bombs and rocket last
    var powerPlays = findBombsAndRocket(groups, 0);
    for (var bp = 0; bp < powerPlays.length; bp++) {
      addHint(powerPlays[bp]);
    }

    return hints;
  }

  function findHints(handCards, lastPlayCombo) {
    if (!Array.isArray(handCards) || handCards.length === 0) return [];
    if (!lastPlayCombo) return findFreeLeadHints(handCards);
    if (lastPlayCombo.type === 'rocket') return [];

    var sorted = sortCards(handCards);
    var groups = groupByRank(sorted);
    var ranksAsc = getSortedRanksAsc(groups);

    var hints = [];
    var seen = Object.create(null);

    function addHint(cards) {
      if (!cards || cards.length === 0) return;
      if (!canBeat(cards, lastPlayCombo)) return;
      var sig = cardsSignature(cards);
      if (!seen[sig]) {
        seen[sig] = true;
        hints.push(sortCards(cards));
      }
    }

    var targetType = lastPlayCombo.type;
    var targetRank = lastPlayCombo.rank;
    var targetLen = lastPlayCombo.length;
    var hasRocket = !!(groups[16] && groups[17]);

    if (targetType === 'single') {
      // Pure singles (not part of rocket), then from pairs, then from triples, then jokers from rocket
      var tiers = [[], [], [], []];
      for (var i = 0; i < ranksAsc.length; i++) {
        var r = ranksAsc[i];
        if (r <= targetRank) continue;
        var len = groups[r].length;
        if (len === 4) continue; // don't break bombs for singles
        if (r >= 16 && hasRocket) {
          tiers[3].push([groups[r][0]]);
        } else if (len === 1) {
          tiers[0].push([groups[r][0]]);
        } else if (len === 2) {
          tiers[1].push([groups[r][0]]);
        } else if (len === 3) {
          tiers[2].push([groups[r][0]]);
        }
      }
      for (var t = 0; t < tiers.length; t++) {
        for (var j = 0; j < tiers[t].length; j++) addHint(tiers[t][j]);
      }
    } else if (targetType === 'pair') {
      var pTiers = [[], []];
      for (var ip = 0; ip < ranksAsc.length; ip++) {
        var rp = ranksAsc[ip];
        if (rp <= targetRank) continue;
        var plen = groups[rp].length;
        if (plen === 2) pTiers[0].push(groups[rp].slice(0, 2));
        else if (plen === 3) pTiers[1].push(groups[rp].slice(0, 2));
      }
      for (var pt = 0; pt < pTiers.length; pt++) {
        for (var pj = 0; pj < pTiers[pt].length; pj++) addHint(pTiers[pt][pj]);
      }
    } else if (targetType === 'triple') {
      for (var it = 0; it < ranksAsc.length; it++) {
        var rt = ranksAsc[it];
        if (rt > targetRank && groups[rt].length === 3) {
          addHint(groups[rt].slice(0, 3));
        }
      }
    } else if (targetType === 'triple_one') {
      for (var it1 = 0; it1 < ranksAsc.length; it1++) {
        var rt1 = ranksAsc[it1];
        if (rt1 > targetRank && groups[rt1].length === 3) {
          var ex1 = Object.create(null);
          ex1[rt1] = true;
          var k1 = pickSmallestSingleKickers(groups, ex1, 1);
          if (k1) addHint(groups[rt1].slice(0, 3).concat(k1));
        }
      }
    } else if (targetType === 'triple_two') {
      for (var it2 = 0; it2 < ranksAsc.length; it2++) {
        var rt2 = ranksAsc[it2];
        if (rt2 > targetRank && groups[rt2].length === 3) {
          var ex2 = Object.create(null);
          ex2[rt2] = true;
          var k2 = pickSmallestPairKickers(groups, ex2, 1);
          if (k2) addHint(groups[rt2].slice(0, 3).concat(k2));
        }
      }
    } else if (targetType === 'straight') {
      var minStart = targetRank - targetLen + 2;
      var maxStart = 14 - targetLen + 1;
      for (var st = Math.max(3, minStart); st <= maxStart; st++) {
        var okSt = true;
        var stCards = [];
        for (var off = 0; off < targetLen; off++) {
          var rk = st + off;
          if (!groups[rk] || groups[rk].length === 0) {
            okSt = false;
            break;
          }
          stCards.push(groups[rk][0]);
        }
        if (okSt) addHint(stCards);
      }
    } else if (targetType === 'double_straight') {
      var pairLen = targetLen / 2;
      var minDStart = targetRank - pairLen + 2;
      var maxDStart = 14 - pairLen + 1;
      for (var dst = Math.max(3, minDStart); dst <= maxDStart; dst++) {
        var okDs = true;
        var dsCards = [];
        for (var doff = 0; doff < pairLen; doff++) {
          var drk = dst + doff;
          if (!groups[drk] || groups[drk].length < 2) {
            okDs = false;
            break;
          }
          dsCards.push(groups[drk][0], groups[drk][1]);
        }
        if (okDs) addHint(dsCards);
      }
    } else if (targetType === 'airplane') {
      var airLen = targetLen / 3;
      var minAStart = targetRank - airLen + 2;
      var maxAStart = 14 - airLen + 1;
      for (var ast = Math.max(3, minAStart); ast <= maxAStart; ast++) {
        var okAir = true;
        var aCards = [];
        for (var aoff = 0; aoff < airLen; aoff++) {
          var ark = ast + aoff;
          if (!groups[ark] || groups[ark].length < 3) {
            okAir = false;
            break;
          }
          aCards.push(groups[ark][0], groups[ark][1], groups[ark][2]);
        }
        if (okAir) addHint(aCards);
      }
    } else if (targetType === 'airplane_wings_single') {
      var airSLen = targetLen / 4;
      var minASStart = targetRank - airSLen + 2;
      var maxASStart = 14 - airSLen + 1;
      for (var asst = Math.max(3, minASStart); asst <= maxASStart; asst++) {
        var okAS = true;
        var asCards = [];
        var asExcl = Object.create(null);
        for (var asoff = 0; asoff < airSLen; asoff++) {
          var asrk = asst + asoff;
          if (!groups[asrk] || groups[asrk].length < 3) {
            okAS = false;
            break;
          }
          asExcl[asrk] = true;
          asCards.push(groups[asrk][0], groups[asrk][1], groups[asrk][2]);
        }
        if (okAS) {
          var singleWings = pickSmallestSingleKickers(groups, asExcl, airSLen);
          if (singleWings) addHint(asCards.concat(singleWings));
        }
      }
    } else if (targetType === 'airplane_wings_pair') {
      var airPLen = targetLen / 5;
      var minAPStart = targetRank - airPLen + 2;
      var maxAPStart = 14 - airPLen + 1;
      for (var apst = Math.max(3, minAPStart); apst <= maxAPStart; apst++) {
        var okAP = true;
        var apCards = [];
        var apExcl = Object.create(null);
        for (var apoff = 0; apoff < airPLen; apoff++) {
          var aprk = apst + apoff;
          if (!groups[aprk] || groups[aprk].length < 3) {
            okAP = false;
            break;
          }
          apExcl[aprk] = true;
          apCards.push(groups[aprk][0], groups[aprk][1], groups[aprk][2]);
        }
        if (okAP) {
          var pairWings = pickSmallestPairKickers(groups, apExcl, airPLen);
          if (pairWings) addHint(apCards.concat(pairWings));
        }
      }
    } else if (targetType === 'four_two_single') {
      for (var if1 = 0; if1 < ranksAsc.length; if1++) {
        var rf1 = ranksAsc[if1];
        if (rf1 > targetRank && groups[rf1].length === 4) {
          var exf1 = Object.create(null);
          exf1[rf1] = true;
          var fk1 = pickSmallestSingleKickers(groups, exf1, 2);
          if (fk1) addHint(groups[rf1].slice(0, 4).concat(fk1));
        }
      }
    } else if (targetType === 'four_two_pair') {
      for (var if2 = 0; if2 < ranksAsc.length; if2++) {
        var rf2 = ranksAsc[if2];
        if (rf2 > targetRank && groups[rf2].length === 4) {
          var exf2 = Object.create(null);
          exf2[rf2] = true;
          var fk2 = pickSmallestPairKickers(groups, exf2, 2);
          if (fk2) addHint(groups[rf2].slice(0, 4).concat(fk2));
        }
      }
    }

    // Add bombs and rocket at the end
    var minBomb = (targetType === 'bomb') ? targetRank : 0;
    var powerPlays = findBombsAndRocket(groups, minBomb);
    for (var p = 0; p < powerPlays.length; p++) {
      addHint(powerPlays[p]);
    }

    return hints;
  }

  var Rules = {
    SUITS: SUITS,
    RANK_LABELS: RANK_LABELS,
    TYPE_LABELS: TYPE_LABELS,
    createDeck: createDeck,
    sortCards: sortCards,
    analyzeHand: analyzeHand,
    canBeat: canBeat,
    findHints: findHints
  };

  if (typeof window !== 'undefined') {
    window.DDZ = window.DDZ || {};
    window.DDZ.Rules = Rules;
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Rules;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);

'use strict';

var assert = require('assert');
var path = require('path');

var Rules = require(path.join(__dirname, '..', 'js', 'rules.js'));
var AI = require(path.join(__dirname, '..', 'js', 'ai.js'));
var Game = require(path.join(__dirname, '..', 'js', 'game.js'));

var passed = 0;
var failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  PASS: ' + name);
  } catch (err) {
    failed++;
    console.error('  FAIL: ' + name);
    console.error('    ' + (err && err.stack ? err.stack : err));
  }
}

// Helper to build cards quickly from rank list e.g. makeCards([3,3,4,4,5,5])
var SUIT_POOL = ['♠', '♥', '♣', '♦'];
function makeCards(ranks) {
  var counts = Object.create(null);
  return ranks.map(function (r) {
    if (r === 16) {
      return { id: 'JOKER-16', rank: 16, suit: 'JOKER', label: '小王', color: 'black' };
    }
    if (r === 17) {
      return { id: 'JOKER-17', rank: 17, suit: 'JOKER', label: '大王', color: 'red' };
    }
    var idx = counts[r] || 0;
    counts[r] = idx + 1;
    var suit = SUIT_POOL[idx % 4];
    var color = (suit === '♥' || suit === '♦') ? 'red' : 'black';
    return {
      id: suit + '-' + r,
      rank: r,
      suit: suit,
      label: Rules.RANK_LABELS[r],
      color: color
    };
  });
}

console.log('=== Dou Dizhu Engine Test Suite ===\n');

// 1. Deck & Sorting
test('createDeck produces 54 unique valid cards with exact contract fields', function () {
  var deck = Rules.createDeck();
  assert.strictEqual(deck.length, 54);
  var ids = new Set();
  for (var i = 0; i < deck.length; i++) {
    var c = deck[i];
    assert.strictEqual(typeof c.id, 'string');
    assert.strictEqual(typeof c.rank, 'number');
    assert.ok(['♠', '♥', '♣', '♦', 'JOKER'].indexOf(c.suit) !== -1);
    assert.strictEqual(typeof c.label, 'string');
    assert.ok(c.color === 'red' || c.color === 'black');
    assert.ok(!ids.has(c.id), 'Duplicate card id: ' + c.id);
    ids.add(c.id);
  }
  var smallJoker = deck.find(function (c) { return c.rank === 16; });
  var bigJoker = deck.find(function (c) { return c.rank === 17; });
  assert.deepStrictEqual(smallJoker, { id: 'JOKER-16', rank: 16, suit: 'JOKER', label: '小王', color: 'black' });
  assert.deepStrictEqual(bigJoker, { id: 'JOKER-17', rank: 17, suit: 'JOKER', label: '大王', color: 'red' });
});

test('sortCards sorts descending by rank then suit ♠>♥>♣>♦ without mutating input', function () {
  var deck = Rules.createDeck();
  var sample = [
    deck.find(function (c) { return c.id === '♦-14'; }),
    deck.find(function (c) { return c.id === '♠-14'; }),
    deck.find(function (c) { return c.id === '♣-14'; }),
    deck.find(function (c) { return c.id === '♥-14'; }),
    deck.find(function (c) { return c.id === 'JOKER-16'; }),
    deck.find(function (c) { return c.id === 'JOKER-17'; }),
    deck.find(function (c) { return c.id === '♠-3'; }),
    deck.find(function (c) { return c.id === '♦-15'; })
  ];
  var originalOrder = sample.map(function (c) { return c.id; });
  var sorted = Rules.sortCards(sample);
  assert.deepStrictEqual(sample.map(function (c) { return c.id; }), originalOrder, 'Input mutated');
  assert.deepStrictEqual(
    sorted.map(function (c) { return c.id; }),
    ['JOKER-17', 'JOKER-16', '♦-15', '♠-14', '♥-14', '♣-14', '♦-14', '♠-3']
  );
});

// 2. All 14 hand types
test('analyzeHand identifies all 14 valid Dou Dizhu hand types', function () {
  var cases = [
    { ranks: [7], type: 'single', rank: 7, length: 1, label: '单张' },
    { ranks: [15, 15], type: 'pair', rank: 15, length: 2, label: '对子' },
    { ranks: [9, 9, 9], type: 'triple', rank: 9, length: 3, label: '三张' },
    { ranks: [8, 8, 8, 3], type: 'triple_one', rank: 8, length: 4, label: '三带一' },
    { ranks: [10, 10, 10, 4, 4], type: 'triple_two', rank: 10, length: 5, label: '三带二' },
    { ranks: [3, 4, 5, 6, 7], type: 'straight', rank: 7, length: 5, label: '顺子' },
    { ranks: [10, 11, 12, 13, 14], type: 'straight', rank: 14, length: 5, label: '顺子' },
    { ranks: [3, 3, 4, 4, 5, 5], type: 'double_straight', rank: 5, length: 6, label: '连对' },
    { ranks: [6, 6, 6, 7, 7, 7], type: 'airplane', rank: 7, length: 6, label: '飞机' },
    { ranks: [5, 5, 5, 6, 6, 6, 3, 9], type: 'airplane_wings_single', rank: 6, length: 8, label: '飞机带翅膀' },
    { ranks: [5, 5, 5, 6, 6, 6, 4, 4, 9, 9], type: 'airplane_wings_pair', rank: 6, length: 10, label: '飞机带翅膀' },
    { ranks: [11, 11, 11, 11, 3, 5], type: 'four_two_single', rank: 11, length: 6, label: '四带二' },
    { ranks: [12, 12, 12, 12, 3, 3, 5, 5], type: 'four_two_pair', rank: 12, length: 8, label: '四带二' },
    { ranks: [14, 14, 14, 14], type: 'bomb', rank: 14, length: 4, label: '炸弹' },
    { ranks: [16, 17], type: 'rocket', rank: 17, length: 2, label: '王炸' }
  ];

  for (var i = 0; i < cases.length; i++) {
    var tc = cases[i];
    var res = Rules.analyzeHand(makeCards(tc.ranks));
    assert.ok(res, 'Expected valid combo for ' + tc.type);
    assert.strictEqual(res.type, tc.type, 'Wrong type for ' + JSON.stringify(tc.ranks));
    assert.strictEqual(res.rank, tc.rank, 'Wrong rank for ' + tc.type);
    assert.strictEqual(res.length, tc.length, 'Wrong length for ' + tc.type);
    assert.strictEqual(res.label, tc.label, 'Wrong label for ' + tc.type);
    assert.strictEqual(res.cards.length, tc.length);
  }
});

// 3. Edge cases & invalid hands
test('analyzeHand rejects invalid hands including 2/joker in straights/double_straights/airplanes', function () {
  var invalidCases = [
    [],
    [3, 4],                         // 2 different cards
    [3, 3, 4],                      // pair + single
    [3, 4, 5, 6],                   // straight too short (4)
    [11, 12, 13, 14, 15],           // straight with 2
    [12, 13, 14, 15, 16],           // straight with 2 & joker
    [3, 3, 4, 4],                   // double straight too short (2 pairs)
    [13, 13, 14, 14, 15, 15],       // double straight with 2
    [14, 14, 14, 15, 15, 15],       // airplane with 2
    [14, 14, 14, 15, 15, 15, 3, 4], // airplane_wings_single with 2
    [14, 14, 14, 15, 15, 15, 3, 3, 4, 4], // airplane_wings_pair with 2
    [5, 5, 5, 3, 4],                // triple + 2 non-paired singles
    [5, 5, 5, 7, 7, 7],             // non-consecutive triples
    [5, 5, 5, 6, 6, 6, 3, 4, 7],    // 9 cards invalid airplane wings
    [5, 5, 5, 6, 6, 6, 3, 3, 4, 5], // airplane wings pair with non-pair wing
    [8, 8, 8, 8, 3],                // 4 + 1
    [8, 8, 8, 8, 3, 3, 4, 5]        // 4 + pair + two non-paired singles
  ];

  for (var i = 0; i < invalidCases.length; i++) {
    var res = Rules.analyzeHand(makeCards(invalidCases[i]));
    assert.strictEqual(res, null, 'Expected null for invalid hand: ' + JSON.stringify(invalidCases[i]));
  }
});

test('airplane_wings_single edge cases: pair as single wings & 3-triple airplane with 4th card wing', function () {
  // 333444 + 55 (pair counts as 2 single wings)
  var c1 = Rules.analyzeHand(makeCards([3, 3, 3, 4, 4, 4, 5, 5]));
  assert.ok(c1);
  assert.strictEqual(c1.type, 'airplane_wings_single');
  assert.strictEqual(c1.rank, 4);

  // 333444555 + 888 (triple counts as 3 single wings)
  var c2 = Rules.analyzeHand(makeCards([3, 3, 3, 4, 4, 4, 5, 5, 5, 8, 8, 8]));
  assert.ok(c2);
  assert.strictEqual(c2.type, 'airplane_wings_single');
  assert.strictEqual(c2.rank, 5);

  // 4 consecutive triples beating 3-triple airplane_wings_single
  var prev = Rules.analyzeHand(makeCards([3, 3, 3, 4, 4, 4, 5, 5, 5, 9, 10, 11]));
  var fourTriples = makeCards([6, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9]);
  assert.strictEqual(Rules.canBeat(fourTriples, prev), true);
});

test('four_two_single and four_two_pair edge cases', function () {
  // four_two_single with a pair as the 2 single kickers
  var f1 = Rules.analyzeHand(makeCards([9, 9, 9, 9, 3, 3]));
  assert.ok(f1);
  assert.strictEqual(f1.type, 'four_two_single');
  assert.strictEqual(f1.rank, 9);

  // four_two_pair beating smaller four_two_pair
  var f2Low = Rules.analyzeHand(makeCards([6, 6, 6, 6, 3, 3, 4, 4]));
  var f2High = makeCards([10, 10, 10, 10, 5, 5, 7, 7]);
  assert.strictEqual(Rules.canBeat(f2High, f2Low), true);
  assert.strictEqual(Rules.canBeat(makeCards([5, 5, 5, 5, 13, 13, 14, 14]), f2Low), false);
});

test('canBeat: normal comparisons, bomb beating anything, rocket beating bomb, nothing beating rocket', function () {
  var single5 = Rules.analyzeHand(makeCards([5]));
  var straight7 = Rules.analyzeHand(makeCards([3, 4, 5, 6, 7]));
  var bomb4 = Rules.analyzeHand(makeCards([4, 4, 4, 4]));
  var bomb9 = Rules.analyzeHand(makeCards([9, 9, 9, 9]));
  var rocket = Rules.analyzeHand(makeCards([16, 17]));

  // Free lead
  assert.strictEqual(Rules.canBeat(makeCards([3]), null), true);
  assert.strictEqual(Rules.canBeat(makeCards([3, 4]), null), false);

  // Same type & length
  assert.strictEqual(Rules.canBeat(makeCards([6]), single5), true);
  assert.strictEqual(Rules.canBeat(makeCards([5]), single5), false);
  assert.strictEqual(Rules.canBeat(makeCards([6, 6]), single5), false);

  // Straight length must match
  assert.strictEqual(Rules.canBeat(makeCards([4, 5, 6, 7, 8]), straight7), true);
  assert.strictEqual(Rules.canBeat(makeCards([4, 5, 6, 7, 8, 9]), straight7), false);

  // Bomb beats any non-bomb
  assert.strictEqual(Rules.canBeat(makeCards([4, 4, 4, 4]), single5), true);
  assert.strictEqual(Rules.canBeat(makeCards([4, 4, 4, 4]), straight7), true);
  assert.strictEqual(Rules.canBeat(makeCards([17]), bomb4), false);

  // Higher bomb beats lower bomb
  assert.strictEqual(Rules.canBeat(makeCards([9, 9, 9, 9]), bomb4), true);
  assert.strictEqual(Rules.canBeat(makeCards([4, 4, 4, 4]), bomb9), false);

  // Rocket beats bomb and everything; nothing beats rocket
  assert.strictEqual(Rules.canBeat(makeCards([16, 17]), bomb9), true);
  assert.strictEqual(Rules.canBeat(makeCards([15, 15, 15, 15]), rocket), false);
  assert.strictEqual(Rules.canBeat(makeCards([17]), rocket), false);
});

// 4. findHints
test('findHints returns legal ordered plays with bombs & rocket last', function () {
  var hand = makeCards([3, 4, 5, 6, 7, 8, 8, 9, 9, 9, 12, 12, 12, 12, 15, 16, 17]);

  // Free lead hints
  var freeHints = Rules.findHints(hand, null);
  assert.ok(freeHints.length > 0);
  for (var i = 0; i < freeHints.length; i++) {
    assert.strictEqual(Rules.canBeat(freeHints[i], null), true);
  }
  var lastFree = Rules.analyzeHand(freeHints[freeHints.length - 1]);
  assert.strictEqual(lastFree.type, 'rocket', 'Rocket should be last hint');
  var secondLastFree = Rules.analyzeHand(freeHints[freeHints.length - 2]);
  assert.strictEqual(secondLastFree.type, 'bomb', 'Bomb should precede rocket');

  // Follow single 5
  var followSingle = Rules.findHints(hand, Rules.analyzeHand(makeCards([5])));
  assert.ok(followSingle.length > 0);
  // First hint should be natural single 6 (not breaking pair 88 or bomb 12s!)
  assert.strictEqual(followSingle[0].length, 1);
  assert.strictEqual(followSingle[0][0].rank, 6);
  // Last two should be bomb and rocket
  assert.strictEqual(Rules.analyzeHand(followSingle[followSingle.length - 2]).type, 'bomb');
  assert.strictEqual(Rules.analyzeHand(followSingle[followSingle.length - 1]).type, 'rocket');

  // Follow triple_one
  var followT1 = Rules.findHints(hand, Rules.analyzeHand(makeCards([7, 7, 7, 3])));
  assert.ok(followT1.length >= 3); // 999+3, bomb 12s, rocket
  assert.strictEqual(Rules.analyzeHand(followT1[0]).type, 'triple_one');
  assert.strictEqual(Rules.analyzeHand(followT1[0]).rank, 9);

  // Follow rocket -> empty
  var followRocket = Rules.findHints(hand, Rules.analyzeHand(makeCards([16, 17])));
  assert.deepStrictEqual(followRocket, []);
});

// 5. AI bidding & play legality
test('AI.decideBid always respects currentHighestBid and bids high on monster hands', function () {
  var monster = makeCards([17, 16, 15, 15, 15, 14, 14, 13, 13, 13, 13, 10, 10, 9, 8, 7, 6]);
  var weak = makeCards([3, 4, 5, 6, 8, 9, 10, 11, 12, 13, 3, 5, 7, 9, 11, 4, 8]);

  assert.strictEqual(AI.decideBid(monster, 0), 3);
  assert.strictEqual(AI.decideBid(monster, 2), 3);
  assert.strictEqual(AI.decideBid(monster, 3), 0);

  var weakBid = AI.decideBid(weak, 0);
  assert.ok(weakBid === 0 || (weakBid >= 1 && weakBid <= 3));
  assert.strictEqual(AI.decideBid(weak, 2), 0);
});

test('AI.choosePlay never passes on free lead and respects peasant teammate cooperation', function () {
  var hand = makeCards([3, 4, 5, 6, 7, 10, 10, 15]);
  var mockStateFree = {
    phase: 'playing',
    landlordSeat: 1,
    lastPlay: null,
    players: [
      { seat: 0, name: '你', isAI: false, role: 'peasant', hand: hand },
      { seat: 1, name: '青云居士', isAI: true, role: 'landlord', hand: makeCards([8, 9, 11, 12, 13]) },
      { seat: 2, name: '玉面书生', isAI: true, role: 'peasant', hand: makeCards([6, 7, 8, 9]) }
    ]
  };
  var leadPlay = AI.choosePlay(mockStateFree, 0);
  assert.ok(leadPlay.length > 0, 'Must never pass on free lead');
  assert.strictEqual(Rules.canBeat(leadPlay, null), true);

  // Peasant teammate (seat 2) played Q and only has 2 cards left -> seat 0 should pass and let teammate win!
  var mockStateCoop = {
    phase: 'playing',
    landlordSeat: 1,
    lastPlay: { seat: 2, combo: Rules.analyzeHand(makeCards([12])) },
    players: [
      { seat: 0, name: '你', isAI: false, role: 'peasant', hand: makeCards([14, 15, 3, 4, 5]) },
      { seat: 1, name: '青云居士', isAI: true, role: 'landlord', hand: makeCards([8, 9, 10, 11, 13]) },
      { seat: 2, name: '玉面书生', isAI: true, role: 'peasant', hand: makeCards([15, 16]) }
    ]
  };
  var coopPlay = AI.choosePlay(mockStateCoop, 0);
  assert.deepStrictEqual(coopPlay, [], 'Peasant should let teammate win when teammate has <= 3 cards');
});

// 6. Game state machine rules: redeal, spring/anti-spring, bombs, refillBeans
test('Game state machine handles all-pass redeal with exact message', function () {
  var g = Game.createInstance();
  var st = g.startNewRound();
  assert.strictEqual(st.phase, 'bidding');
  assert.strictEqual(st.bottomCards.length, 3);
  assert.strictEqual(st.bottomRevealed, false);
  assert.strictEqual(st.players[0].hand.length, 17);
  assert.strictEqual(st.players[1].hand.length, 17);
  assert.strictEqual(st.players[2].hand.length, 17);

  var s0 = st.currentTurn;
  var r1 = g.submitBid(s0, 0);
  assert.strictEqual(r1.ok, true);
  var r2 = g.submitBid((s0 + 1) % 3, 0);
  assert.strictEqual(r2.ok, true);
  var r3 = g.submitBid((s0 + 2) % 3, 0);
  assert.strictEqual(r3.ok, true);
  assert.strictEqual(r3.redealt, true);

  var after = g.getState();
  assert.strictEqual(after.phase, 'bidding');
  assert.strictEqual(after.message, '无人叫地主，已重新发牌');
  assert.strictEqual(after.bidHistory.length, 0);
  assert.strictEqual(after.highestBid, 0);
  assert.strictEqual(after.players[0].hand.length, 17);
});

test('Game state machine: bidding 3 finalizes landlord with 20 cards, rejects pass on free lead, refillBeans works', function () {
  var g = Game.createInstance();
  var st = g.startNewRound();
  var bidder = st.currentTurn;

  var res = g.submitBid(bidder, 3);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.decided, true);

  var playing = g.getState();
  assert.strictEqual(playing.phase, 'playing');
  assert.strictEqual(playing.landlordSeat, bidder);
  assert.strictEqual(playing.bottomRevealed, true);
  assert.strictEqual(playing.players[bidder].role, 'landlord');
  assert.strictEqual(playing.players[bidder].hand.length, 20);
  assert.strictEqual(playing.players[(bidder + 1) % 3].role, 'peasant');
  assert.strictEqual(playing.players[(bidder + 2) % 3].role, 'peasant');

  // Cannot pass on free lead
  var badPass = g.passTurn(bidder);
  assert.strictEqual(badPass.ok, false);

  // Refill beans returns >= 3000
  assert.ok(g.refillBeans() >= 3000);
});

test('Game detects 春天 (Spring) and doubles multiplier when peasants never play', function () {
  var g = Game.createInstance();
  var st = g.startNewRound();
  var landlord = st.currentTurn;
  assert.strictEqual(g.submitBid(landlord, 3).ok, true);

  // Landlord plays 1 single card each turn; both peasants always pass
  while (g.getState().phase === 'playing') {
    var cur = g.getState();
    var seat = cur.currentTurn;
    if (seat === landlord) {
      var card = cur.players[landlord].hand[cur.players[landlord].hand.length - 1];
      assert.strictEqual(g.playCards(landlord, [card.id]).ok, true);
    } else {
      assert.strictEqual(g.passTurn(seat).ok, true);
    }
  }

  var end = g.getState();
  assert.strictEqual(end.phase, 'ended');
  assert.strictEqual(end.winnerRole, 'landlord');
  assert.strictEqual(end.isSpring, true);
  assert.strictEqual(end.multiplier, 2);
});

test('Game detects 反春天 (Anti-Spring) when landlord plays only 1 turn and peasants win', function () {
  var g = Game.createInstance();
  // Find a deal where seat after landlord can beat landlord's lowest card
  var tested = false;
  for (var attempt = 0; attempt < 10 && !tested; attempt++) {
    var st = g.startNewRound();
    var landlord = st.currentTurn;
    g.submitBid(landlord, 3);
    var cur = g.getState();
    var p1 = (landlord + 1) % 3;
    var p2 = (landlord + 2) % 3;

    // Landlord leads lowest card
    var lowestLandlord = cur.players[landlord].hand[cur.players[landlord].hand.length - 1];
    // Find a peasant card strictly higher than lowestLandlord
    var beater = cur.players[p1].hand.find(function (c) { return c.rank > lowestLandlord.rank; });
    if (!beater) continue;

    assert.strictEqual(g.playCards(landlord, [lowestLandlord.id]).ok, true);
    assert.strictEqual(g.playCards(p1, [beater.id]).ok, true);

    // From now on, p2 and landlord always pass; p1 plays 1 card at a time to win
    while (g.getState().phase === 'playing') {
      var s = g.getState();
      if (s.currentTurn === p1) {
        var c = s.players[p1].hand[s.players[p1].hand.length - 1];
        assert.strictEqual(g.playCards(p1, [c.id]).ok, true);
      } else {
        assert.strictEqual(g.passTurn(s.currentTurn).ok, true);
      }
    }

    var end = g.getState();
    assert.strictEqual(end.phase, 'ended');
    assert.strictEqual(end.winnerRole, 'peasant');
    assert.strictEqual(end.isSpring, true);
    assert.strictEqual(end.multiplier, 2);
    tested = true;
  }
  assert.strictEqual(tested, true, 'Should complete anti-spring scenario');
});

test('Browser <script defer> global window.DDZ mode works without module/require', function () {
  var fs = require('fs');
  var vm = require('vm');
  var sandbox = { window: {}, console: console, Math: Math, Object: Object, Array: Array, Number: Number, JSON: JSON, Error: Error };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);

  var files = ['rules.js', 'ai.js', 'game.js'];
  for (var i = 0; i < files.length; i++) {
    var code = fs.readFileSync(path.join(__dirname, '..', 'js', files[i]), 'utf8');
    vm.runInContext(code, sandbox, { filename: files[i] });
  }

  assert.ok(sandbox.window.DDZ && sandbox.window.DDZ.Rules && sandbox.window.DDZ.AI && sandbox.window.DDZ.Game);
  var s = sandbox.window.DDZ.Game.startNewRound();
  assert.strictEqual(s.phase, 'bidding');
  assert.strictEqual(s.players[0].hand.length, 17);
  // Test stepAI on human seat skips safely, and forceAI works
  var skip = sandbox.window.DDZ.Game.stepAI();
  if (s.currentTurn === 0) {
    assert.strictEqual(skip.skipped, true);
  }
  var forced = sandbox.window.DDZ.Game.stepAI(true);
  assert.strictEqual(forced.ok, true);
});

// 7. Full 20 AI-vs-AI simulated games to completion with zero illegal moves
test('20 full simulated AI-vs-AI games complete cleanly with zero illegal moves', function () {
  var g = Game.createInstance();
  var totalTurns = 0;
  var totalBombs = 0;
  var landlordWins = 0;
  var peasantWins = 0;
  var springCount = 0;

  for (var gameIdx = 0; gameIdx < 20; gameIdx++) {
    g.startNewRound();
    var steps = 0;
    var maxSteps = 400;

    while (g.getState().phase !== 'ended') {
      steps++;
      assert.ok(steps < maxSteps, 'Game #' + (gameIdx + 1) + ' exceeded maxSteps (' + maxSteps + ')');

      var before = g.getState();
      var turn = before.currentTurn;

      // Verify card conservation invariant during playing phase
      if (before.phase === 'playing') {
        var cardCount = before.players[0].hand.length + before.players[1].hand.length + before.players[2].hand.length;
        assert.ok(cardCount > 0 && cardCount <= 54, 'Invalid card count: ' + cardCount);
      }

      if (before.phase === 'bidding') {
        var bid = AI.decideBid(before.players[turn].hand, before.highestBid);
        assert.ok(bid === 0 || (bid > before.highestBid && bid <= 3), 'Illegal AI bid: ' + bid);
        var bidRes = g.submitBid(turn, bid);
        assert.strictEqual(bidRes.ok, true, 'submitBid failed: ' + bidRes.error);
      } else if (before.phase === 'playing') {
        var chosen = AI.choosePlay(before, turn);
        var isFreeLead = !before.lastPlay || before.lastPlay.seat === turn;
        if (isFreeLead) {
          assert.ok(chosen.length > 0, 'AI passed on free lead in game #' + (gameIdx + 1));
        }
        if (chosen.length > 0) {
          var lastCombo = isFreeLead ? null : before.lastPlay.combo;
          assert.strictEqual(Rules.canBeat(chosen, lastCombo), true, 'AI chose illegal beating play');
          var playRes = g.playCards(turn, chosen.map(function (c) { return c.id; }));
          assert.strictEqual(playRes.ok, true, 'playCards rejected AI play: ' + playRes.error);
        } else {
          var passRes = g.passTurn(turn);
          assert.strictEqual(passRes.ok, true, 'passTurn rejected AI pass: ' + passRes.error);
        }
      }
      totalTurns++;
    }

    var endState = g.getState();
    assert.strictEqual(endState.phase, 'ended');
    assert.ok(endState.winnerRole === 'landlord' || endState.winnerRole === 'peasant');
    assert.ok(
      endState.players.some(function (p) { return p.hand.length === 0; }),
      'Winner must have 0 cards'
    );
    assert.ok(endState.baseScore > 0);
    assert.ok(endState.multiplier >= 1);
    assert.strictEqual(typeof endState.lastRoundDelta, 'number');
    assert.ok(endState.lastRoundDelta !== 0);

    totalBombs += endState.bombCount;
    if (endState.winnerRole === 'landlord') landlordWins++;
    else peasantWins++;
    if (endState.isSpring) springCount++;
  }

  console.log(
    '    Simulated 20 games: totalSteps=' + totalTurns +
    ', landlordWins=' + landlordWins +
    ', peasantWins=' + peasantWins +
    ', bombs=' + totalBombs +
    ', springs=' + springCount
  );
});

console.log('\nSummary: ' + passed + ' passed, ' + failed + ' failed.');
if (failed > 0) {
  process.exit(1);
}

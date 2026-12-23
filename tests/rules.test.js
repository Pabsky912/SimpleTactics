// Rules and AI tests. Run with: node tests/rules.test.js
'use strict';
const assert = require('assert');
const R = require('../www/rules.js');
const AI = require('../www/ai.js');
const T = require('../www/tutorial.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    console.error('FAIL', name);
    throw e;
  }
}
const at = (r, c) => R.idx(r, c);
function board(pieces, side) {
  const s = R.newGame(side || 0);
  s.op = R.ORDERS_PER_TURN;
  let id = 1;
  for (const [type, owner, r, c] of pieces) s.cells[at(r, c)] = { id: id++, type, side: owner };
  s.nextId = id;
  return s;
}

test('map is identical for both sides (rotated 180 degrees)', () => {
  for (let r = 0; r < R.ROWS; r++) {
    for (let c = 0; c < R.COLS; c++) assert.strictEqual(R.MAP[r][c], R.MAP[R.ROWS - 1 - r][R.COLS - 1 - c]);
  }
});

test('deployment only in your own two columns, never twice on a tile', () => {
  const s = R.newGame(0);
  assert.ok(R.placePiece(s, 0, 'inf', at(0, 0)));
  assert.ok(!R.placePiece(s, 0, 'inf', at(0, 0)));
  assert.ok(!R.placePiece(s, 0, 'inf', at(0, 2)));
  assert.ok(R.placePiece(s, 1, 'inf', at(0, 9)));
});

test('random placement fills the whole army', () => {
  const s = R.newGame(0);
  assert.ok(R.randomPlace(s, 0, R.ARMY, R.makeRng(1)));
  assert.strictEqual(R.piecesOf(s, 0).length, R.ARMY.length);
});

test('infantry vs infantry in the open bounces; one supporter wins it', () => {
  // (2,5), (2,6) and (1,6) are open ground
  let s = board([['inf', 0, 2, 5], ['inf', 1, 2, 6]]);
  assert.strictEqual(R.combat(s, at(2, 5), at(2, 6)).win, false);
  s = board([['inf', 0, 2, 5], ['inf', 0, 1, 6], ['inf', 1, 2, 6]]);
  const c = R.combat(s, at(2, 5), at(2, 6));
  assert.strictEqual(c.att, 3);
  assert.strictEqual(c.def, 1); // flanked on two straight sides
  assert.ok(c.win);
});

test('forest gives infantry +1 defense and tanks -1 attack', () => {
  // (2,3) is forest
  assert.strictEqual(R.terrainAt(at(2, 3)), 'F');
  const s = board([['tank', 0, 2, 1], ['inf', 1, 2, 3]]);
  const c = R.combat(s, at(2, 1), at(2, 3));
  assert.strictEqual(c.att, 2);
  assert.strictEqual(c.def, 3);
  assert.ok(!c.win);
});

test('tank charge stops when it enters a forest and cannot cross the river', () => {
  const s = board([['tank', 0, 2, 1]]);
  const { moves } = R.reach(s, at(2, 1));
  assert.ok(moves.includes(at(2, 2)) && moves.includes(at(2, 3)));
  assert.ok(!moves.includes(at(2, 4)));
  const s2 = board([['tank', 0, 0, 3]]);
  assert.ok(!R.reach(s2, at(0, 3)).moves.includes(at(0, 4))); // river
  const s3 = board([['tank', 0, 1, 3]]);
  assert.ok(R.reach(s3, at(1, 3)).moves.includes(at(1, 5))); // bridge
});

test('only infantry may wade into the river, at -1 defense', () => {
  const s = board([['inf', 0, 0, 3], ['cav', 0, 2, 2]]);
  assert.ok(R.reach(s, at(0, 3)).moves.includes(at(0, 4)));
  const s2 = board([['inf', 1, 0, 4]]);
  assert.strictEqual(R.defenseParts(s2, at(0, 4)).reduce((n, p) => n + p.value, 0), 1);
});

test('artillery fires 2-3 tiles over blockers but not at adjacent targets, and stays put', () => {
  let s = board([['art', 0, 2, 0], ['inf', 0, 2, 1], ['inf', 1, 2, 2], ['cav', 1, 2, 1 + 2]]);
  const { attacks } = R.reach(s, at(2, 0));
  assert.ok(attacks.includes(at(2, 2)) && attacks.includes(at(2, 3)));
  s = board([['art', 0, 2, 0], ['inf', 1, 2, 1]]);
  assert.ok(!R.reach(s, at(2, 0)).attacks.includes(at(2, 1)));
  s = board([['art', 0, 2, 0], ['cav', 1, 2, 2]]);
  const n = R.apply(s, { kind: 'attack', from: at(2, 0), to: at(2, 2) });
  assert.ok(n && n.cells[at(2, 0)].type === 'art' && n.cells[at(2, 2)] === null);
});

test('cavalry jumps like a knight and captures the flag to win', () => {
  const s = board([['cav', 0, 1, 8], ['flag', 1, 3, 9]]);
  const n = R.apply(s, { kind: 'attack', from: at(1, 8), to: at(3, 9) });
  assert.ok(n);
  assert.strictEqual(n.winner, 0);
  assert.strictEqual(n.reason, 'flag');
});

test('losing attacks are not legal', () => {
  const s = board([['inf', 0, 2, 5], ['inf', 1, 2, 6]]);
  assert.strictEqual(R.apply(s, { kind: 'attack', from: at(2, 5), to: at(2, 6) }), null);
});

test('order points: each unit acts once, costs come out of 3 orders', () => {
  let s = board([['tank', 0, 4, 1], ['inf', 0, 0, 0], ['cav', 0, 5, 0]]);
  s = R.apply(s, { kind: 'move', from: at(4, 1), to: at(4, 2) });
  assert.strictEqual(s.op, 1);
  assert.strictEqual(R.apply(s, { kind: 'move', from: at(4, 2), to: at(4, 3) }), null); // already acted
  s = R.apply(s, { kind: 'move', from: at(0, 0), to: at(1, 0) });
  assert.strictEqual(s.op, 0);
  assert.strictEqual(R.legalActions(s).length, 0);
  s = R.endTurn(s);
  assert.strictEqual(s.side, 1);
  assert.strictEqual(s.op, 3);
});

test('first turn has 2 orders; turn limit decides on material', () => {
  let s = R.newGame(0);
  assert.strictEqual(s.op, R.FIRST_TURN_ORDERS);
  s = board([['tank', 0, 0, 0], ['inf', 1, 5, 9]]);
  s.turn = R.MAX_TURNS - 1;
  s = R.endTurn(s);
  assert.strictEqual(s.winner, 0);
  assert.strictEqual(s.reason, 'turns');
});

test('running out of time loses', () => {
  const s = R.timeout(R.newGame(0), 0);
  assert.strictEqual(s.winner, 1);
});

test('computer always plays legal turns and finishes games', () => {
  for (const level of ['easy', 'normal', 'hard']) {
    const rng = R.makeRng(42);
    let s = R.newGame(0);
    AI.placeArmy(s, 0, rng);
    AI.placeArmy(s, 1, rng);
    assert.strictEqual(R.piecesOf(s, 0).length, R.ARMY.length);
    while (s.winner === null) {
      for (const a of AI.planTurn(s, level, rng).seq) {
        const n = R.apply(s, a);
        assert.ok(n, 'illegal action from ' + level);
        s = n;
      }
      if (s.winner === null) s = R.endTurn(s);
    }
  }
});

test('computer takes a free flag capture', () => {
  const s = board([['cav', 0, 1, 8], ['flag', 1, 3, 9], ['flag', 0, 0, 0]]);
  const plan = AI.planTurn(s, 'easy', R.makeRng(3));
  let n = s;
  for (const a of plan.seq) n = R.apply(n, a);
  assert.strictEqual(n.winner, 0);
});

test('every tutorial lesson starts unsolved and its solution wins it', () => {
  T.LESSONS.forEach((L, k) => {
    let { state, targets } = T.build(k);
    assert.ok(!T.goalMet(k, state, targets), 'lesson ' + k + ' is already solved at the start');
    for (const a of T.solutionActions(k)) {
      const n = R.apply(state, a);
      assert.ok(n, 'lesson ' + k + ': illegal solution step ' + JSON.stringify(a));
      state = n;
    }
    assert.ok(T.goalMet(k, state, targets), 'lesson ' + k + ' (' + L.title + ') solution does not reach the goal');
  });
});

test('tutorial lessons teach what they claim', () => {
  // infantry: the lone attack bounces before support arrives
  let { state } = T.build(0);
  assert.ok(!R.combat(state, R.idx(2, 6), R.idx(2, 7)).win);
  // tank: the infantry in the town cannot be beaten by the tank
  ({ state } = T.build(1));
  assert.ok(R.reach(state, R.idx(2, 6)).attacks.includes(R.idx(0, 6)));
  assert.ok(!R.combat(state, R.idx(2, 6), R.idx(0, 6)).win);
  // flag: the flag starts in danger
  ({ state } = T.build(4));
  assert.ok(AI.flagInDanger(AI.asTurnOf(state, 1), R.findFlag(state, 0), false));
});

console.log('All ' + passed + ' tests passed.');

/*
 * SimpleTactics rules engine.
 * Pure logic, no DOM: used by the game UI, the computer opponent and the tests.
 * Everything is deterministic: there are no dice anywhere.
 */
(function (root) {
  'use strict';

  const ROWS = 6;
  const COLS = 10;
  const ORDERS_PER_TURN = 3;
  const FIRST_TURN_ORDERS = 2; // the side that moves first gets one order less on turn 1
  const MAX_TURNS = 40;        // 20 turns each, then the game is decided on material
  const CLOCK_MS = 90 * 1000;
  const PREP_MS = 30 * 1000;

  // Ardennes map. Only the top half is written down; the bottom half is the
  // top half rotated 180 degrees, so both sides get exactly the same ground.
  //   .  open ground    F  forest    T  town    ~  river    =  bridge
  const MAP_TOP = [
    '.F..~.T.F.',
    '..T.=..F..',
    'F..F~....T',
  ];

  const TERRAIN = {
    '.': { name: 'Open ground' },
    F: { name: 'Forest' },
    T: { name: 'Town' },
    '~': { name: 'River' },
    '=': { name: 'Bridge' },
  };

  const UNITS = {
    flag: { name: 'Flag', att: 0, def: 1, cost: 1, value: 0, short: 'FLG' },
    inf: { name: 'Infantry', att: 2, def: 2, cost: 1, value: 2, short: 'INF' },
    tank: { name: 'Tank', att: 3, def: 2, cost: 2, value: 5, short: 'TNK' },
    cav: { name: 'Cavalry', att: 2, def: 1, cost: 1, value: 3, short: 'CAV' },
    art: { name: 'Artillery', att: 3, def: 1, cost: 2, value: 4, short: 'ART' },
  };

  const UNIT_HELP = {
    flag: 'Moves 1 tile in any direction, like a chess king. Cannot attack. Lose it and you lose the game.',
    inf: 'Moves 1 tile straight (no diagonals). +1 defense in forest or town. Only unit that can wade into rivers.',
    tank: 'Charges up to 3 tiles in a straight line and stops when it enters a forest. -1 attack against targets in forest or town. Crosses rivers only on bridges.',
    cav: 'Jumps in an L shape like a chess knight, over anything in between.',
    art: 'Moves 1 tile straight OR fires at a target 2-3 tiles away in a straight or diagonal line, over anything in between. Never both.',
  };

  const ARMY = ['flag', 'inf', 'inf', 'inf', 'inf', 'tank', 'tank', 'cav', 'cav', 'art'];
  const SIDES = [
    { name: 'Valdoria', short: 'Blue' },
    { name: 'Kessmark', short: 'Red' },
  ];

  const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  const ALL8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
  const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];

  function buildMap() {
    const m = [];
    for (let r = 0; r < ROWS; r++) m.push(new Array(COLS));
    for (let r = 0; r < ROWS / 2; r++) {
      for (let c = 0; c < COLS; c++) {
        const t = MAP_TOP[r][c];
        m[r][c] = t;
        m[ROWS - 1 - r][COLS - 1 - c] = t;
      }
    }
    return m;
  }
  const MAP = buildMap();

  const idx = (r, c) => r * COLS + c;
  const rowOf = (i) => Math.floor(i / COLS);
  const colOf = (i) => i % COLS;
  const onBoard = (r, c) => r >= 0 && r < ROWS && c >= 0 && c < COLS;
  const terrainAt = (i) => MAP[rowOf(i)][colOf(i)];

  /** Deployment zone: the two columns at each player's edge of the map. */
  function inDeployZone(side, i) {
    const c = colOf(i);
    return side === 0 ? c <= 1 : c >= COLS - 2;
  }

  /** Can a unit of this type stand on this terrain? */
  function canStand(type, terrain) {
    if (terrain === '~') return type === 'inf';
    return true;
  }

  function newGame(firstSide) {
    return {
      cells: new Array(ROWS * COLS).fill(null),
      side: firstSide || 0,
      firstSide: firstSide || 0,
      op: FIRST_TURN_ORDERS,
      acted: [],
      turn: 0,
      winner: null, // 0, 1 or 'draw'
      reason: null,
      nextId: 1,
      last: null,
    };
  }

  function clone(s) {
    return {
      cells: s.cells.slice(), // pieces are never mutated in place, so a shallow copy is enough
      side: s.side,
      firstSide: s.firstSide,
      op: s.op,
      acted: s.acted.slice(),
      turn: s.turn,
      winner: s.winner,
      reason: s.reason,
      nextId: s.nextId,
      last: s.last,
    };
  }

  function placePiece(s, side, type, i) {
    if (s.cells[i]) return false;
    if (!inDeployZone(side, i) || !canStand(type, terrainAt(i))) return false;
    s.cells[i] = { id: s.nextId++, type, side };
    return true;
  }

  function piecesOf(s, side) {
    const out = [];
    for (let i = 0; i < s.cells.length; i++) {
      const p = s.cells[i];
      if (p && p.side === side) out.push(i);
    }
    return out;
  }

  function findFlag(s, side) {
    for (let i = 0; i < s.cells.length; i++) {
      const p = s.cells[i];
      if (p && p.side === side && p.type === 'flag') return i;
    }
    return -1;
  }

  /** Defense of the piece standing on tile i, with the terrain modifier. */
  function defenseParts(s, i) {
    const p = s.cells[i];
    const parts = [{ label: UNITS[p.type].name, value: UNITS[p.type].def }];
    const t = terrainAt(i);
    if ((t === 'F' || t === 'T') && p.type === 'inf') {
      parts.push({ label: TERRAIN[t].name.toLowerCase(), value: 1 });
    }
    if (t === '~') parts.push({ label: 'in river', value: -1 });
    return parts;
  }

  /**
   * Full combat breakdown for the piece on `from` attacking the piece on `to`.
   * attack = base attack + 1 for every other friendly piece next to the target (flags don't help)
   * defense = base defense + terrain, -1 if the target is touched on 2+ straight sides by the attacker's pieces
   * The attacker wins only if attack is strictly higher than defense.
   */
  function combat(s, from, to) {
    const a = s.cells[from];
    const d = s.cells[to];
    const attParts = [{ label: UNITS[a.type].name, value: UNITS[a.type].att }];
    const tt = terrainAt(to);
    if (a.type === 'tank' && (tt === 'F' || tt === 'T')) {
      attParts.push({ label: 'tank into ' + TERRAIN[tt].name.toLowerCase(), value: -1 });
    }
    const tr = rowOf(to);
    const tc = colOf(to);
    let support = 0;
    for (const [dr, dc] of ALL8) {
      const r = tr + dr;
      const c = tc + dc;
      if (!onBoard(r, c)) continue;
      const j = idx(r, c);
      if (j === from) continue;
      const q = s.cells[j];
      if (q && q.side === a.side && q.type !== 'flag') support++;
    }
    if (support) attParts.push({ label: 'support', value: support });

    const defParts = defenseParts(s, to);
    let sides = 0;
    for (const [dr, dc] of ORTHO) {
      const r = tr + dr;
      const c = tc + dc;
      if (!onBoard(r, c)) continue;
      const q = s.cells[idx(r, c)];
      if (q && q.side === a.side && q.type !== 'flag') sides++;
    }
    if (sides >= 2) defParts.push({ label: 'flanked', value: -1 });

    const att = attParts.reduce((n, p) => n + p.value, 0);
    const def = Math.max(0, defParts.reduce((n, p) => n + p.value, 0));
    return { att, def, attParts, defParts, win: att > def };
  }

  /**
   * Every target a piece could reach this turn, ignoring order points.
   * Returns { moves: [tile], attacks: [tile] } where attacks are enemy tiles in reach,
   * whether or not the attack would win.
   */
  function reach(s, from) {
    const p = s.cells[from];
    const moves = [];
    const attacks = [];
    if (!p) return { moves, attacks };
    const r0 = rowOf(from);
    const c0 = colOf(from);
    const look = (r, c, canAttack) => {
      if (!onBoard(r, c)) return 'off';
      const j = idx(r, c);
      const q = s.cells[j];
      if (q) {
        if (q.side !== p.side && canAttack) attacks.push(j);
        return 'blocked';
      }
      if (!canStand(p.type, terrainAt(j))) return 'terrain';
      moves.push(j);
      return 'ok';
    };
    switch (p.type) {
      case 'flag':
        for (const [dr, dc] of ALL8) look(r0 + dr, c0 + dc, false);
        break;
      case 'inf':
        for (const [dr, dc] of ORTHO) look(r0 + dr, c0 + dc, true);
        break;
      case 'cav':
        for (const [dr, dc] of KNIGHT) look(r0 + dr, c0 + dc, true);
        break;
      case 'tank':
        for (const [dr, dc] of ORTHO) {
          for (let k = 1; k <= 3; k++) {
            const r = r0 + dr * k;
            const c = c0 + dc * k;
            const res = look(r, c, true);
            if (res !== 'ok') break;
            if (terrainAt(idx(r, c)) === 'F') break; // forests stop a charge
          }
        }
        break;
      case 'art':
        for (const [dr, dc] of ORTHO) look(r0 + dr, c0 + dc, false);
        for (const [dr, dc] of ALL8) {
          for (let k = 2; k <= 3; k++) {
            const r = r0 + dr * k;
            const c = c0 + dc * k;
            if (!onBoard(r, c)) break;
            const q = s.cells[idx(r, c)];
            if (q && q.side !== p.side) attacks.push(idx(r, c));
          }
        }
        break;
    }
    return { moves, attacks };
  }

  /** Can the side to move give an order to the piece on `from` right now? */
  function canOrder(s, from) {
    const p = s.cells[from];
    return !!p && s.winner === null && p.side === s.side &&
      s.acted.indexOf(p.id) < 0 && UNITS[p.type].cost <= s.op;
  }

  /** All legal actions for the side to move. Only winning attacks are legal. */
  function legalActions(s) {
    const out = [];
    if (s.winner !== null) return out;
    for (let i = 0; i < s.cells.length; i++) {
      if (!canOrder(s, i)) continue;
      const { moves, attacks } = reach(s, i);
      for (const to of attacks) {
        if (combat(s, i, to).win) out.push({ kind: 'attack', from: i, to });
      }
      for (const to of moves) out.push({ kind: 'move', from: i, to });
    }
    return out;
  }

  function isLegal(s, a) {
    if (!canOrder(s, a.from)) return false;
    const { moves, attacks } = reach(s, a.from);
    if (a.kind === 'move') return moves.indexOf(a.to) >= 0;
    if (a.kind === 'attack') return attacks.indexOf(a.to) >= 0 && combat(s, a.from, a.to).win;
    return false;
  }

  /** Apply an action and return the new state, or null if it is not legal. */
  function apply(s, a, trusted) {
    if (!trusted && !isLegal(s, a)) return null;
    const n = clone(s);
    const p = n.cells[a.from];
    n.op -= UNITS[p.type].cost;
    n.acted.push(p.id);
    if (a.kind === 'move') {
      n.cells[a.to] = p;
      n.cells[a.from] = null;
      n.last = { kind: 'move', from: a.from, to: a.to, piece: p };
    } else {
      const fight = combat(s, a.from, a.to);
      const victim = n.cells[a.to];
      n.cells[a.to] = null;
      let landed = a.from;
      if (p.type !== 'art' && canStand(p.type, terrainAt(a.to))) {
        n.cells[a.to] = p;
        n.cells[a.from] = null;
        landed = a.to;
      }
      n.last = { kind: 'attack', from: a.from, to: a.to, landed, piece: p, victim, fight };
      if (victim.type === 'flag') {
        n.winner = p.side;
        n.reason = 'flag';
      }
    }
    return n;
  }

  function material(s, side) {
    let v = 0;
    for (const p of s.cells) if (p && p.side === side) v += UNITS[p.type].value;
    return v;
  }

  /** Pass the turn to the other side. Ends the game on the turn limit. */
  function endTurn(s) {
    const n = clone(s);
    if (n.winner !== null) return n;
    n.turn++;
    n.side = 1 - n.side;
    n.op = ORDERS_PER_TURN;
    n.acted = [];
    n.last = null;
    if (n.turn >= MAX_TURNS) {
      const m0 = material(n, 0);
      const m1 = material(n, 1);
      n.winner = m0 === m1 ? 'draw' : (m0 > m1 ? 0 : 1);
      n.reason = 'turns';
    }
    return n;
  }

  function timeout(s, side) {
    const n = clone(s);
    n.winner = 1 - side;
    n.reason = 'time';
    return n;
  }

  /** Deterministic pseudo-random numbers, used only for auto-placement and the Easy computer. */
  function makeRng(seed) {
    let x = (seed >>> 0) || 0x9e3779b9;
    return function () {
      x ^= x << 13; x >>>= 0;
      x ^= x >>> 17;
      x ^= x << 5; x >>>= 0;
      return x / 4294967296;
    };
  }

  /** Fill the free deploy tiles of `side` with the given unit types at random. */
  function randomPlace(s, side, types, rng) {
    const free = [];
    for (let i = 0; i < s.cells.length; i++) {
      if (!s.cells[i] && inDeployZone(side, i)) free.push(i);
    }
    for (const type of types) {
      const ok = free.filter((i) => canStand(type, terrainAt(i)));
      if (!ok.length) return false;
      const pick = ok[Math.floor(rng() * ok.length)];
      placePiece(s, side, type, pick);
      free.splice(free.indexOf(pick), 1);
    }
    return true;
  }

  const api = {
    ROWS, COLS, ORDERS_PER_TURN, FIRST_TURN_ORDERS, MAX_TURNS, CLOCK_MS, PREP_MS,
    MAP, TERRAIN, UNITS, UNIT_HELP, ARMY, SIDES, ORTHO, ALL8, KNIGHT,
    idx, rowOf, colOf, onBoard, terrainAt, inDeployZone, canStand,
    newGame, clone, placePiece, piecesOf, findFlag, defenseParts, combat, reach,
    canOrder, legalActions, isLegal, apply, endTurn, timeout, material, makeRng, randomPlace,
  };

  root.Rules = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

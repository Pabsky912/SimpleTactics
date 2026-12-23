/*
 * SimpleTactics computer opponent.
 * Searches whole turns (up to 3 orders) with a beam search, scoring the board with
 * a hand-written evaluation. "Hard" also plays out the opponent's best reply.
 */
(function (root) {
  'use strict';
  const R = root.Rules || (typeof require !== 'undefined' ? require('./rules.js') : null);

  // Evaluation weights (tuned with computer-vs-computer games).
  const W = { advance: 0.15, near: 0.6, guard: 0.25, hang: 0.45, hang2: 0.15, press: 0.3 };

  const LEVELS = {
    easy: { beam: 1, deep: false, noise: 2.5, reply: 0 },
    normal: { beam: 5, deep: true, noise: 0.3, reply: 4, replyBeam: 2 },
    hard: { beam: 8, deep: true, noise: 0, reply: 12, replyBeam: 5 },
  };

  const dist = (a, b) => Math.max(Math.abs(R.rowOf(a) - R.rowOf(b)), Math.abs(R.colOf(a) - R.colOf(b)));

  /** The same board, but with `side` about to start a fresh turn. */
  function asTurnOf(s, side) {
    const n = R.clone(s);
    n.side = side;
    n.op = R.ORDERS_PER_TURN;
    n.acted = [];
    return n;
  }

  /** Can the side to move in `t` capture the piece on `target` with one action? */
  function canHit(t, target) {
    for (let i = 0; i < t.cells.length; i++) {
      if (!R.canOrder(t, i)) continue;
      const { attacks } = R.reach(t, i);
      if (attacks.indexOf(target) >= 0 && R.combat(t, i, target).win) return true;
    }
    return false;
  }

  /** Can the side to move in `t` capture the flag on `flag` this turn (one or two actions)? */
  function flagInDanger(t, flag, deep) {
    if (flag < 0) return false;
    if (canHit(t, flag)) return true;
    if (!deep) return false;
    for (const a of R.legalActions(t)) {
      if (dist(a.to, flag) > 3) continue; // only actions near the flag can set up a capture
      const n = R.apply(t, a, true);
      const f = R.findFlag(n, 1 - t.side);
      if (f < 0) return true;
      if (n.op > 0 && canHit(n, f)) return true;
    }
    return false;
  }

  function threatenedValues(t) {
    const vals = [];
    const seen = {};
    for (const a of R.legalActions(t)) {
      if (a.kind !== 'attack' || seen[a.to]) continue;
      seen[a.to] = 1;
      vals.push(R.UNITS[t.cells[a.to].type].value);
    }
    vals.sort((x, y) => y - x);
    return vals;
  }

  /**
   * Score a position from `me`'s point of view, at the moment `me` has just finished
   * giving orders (so the opponent is the next to act).
   */
  function evaluate(s, me, deep) {
    if (s.winner === me) return 1e6;
    if (s.winner === 1 - me) return -1e6;
    if (s.winner === 'draw') return 0;
    const opp = 1 - me;
    let score = R.material(s, me) - R.material(s, opp);
    const myFlag = R.findFlag(s, me);
    const oppFlag = R.findFlag(s, opp);

    const them = asTurnOf(s, opp);
    if (flagInDanger(them, myFlag, deep)) score -= 500;
    const lost = threatenedValues(them);
    if (lost.length) score -= W.hang * lost[0] + W.hang2 * (lost[1] || 0);

    const us = asTurnOf(s, me);
    const won = threatenedValues(us);
    if (won.length) score += W.press * won[0];
    if (oppFlag >= 0 && canHit(us, oppFlag)) score += 2;

    for (let i = 0; i < s.cells.length; i++) {
      const p = s.cells[i];
      if (!p || p.type === 'flag') continue;
      if (p.side === me) {
        if (oppFlag >= 0) {
          const d = dist(i, oppFlag);
          score += W.advance * (9 - d);
          if (d <= 2) score += W.near;
        }
        if (myFlag >= 0 && dist(i, myFlag) === 1) score += W.guard;
      } else {
        if (myFlag >= 0) {
          const d = dist(i, myFlag);
          score -= W.advance * (9 - d);
          if (d <= 2) score -= W.near;
        }
        if (oppFlag >= 0 && dist(i, oppFlag) === 1) score -= W.guard;
      }
    }
    const t1 = myFlag >= 0 ? R.terrainAt(myFlag) : '.';
    if (t1 === 'F' || t1 === 'T') score += 0.4;
    const t2 = oppFlag >= 0 ? R.terrainAt(oppFlag) : '.';
    if (t2 === 'F' || t2 === 'T') score -= 0.4;
    return score;
  }

  function key(s) {
    let k = '';
    for (let i = 0; i < s.cells.length; i++) {
      const p = s.cells[i];
      if (p) k += i + ':' + p.id + ',';
    }
    return k + '|' + s.op;
  }

  /**
   * Plan a whole turn for the side to move. Returns { seq: [actions], score, pool }.
   * `pool` holds the best distinct end-of-turn candidates (used by the Hard reply search).
   */
  function planTurn(s, level, rng) {
    const L = typeof level === 'string' ? LEVELS[level] : level;
    const me = s.side;
    const noise = () => (L.noise && rng ? (rng() - 0.5) * L.noise : 0);
    const startScore = evaluate(s, me, L.deep);
    let pool = [{ state: s, seq: [], score: startScore }];
    let beam = [{ state: s, seq: [] }];
    const seen = {};
    seen[key(s)] = 1;
    for (let depth = 0; depth < R.ORDERS_PER_TURN; depth++) {
      const next = [];
      for (const node of beam) {
        for (const a of R.legalActions(node.state)) {
          const ns = R.apply(node.state, a, true);
          const seq = node.seq.concat([a]);
          if (ns.winner === me) return { seq, score: 1e6, pool: [{ state: ns, seq, score: 1e6 }] };
          const k = key(ns);
          if (seen[k]) continue;
          seen[k] = 1;
          next.push({ state: ns, seq, score: evaluate(ns, me, L.deep) + noise() });
        }
      }
      if (!next.length) break;
      next.sort((x, y) => y.score - x.score);
      beam = next.slice(0, L.beam);
      pool = pool.concat(beam);
    }
    pool.sort((x, y) => y.score - x.score);
    let best = pool[0];

    if (L.reply) {
      const replyLevel = { beam: L.replyBeam || 3, deep: true, noise: 0, reply: 0 };
      let bestReply = -Infinity;
      for (const cand of pool.slice(0, L.reply)) {
        if (cand.state.winner === me) return { seq: cand.seq, score: 1e6, pool };
        const theirs = R.endTurn(cand.state);
        if (theirs.winner !== null) continue;
        const reply = planTurn(theirs, replyLevel, null);
        let after = theirs;
        for (const a of reply.seq) after = R.apply(after, a, true);
        const sc = -evaluate(after, 1 - me, true) + 0.3 * cand.score;
        if (sc > bestReply) {
          bestReply = sc;
          best = cand;
        }
      }
    }
    return { seq: best.seq, score: best.score, pool };
  }

  /** Choose a sensible deployment for `side` and place the whole army. */
  function placeArmy(s, side, rng) {
    const front = side === 0 ? 1 : R.COLS - 2;
    const back = side === 0 ? 0 : R.COLS - 1;
    const dir = side === 0 ? 1 : -1;
    let flagTile = -1;
    const order = ['flag', 'inf', 'inf', 'tank', 'tank', 'cav', 'cav', 'art', 'inf', 'inf'];
    for (const type of order) {
      let best = -1;
      let bestScore = -Infinity;
      for (let i = 0; i < s.cells.length; i++) {
        if (s.cells[i] || !R.inDeployZone(side, i) || !R.canStand(type, R.terrainAt(i))) continue;
        const r = R.rowOf(i);
        const c = R.colOf(i);
        const t = R.terrainAt(i);
        let sc = rng() * 1.5;
        if (type === 'flag') {
          if (c === back) sc += 2;
          if (t === 'F' || t === 'T') sc += 2;
        } else if (type === 'inf') {
          if (flagTile >= 0 && dist(i, flagTile) === 1) sc += 3;
          if (c === front) sc += 1;
        } else if (type === 'tank') {
          if (c === front) sc += 2;
          let open = 0;
          for (let k = 1; k <= 2; k++) {
            const t2 = R.terrainAt(R.idx(r, c + dir * k));
            if (t2 === '.' || t2 === '=') open++;
          }
          sc += open * 0.6;
        } else if (type === 'cav') {
          if (c === front) sc += 1.5;
        } else if (type === 'art') {
          if (c === back) sc += 2;
          if (r >= 1 && r <= 4) sc += 0.5;
          if (flagTile >= 0 && dist(i, flagTile) > 1) sc += 0.5;
        }
        if (sc > bestScore) {
          bestScore = sc;
          best = i;
        }
      }
      R.placePiece(s, side, type, best);
      if (type === 'flag') flagTile = best;
    }
  }

  const api = { W, LEVELS, evaluate, planTurn, placeArmy, flagInDanger, asTurnOf };
  root.AI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

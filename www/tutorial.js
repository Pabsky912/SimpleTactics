/*
 * SimpleTactics tutorial: one small hands-on lesson per unit, then terrain.
 * Each lesson is a fixed position where Blue has one turn to reach a goal.
 * The enemy never moves. `solution` is used by the tests to prove each lesson can be won.
 */
(function (root) {
  'use strict';
  const R = root.Rules || require('./rules.js');
  const AI = root.AI || require('./ai.js');

  // pieces: [type, side, row, col, isTarget]
  const LESSONS = [
    {
      unit: 'inf',
      title: 'Infantry',
      intro: 'Infantry moves <b>1 tile straight</b> (no diagonals) and attacks the same way. ATK 2 · DEF 2, and +1 DEF in a forest or town.',
      goalText: 'Destroy the red infantry.',
      hint: 'Alone it is 2 vs 2, which bounces. First move your other infantry so it touches the target: every friend touching it adds +1.',
      done: 'That is <b>support</b>: every friendly unit touching the target adds +1 attack. It is the key to every fight.',
      op: 3,
      pieces: [['inf', 0, 2, 6], ['inf', 0, 1, 5], ['inf', 1, 2, 7, true]],
      goal: { type: 'destroy' },
      solution: [['move', 1, 5, 1, 6], ['attack', 2, 6, 2, 7]],
    },
    {
      unit: 'tank',
      title: 'Tank',
      intro: 'Tanks <b>charge up to 3 tiles in a straight line</b> and hit hard: ATK 3. A charge stops when it enters a forest, and tanks get −1 ATK against units in forests or towns.',
      goalText: 'Destroy the infantry standing in the open.',
      hint: 'Charge right along the row. The infantry in the town is too tough for a tank on its own: tap it to see why.',
      done: 'Tanks crush infantry in the open, but towns and forests protect defenders against them.',
      op: 2,
      pieces: [['tank', 0, 2, 6], ['inf', 1, 2, 8, true], ['inf', 1, 0, 6]],
      goal: { type: 'destroy' },
      solution: [['attack', 2, 6, 2, 8]],
    },
    {
      unit: 'cav',
      title: 'Cavalry',
      intro: 'Cavalry <b>jumps in an L shape</b>, like a chess knight, straight over anything in its way. ATK 2 · DEF 1: fragile but sneaky.',
      goalText: 'Capture the red flag.',
      hint: 'The flag is walled in by infantry, but cavalry jumps. Find the L-shaped jump that lands on the flag.',
      done: 'Capturing the enemy flag wins the match. Cavalry is your best tool for reaching a walled-in flag.',
      op: 3,
      pieces: [['cav', 0, 1, 8], ['flag', 1, 3, 9], ['inf', 1, 3, 8], ['inf', 1, 2, 9], ['inf', 1, 4, 9]],
      goal: { type: 'flag' },
      solution: [['attack', 1, 8, 3, 9]],
    },
    {
      unit: 'art',
      title: 'Artillery',
      intro: 'Artillery either moves 1 tile, or <b>fires at a target 2–3 tiles away</b> in a straight or diagonal line, over anything in between. ATK 3, and it stays where it is. It cannot hit units right next to it.',
      goalText: 'Destroy the red tank.',
      hint: 'The tank hides behind infantry, but shells fly over. Select the artillery and fire at the tank.',
      done: 'Artillery breaks defensive lines from a safe distance. Keep enemies from getting next to it.',
      op: 2,
      pieces: [['art', 0, 2, 5], ['inf', 1, 2, 6], ['tank', 1, 2, 7, true]],
      goal: { type: 'destroy' },
      solution: [['attack', 2, 5, 2, 7]],
    },
    {
      unit: 'flag',
      title: 'Your flag',
      intro: 'Your flag <b>moves 1 tile in any direction</b>, like a chess king. It cannot attack and has DEF 1 everywhere. If the enemy captures it, you lose.',
      goalText: 'Move your flag out of danger.',
      hint: 'The red-tinted tiles are where the enemy cavalry can strike. Step your flag onto a tile it cannot reach.',
      done: 'Keep your flag out of reach and surround it with defenders. Checking threats every turn is half the game.',
      op: 1,
      danger: true,
      pieces: [['flag', 0, 4, 8], ['cav', 1, 2, 7]],
      goal: { type: 'safe' },
      solution: [['move', 4, 8, 5, 8]],
    },
    {
      unit: 'tank',
      title: 'Rivers & bridges',
      intro: 'Only infantry can <b>wade into a river</b> (at −1 DEF). Tanks and artillery must cross on <b>bridges</b>, and cavalry can jump over. You have 3 orders: a tank costs 2, infantry costs 1.',
      goalText: 'Move your tank and your infantry onto the gold tiles.',
      hint: 'Charge the tank over the bridge, then walk the infantry into the river.',
      done: 'You know every unit! Each turn: spend 3 orders, use support, and watch your flag.',
      op: 3,
      pieces: [['tank', 0, 1, 2], ['inf', 0, 0, 3]],
      goal: { type: 'reach', tiles: [[1, 5, 'tank'], [0, 4, 'inf']] },
      solution: [['move', 1, 2, 1, 5], ['move', 0, 3, 0, 4]],
    },
  ];

  /** Build the starting position of lesson k. Returns { state, targets: [piece ids] }. */
  function build(k) {
    const L = LESSONS[k];
    const s = R.newGame(0);
    s.op = L.op;
    const targets = [];
    for (const [type, side, r, c, target] of L.pieces) {
      const id = s.nextId++;
      s.cells[R.idx(r, c)] = { id, type, side };
      if (target) targets.push(id);
    }
    return { state: s, targets };
  }

  function goalTiles(k) {
    const g = LESSONS[k].goal;
    return g.type === 'reach' ? g.tiles.map(([r, c]) => R.idx(r, c)) : [];
  }

  function goalMet(k, s, targets) {
    const g = LESSONS[k].goal;
    switch (g.type) {
      case 'destroy':
        return targets.every((id) => !s.cells.some((p) => p && p.id === id));
      case 'flag':
        return s.winner === 0;
      case 'reach':
        return g.tiles.every(([r, c, type]) => {
          const p = s.cells[R.idx(r, c)];
          return !!p && p.side === 0 && p.type === type;
        });
      case 'safe': {
        const f = R.findFlag(s, 0);
        return f >= 0 && !AI.flagInDanger(AI.asTurnOf(s, 1), f, false);
      }
    }
    return false;
  }

  /** Tiles the enemy could attack or move to (shown as a red tint in the flag lesson). */
  function dangerTiles(s) {
    const out = new Set();
    for (let i = 0; i < s.cells.length; i++) {
      const p = s.cells[i];
      if (!p || p.side !== 1) continue;
      const { moves, attacks } = R.reach(s, i);
      moves.concat(attacks).forEach((t) => out.add(t));
    }
    return out;
  }

  function solutionActions(k) {
    return LESSONS[k].solution.map(([kind, r1, c1, r2, c2]) => ({ kind, from: R.idx(r1, c1), to: R.idx(r2, c2) }));
  }

  const api = { LESSONS, build, goalTiles, goalMet, dangerTiles, solutionActions };
  root.Tutorial = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

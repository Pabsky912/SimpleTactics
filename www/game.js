/* SimpleTactics: screens, input, rendering, sound and the match flow. */
(function () {
  'use strict';
  const R = window.Rules;
  const AI = window.AI;
  const T = window.Tutorial;
  const $ = (s) => document.querySelector(s);
  const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

  // ---------------------------------------------------------------- art
  const SHADE = 'rgba(0,0,0,.32)';
  const ICON = {
    flag: '<svg viewBox="0 0 100 100"><rect x="26" y="12" width="7" height="72" rx="2"/><path d="M33 15 L80 30 L33 47 Z"/><rect x="16" y="80" width="28" height="8" rx="3"/></svg>',
    inf: '<svg viewBox="0 0 100 100"><path d="M18 62 Q18 22 50 22 Q82 22 82 62 Z"/><rect x="8" y="58" width="84" height="10" rx="5"/><rect x="30" y="73" width="40" height="8" rx="3" opacity=".75"/></svg>',
    tank: '<svg viewBox="0 0 100 100" class="flip"><rect x="30" y="34" width="34" height="18" rx="7"/><rect x="58" y="39" width="36" height="7" rx="3"/><rect x="8" y="50" width="78" height="22" rx="11"/>' +
      [22, 40, 58, 74].map((x) => '<circle cx="' + x + '" cy="61" r="5" fill="' + SHADE + '"/>').join('') + '</svg>',
    cav: '<svg viewBox="0 0 100 100" class="flip"><path d="M28 88 L31 62 Q22 50 30 36 L40 14 L48 27 Q66 24 78 42 L88 58 Q90 66 82 68 L70 66 Q62 63 58 70 L62 88 Z"/><circle cx="56" cy="38" r="4" fill="' + SHADE + '"/></svg>',
    art: '<svg viewBox="0 0 100 100" class="flip"><rect x="34" y="38" width="58" height="11" rx="4" transform="rotate(-24 40 50)"/><circle cx="40" cy="64" r="15" fill="none" stroke="#fff" stroke-width="7"/><circle cx="40" cy="64" r="4"/><rect x="6" y="66" width="30" height="7" rx="3"/></svg>',
  };
  const SHORT_HELP = {
    flag: 'moves 1 in any direction · cannot attack',
    inf: 'moves 1 straight · +1 defense in forest/town',
    tank: 'charges up to 3 straight · stops in forest',
    cav: 'jumps in an L, like a knight',
    art: 'moves 1, or fires 2–3 tiles away (straight or diagonal)',
  };
  const TRAY_ORDER = ['flag', 'inf', 'tank', 'cav', 'art'];

  const svgUrl = (s) => 'url("data:image/svg+xml,' + encodeURIComponent(s) + '")';
  const svgWrap = (body) => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">' + body + '</svg>';
  const grass = '<path d="M14 30 l3 -7 l3 7 M64 18 l3 -7 l3 7 M40 76 l3 -7 l3 7 M82 64 l3 -7 l3 7 M20 88 l3 -6 l3 6" stroke="#7a9152" stroke-width="2.5" fill="none"/>';
  const tree = (x, y, s) => '<path d="M' + x + ' ' + (y - 18 * s) + ' L' + (x + 13 * s) + ' ' + (y + 6 * s) + ' L' + (x - 13 * s) + ' ' + (y + 6 * s) + ' Z" fill="#2c4a24"/>' +
    '<rect x="' + (x - 2.5 * s) + '" y="' + (y + 6 * s) + '" width="' + 5 * s + '" height="' + 8 * s + '" fill="#4a3522"/>';
  const house = (x, y) => '<rect x="' + x + '" y="' + y + '" width="22" height="16" fill="#efe3c6"/><path d="M' + (x - 3) + ' ' + y + ' L' + (x + 11) + ' ' + (y - 11) + ' L' + (x + 25) + ' ' + y + ' Z" fill="#9b4f34"/>' +
    '<rect x="' + (x + 8) + '" y="' + (y + 6) + '" width="6" height="10" fill="#6b4a30"/>';
  const waves = '<path d="M10 28 q10 -7 20 0 t20 0 M45 58 q10 -7 20 0 t20 0 M8 84 q10 -7 20 0 t20 0" stroke="#8fc0e6" stroke-width="3" fill="none" opacity=".8"/>';
  const TERRAIN_BG = {
    '.': svgWrap('<rect width="100" height="100" fill="#8da664"/>' + grass),
    F: svgWrap('<rect width="100" height="100" fill="#5c8243"/>' + tree(26, 36, 1) + tree(70, 30, 1.1) + tree(48, 72, 1.15) + tree(84, 80, 0.8)),
    T: svgWrap('<rect width="100" height="100" fill="#c4ae84"/><path d="M0 52 H100 M52 0 V100" stroke="#a89067" stroke-width="7"/>' + house(14, 26) + house(62, 70) + house(66, 24)),
    '~': svgWrap('<rect width="100" height="100" fill="#4a85b6"/>' + waves),
    '=': svgWrap('<rect width="100" height="100" fill="#4a85b6"/>' + waves + '<rect x="0" y="28" width="100" height="44" fill="#8b6a43"/>' +
      [8, 22, 36, 50, 64, 78, 92].map((x) => '<path d="M' + x + ' 28 V72" stroke="#6a4f31" stroke-width="2.5"/>').join('') +
      '<rect x="0" y="26" width="100" height="5" fill="#5a4129"/><rect x="0" y="69" width="100" height="5" fill="#5a4129"/>'),
  };

  // ---------------------------------------------------------------- sound
  let soundOn = localStorage.getItem('st-sound') !== 'off';
  let ac = null;
  let noiseBuf = null;
  function audio() {
    if (!soundOn) return null;
    try {
      if (!ac) ac = new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
    } catch (e) { return null; }
    return ac;
  }
  function tone(ctx, type, f0, f1, dur, vol, delay) {
    const t = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function noise(ctx, ftype, f0, f1, dur, vol, delay) {
    if (!noiseBuf) {
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = ctx.currentTime + (delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = ftype;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(ctx.destination);
    src.start(t);
    src.stop(t + dur + 0.02);
  }
  function sfx(name) {
    const ctx = audio();
    if (!ctx) return;
    switch (name) {
      case 'click': tone(ctx, 'triangle', 700, 500, 0.06, 0.12); break;
      case 'select': tone(ctx, 'triangle', 520, 780, 0.07, 0.12); break;
      case 'move': noise(ctx, 'lowpass', 900, 200, 0.12, 0.25); tone(ctx, 'square', 160, 90, 0.08, 0.05); break;
      case 'tank': noise(ctx, 'lowpass', 400, 80, 0.35, 0.45); tone(ctx, 'sawtooth', 70, 45, 0.3, 0.08); break;
      case 'gun': noise(ctx, 'highpass', 2500, 900, 0.1, 0.4); tone(ctx, 'sine', 300, 120, 0.12, 0.2); break;
      case 'boom': noise(ctx, 'lowpass', 1200, 90, 0.7, 0.9); tone(ctx, 'sine', 95, 35, 0.5, 0.6); break;
      case 'error': tone(ctx, 'square', 140, 110, 0.12, 0.08); break;
      case 'turn': tone(ctx, 'triangle', 523, 523, 0.09, 0.12); tone(ctx, 'triangle', 784, 784, 0.12, 0.12, 0.09); break;
      case 'win': [523, 659, 784, 1046].forEach((f, i) => tone(ctx, 'triangle', f, f, 0.18, 0.16, i * 0.12)); break;
      case 'lose': [392, 330, 262].forEach((f, i) => tone(ctx, 'triangle', f, f * 0.98, 0.22, 0.14, i * 0.16)); break;
      case 'tick': tone(ctx, 'square', 1200, 1200, 0.03, 0.04); break;
    }
  }
  function buzz(ms) {
    try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* not supported */ }
  }

  // ---------------------------------------------------------------- state
  let mode = null;          // 'hotseat' | 'ai'
  let level = 'normal';
  const HUMAN = 0;
  const CPU = 1;
  let S = null;             // rules state
  let phase = 'menu';       // menu | handoff | prep | battle | over
  let prepSide = 0;
  let prepLeft = 0;
  let tray = [];
  let traySel = null;
  let clocks = [0, 0];
  let firstSide = 0;
  let selected = -1;
  let selMoves = [];
  let selHits = [];
  let selNoHits = [];
  let busy = false;
  let paused = false;
  let token = 0;            // bumps on every new game / quit so stale async steps stop
  let rng = R.makeRng(Date.now());
  let lastTick = 0;
  let rulesReturn = 'menu';
  let lowTimeWarned = [false, false];
  const TIME_OPTIONS = [[60000, '1 min'], [90000, '1:30'], [180000, '3 min'], [300000, '5 min'], [0, 'No limit']];
  let timeMs = R.CLOCK_MS;      // the menu setting; 0 means no time limit
  try {
    const saved = localStorage.getItem('st-time');
    if (saved !== null && TIME_OPTIONS.some(([ms]) => String(ms) === saved)) timeMs = Number(saved);
  } catch (e) { /* storage unavailable */ }
  let untimed = false;          // fixed for the current match
  let lessonIdx = 0;
  let lessonTargets = [];
  const pieceEls = new Map();
  const tileEls = [];
  const markEls = [];

  const board = $('#board');
  const info = $('#info');
  const overlay = $('#overlay');
  const card = $('#overlay-card');

  const isCpu = (side) => mode === 'ai' && side === CPU;
  const sideName = (side) => R.SIDES[side].name;

  // ---------------------------------------------------------------- layout
  function layout() {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const panel = Math.max(92, Math.min(170, W * 0.15));
    let tile = Math.floor(Math.min((H - 12 - 40) / R.ROWS, (W - 2 * panel - 30) / R.COLS));
    tile = Math.max(26, tile);
    document.documentElement.style.setProperty('--tile', tile + 'px');
  }
  window.addEventListener('resize', layout);
  window.addEventListener('orientationchange', () => setTimeout(layout, 200));

  const pos = (el, i) => {
    el.style.left = 'calc(var(--tile) * ' + R.colOf(i) + ')';
    el.style.top = 'calc(var(--tile) * ' + R.rowOf(i) + ')';
  };

  function buildBoard() {
    board.innerHTML = '';
    tileEls.length = 0;
    markEls.length = 0;
    pieceEls.clear();
    for (let i = 0; i < R.ROWS * R.COLS; i++) {
      const t = document.createElement('div');
      t.className = 'tile' + ((R.rowOf(i) + R.colOf(i)) % 2 ? ' dark' : '');
      t.style.backgroundImage = svgUrl(TERRAIN_BG[R.terrainAt(i)]);
      pos(t, i);
      board.appendChild(t);
      tileEls.push(t);
      const m = document.createElement('div');
      m.className = 'mark';
      pos(m, i);
      board.appendChild(m);
      markEls.push(m);
    }
  }

  function screen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === id));
  }

  // ---------------------------------------------------------------- rendering
  const miniTok = (side, type) =>
    '<div class="tok-mini"><div class="tok s' + side + (type === 'flag' ? ' flag' : '') + '">' + ICON[type] + '</div></div>';

  function pieceHtml(p, i) {
    const u = R.UNITS[p.type];
    const def = R.defenseParts(S, i).reduce((n, x) => n + x.value, 0);
    return '<div class="tok s' + p.side + (p.type === 'flag' ? ' flag' : '') + '">' + ICON[p.type] + '</div>' +
      '<div class="stats"><span class="a">' + u.att + '</span>·<span class="d">' + Math.max(0, def) + '</span></div>';
  }

  function visible(p) {
    if (phase === 'prep' || phase === 'handoff') return p.side === prepSide;
    return true;
  }

  function renderPieces() {
    const alive = new Set();
    for (let i = 0; i < S.cells.length; i++) {
      const p = S.cells[i];
      if (!p) continue;
      alive.add(p.id);
      let el = pieceEls.get(p.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'piece';
        pos(el, i);
        board.appendChild(el);
        pieceEls.set(p.id, el);
      }
      const html = pieceHtml(p, i);
      if (el._html !== html) { el.innerHTML = html; el._html = html; }
      pos(el, i);
      el.classList.toggle('hidden', !visible(p));
      el.classList.toggle('acted', phase === 'battle' && p.side === S.side && S.acted.indexOf(p.id) >= 0);
    }
    for (const [id, el] of pieceEls) {
      if (!alive.has(id)) { el.remove(); pieceEls.delete(id); }
    }
  }

  function renderMarks() {
    const last = phase === 'battle' && S.last ? S.last : null;
    const tut = mode === 'tutorial';
    const goals = tut ? T.goalTiles(lessonIdx) : [];
    const danger = tut && T.LESSONS[lessonIdx].danger ? T.dangerTiles(S) : null;
    for (let i = 0; i < markEls.length; i++) {
      let cls = 'mark';
      if (danger && danger.has(i)) cls += ' danger';
      if (goals.indexOf(i) >= 0) cls += ' goal';
      if (i === selected) cls += ' sel';
      else if (selHits.indexOf(i) >= 0) cls += ' hit';
      else if (selNoHits.indexOf(i) >= 0) cls += ' nohit';
      else if (selMoves.indexOf(i) >= 0) cls += ' move';
      else if (last && (i === last.from || i === last.to)) cls += ' last';
      markEls[i].className = cls;
      const z = (phase === 'prep') && R.inDeployZone(prepSide, i);
      tileEls[i].classList.toggle('zone', z);
      tileEls[i].classList.toggle('z0', z && prepSide === 0);
      tileEls[i].classList.toggle('z1', z && prepSide === 1);
    }
  }

  function fmtClock(ms) {
    ms = Math.max(0, ms);
    if (ms < 10000) return (ms / 1000).toFixed(1);
    const s = Math.ceil(ms / 1000);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function lostHtml(side) {
    // enemy pieces this side has destroyed
    const enemy = 1 - side;
    const have = {};
    for (const p of S.cells) if (p && p.side === enemy) have[p.type] = (have[p.type] || 0) + 1;
    const army = {};
    for (const t of R.ARMY) army[t] = (army[t] || 0) + 1;
    let out = '';
    for (const t of TRAY_ORDER) {
      for (let k = 0; k < (army[t] - (have[t] || 0)); k++) out += miniTok(enemy, t);
    }
    return out || '<span class="lost-label">none yet</span>';
  }

  function subLabel(side) {
    if (mode === 'ai') return side === HUMAN ? 'You' : 'Computer · ' + level[0].toUpperCase() + level.slice(1);
    return 'Player ' + (side + 1);
  }

  function renderTutorialPanel(side) {
    const el = $('#panel' + side);
    const L = T.LESSONS[lessonIdx];
    let h;
    if (side === 0) {
      h = '<div class="p-name">Lesson ' + (lessonIdx + 1) + '/' + T.LESSONS.length + '</div><div class="p-sub">' + L.title + '</div>';
      h += '<div class="lesson-unit">' + miniTok(0, L.unit) + '</div>';
      h += '<div class="orders">';
      for (let k = 0; k < L.op; k++) h += '<div class="pip' + (k < S.op ? ' on' : '') + '"></div>';
      h += '<span>orders</span></div><div class="spacer"></div>';
      h += '<button class="btn" data-action="hint">Hint</button>';
      h += '<button class="btn blue" data-action="lesson-restart">Restart</button>';
    } else {
      h = '<div class="p-name">Goal</div><div class="goal-text">' + L.goalText + '</div><div class="spacer"></div>';
      h += '<button class="btn ghost" data-action="lesson-skip">' + (lessonIdx < T.LESSONS.length - 1 ? 'Skip lesson' : 'Finish') + '</button>';
      h += '<button class="btn ghost" data-action="quit">Exit</button>';
    }
    el.innerHTML = h;
    el.className = 'panel s' + side + (side === 0 ? ' active' : ' idle tut');
  }

  function renderPanel(side) {
    if (mode === 'tutorial') { renderTutorialPanel(side); return; }
    const el = $('#panel' + side);
    let h = '<div class="p-name">' + sideName(side) + '</div><div class="p-sub">' + (phase === 'prep' && side === prepSide ? 'Deploy in secret' : subLabel(side)) + '</div>';
    if (phase === 'prep' || phase === 'handoff') {
      if (side === prepSide && phase === 'prep') {
        h += untimed ? '<div class="clock cpu">No time limit</div>'
          : '<div class="clock" id="clock' + side + '">' + fmtClock(prepLeft) + '</div>';
        h += '<div class="tray">';
        for (const t of TRAY_ORDER) {
          const n = tray.filter((x) => x === t).length;
          h += '<div class="tray-item' + (traySel === t && n ? ' sel' : '') + (n ? '' : ' done') + '" data-action="tray" data-type="' + t + '">' +
            miniTok(side, t) + '<span>' + R.UNITS[t].name + '</span><span class="cnt">' + n + '</span></div>';
        }
        h += '</div><div class="spacer"></div>';
        h += '<button class="btn" data-action="autofill"' + (tray.length ? '' : ' disabled') + '>Auto-fill</button>';
        h += '<button class="btn primary" data-action="ready"' + (tray.length ? ' disabled' : '') + '>Ready</button>';
      } else {
        h += '<div class="clock cpu">' + (isCpu(side) ? 'Planning…' : (side < prepSide ? 'Deployed' : 'Waiting')) + '</div>';
      }
    } else {
      const active = phase === 'battle' && S.side === side;
      if (isCpu(side)) h += '<div class="clock cpu" id="clock' + side + '">' + (active ? 'Thinking…' : 'CPU') + '</div>';
      else if (untimed) h += '<div class="clock cpu">No limit</div>';
      else h += '<div class="clock' + (clocks[side] < 15000 ? ' low' : '') + '" id="clock' + side + '">' + fmtClock(clocks[side]) + '</div>';
      h += '<div class="orders">';
      if (active) {
        for (let k = 0; k < R.ORDERS_PER_TURN; k++) h += '<div class="pip' + (k < S.op ? ' on' : '') + '"></div>';
        h += '<span>orders</span>';
      } else {
        h += '<span>' + (phase === 'battle' ? 'Waiting' : '') + '</span>';
      }
      h += '</div><div class="lost-label">Destroyed</div><div class="lost">' + lostHtml(side) + '</div><div class="spacer"></div>';
      if (!isCpu(side)) {
        h += '<button class="btn ' + (side ? 'red' : 'blue') + '" data-action="end"' + (active && !busy ? '' : ' disabled') + '>End turn</button>';
      }
    }
    el.innerHTML = h;
    const active = (phase === 'battle' && S.side === side) || (phase === 'prep' && prepSide === side);
    el.className = 'panel s' + side + (active ? ' active' : ' idle') + (phase === 'prep' ? ' prep' : '');
  }

  function render() {
    if (!S) return;
    renderPieces();
    renderMarks();
    renderPanel(0);
    renderPanel(1);
  }

  function updateClocks() {
    if (untimed || mode === 'tutorial') return;
    if (phase === 'prep') {
      const el = $('#clock' + prepSide);
      if (el) { el.textContent = fmtClock(prepLeft); el.classList.toggle('low', prepLeft < 8000); }
      return;
    }
    if (phase !== 'battle') return;
    for (const side of [0, 1]) {
      if (isCpu(side)) continue;
      const el = $('#clock' + side);
      if (el) { el.textContent = fmtClock(clocks[side]); el.classList.toggle('low', clocks[side] < 15000); }
    }
  }

  function setInfo(html) { info.innerHTML = html; }

  function idleInfo() {
    if (phase !== 'battle') return;
    if (mode === 'tutorial') { setInfo('<b>Goal:</b> ' + T.LESSONS[lessonIdx].goalText + ' · tap one of your units'); return; }
    const round = Math.floor(S.turn / 2) + 1;
    const limit = R.MAX_TURNS / 2;
    if (isCpu(S.side)) setInfo(sideName(S.side) + ' is planning… · Turn ' + round + '/' + limit);
    else setInfo('<b>' + sideName(S.side) + '</b>: tap a piece to give orders · ' + S.op + ' left · Turn ' + round + '/' + limit);
  }

  function banner(text, cls) {
    const b = $('#banner');
    b.className = '';
    b.innerHTML = '<span>' + text + '</span>';
    void b.offsetWidth;
    b.className = 'show ' + (cls || 'neutral');
  }

  function partsText(parts) {
    return parts.map((p, k) => (k === 0 ? p.label + ' ' + p.value : (p.value >= 0 ? '+' : '−') + Math.abs(p.value) + ' ' + p.label)).join(' ');
  }
  function combatText(c) {
    return partsText(c.attParts) + ' = <b>' + c.att + '</b> vs ' + partsText(c.defParts) + ' = <b>' + c.def + '</b> → ' +
      (c.win ? '<span class="win">destroys it</span>' : '<span class="lose">bounces off — bring support</span>');
  }

  // ---------------------------------------------------------------- effects
  function tileCenter(i) {
    const t = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--tile'));
    return { x: (R.colOf(i) + 0.5) * t, y: (R.rowOf(i) + 0.5) * t, t };
  }
  function boom(i) {
    const el = document.createElement('div');
    el.className = 'fx boom';
    pos(el, i);
    board.appendChild(el);
    setTimeout(() => el.remove(), 650);
    board.classList.remove('shake');
    void board.offsetWidth;
    board.classList.add('shake');
  }
  function shell(from, to) {
    const a = tileCenter(from);
    const b = tileCenter(to);
    const el = document.createElement('div');
    el.className = 'fx shell';
    board.appendChild(el);
    const frames = [];
    for (let k = 0; k <= 8; k++) {
      const f = k / 8;
      const lift = Math.sin(Math.PI * f) * a.t * 1.1;
      frames.push({ left: (a.x + (b.x - a.x) * f) + 'px', top: (a.y + (b.y - a.y) * f - lift) + 'px' });
    }
    return new Promise((res) => {
      if (!el.animate) { el.remove(); res(); return; }
      const anim = el.animate(frames, { duration: 380, easing: 'linear' });
      anim.onfinish = () => { el.remove(); res(); };
    });
  }

  /** Animate the action that turned `before` into `S`. */
  async function animate(before, my) {
    const last = S.last;
    if (last.kind === 'move') {
      const el = pieceEls.get(last.piece.id);
      if (el) el.classList.toggle('fast', last.piece.type === 'tank' || last.piece.type === 'cav');
      sfx(last.piece.type === 'tank' ? 'tank' : 'move');
      render();
      await sleep(300);
      return my === token;
    }
    // attack: keep the victim on screen until the hit lands
    const vEl = pieceEls.get(last.victim.id);
    if (vEl) pieceEls.delete(last.victim.id);
    const aEl = pieceEls.get(last.piece.id);
    if (last.piece.type === 'art') {
      sfx('gun');
      render();
      await shell(last.from, last.to);
    } else {
      if (aEl) aEl.classList.add('fast');
      sfx(last.piece.type === 'tank' ? 'tank' : 'move');
      render();
      await sleep(190);
    }
    if (my !== token) { if (vEl) vEl.remove(); return false; }
    boom(last.to);
    sfx('boom');
    buzz(last.victim.type === 'flag' ? [60, 40, 120] : 35);
    if (vEl) vEl.classList.add('dying');
    setInfo('<b>' + R.UNITS[last.piece.type].name + '</b> destroyed ' + R.UNITS[last.victim.type].name + ' · ' + combatText(last.fight));
    await sleep(420);
    if (vEl) vEl.remove();
    return my === token;
  }

  // ---------------------------------------------------------------- overlay
  function showCard(html, cls, opaque) {
    card.className = 'card ' + (cls || '');
    card.innerHTML = html;
    overlay.classList.remove('hidden');
    overlay.style.background = opaque ? 'var(--bg)' : '';
  }
  function hideCard() { overlay.classList.add('hidden'); }

  function pauseMenu() {
    if (phase === 'menu') return;
    paused = true;
    showCard('<h2>Paused</h2><p>' + (mode === 'tutorial' || untimed ? 'Take your time.' : 'Clocks are stopped.') + '</p>' +
      '<button class="btn primary" data-action="resume">Resume</button>' +
      '<button class="btn" data-action="rules-from-game">How to play</button>' +
      '<button class="btn" data-action="sound">' + (soundOn ? 'Sound: on' : 'Sound: off') + '</button>' +
      '<div class="row"><button class="btn" data-action="restart">' + (mode === 'tutorial' ? 'Restart lesson' : 'Restart') + '</button><button class="btn" data-action="quit">Main menu</button></div>');
  }

  // ---------------------------------------------------------------- match flow
  function startMatch(m, lvl, rematch) {
    token++;
    mode = m;
    if (lvl) level = lvl;
    if (rematch) firstSide = 1 - firstSide; else firstSide = 0;
    S = R.newGame(firstSide);
    untimed = timeMs === 0;
    clocks = [timeMs, timeMs];
    lowTimeWarned = [false, false];
    selected = -1; selMoves = []; selHits = []; selNoHits = [];
    busy = false; paused = false;
    rng = R.makeRng(Date.now());
    layout();
    buildBoard();
    screen('game');
    beginPrep(0);
  }

  function beginPrep(side) {
    prepSide = side;
    tray = R.ARMY.slice();
    traySel = 'flag';
    prepLeft = untimed ? Infinity : R.PREP_MS;
    phase = 'handoff';
    render();
    setInfo('Deploy your army in your two highlighted columns.');
    const other = sideName(1 - side);
    const body = mode === 'hotseat'
      ? '<p><b>' + sideName(side) + '</b> (Player ' + (side + 1) + '), place your army in secret.<br>' + other + ' — look away!</p>'
      : '<p>Place your army in your two columns. The enemy can\'t see your setup, and you can\'t see theirs.</p>';
    showCard('<h2>' + sideName(side) + ' deploys</h2>' + body +
      '<p>' + (untimed ? 'Take as long as you like, then tap <b>Ready</b>.' : 'You have <b>30 seconds</b>.') +
      ' Tap a unit in the list, then a tile. Tap a placed unit to pick it up again.</p>' +
      '<button class="btn primary" data-action="start-prep">Start deploying</button>', 'handoff s' + side, mode === 'hotseat');
  }

  function prepTap(i) {
    if (!R.inDeployZone(prepSide, i)) {
      sfx('error');
      setInfo('Place units in your highlighted columns only.');
      return;
    }
    const p = S.cells[i];
    if (p && p.side === prepSide) {
      S.cells[i] = null;
      tray.push(p.type);
      traySel = p.type;
      sfx('click');
    } else if (!p && traySel) {
      if (!R.placePiece(S, prepSide, traySel, i)) { sfx('error'); return; }
      tray.splice(tray.indexOf(traySel), 1);
      if (tray.indexOf(traySel) < 0) traySel = TRAY_ORDER.find((t) => tray.indexOf(t) >= 0) || null;
      sfx('select');
    }
    setInfo(tray.length ? 'Placing <b>' + (traySel ? R.UNITS[traySel].name : '') + '</b> · ' + tray.length + ' left' : 'All placed — tap <b>Ready</b>, or tap a unit to move it.');
    render();
  }

  function finishPrep() {
    if (phase !== 'prep') return;
    if (tray.length) {
      R.randomPlace(S, prepSide, tray, rng);
      tray = [];
    }
    if (mode === 'hotseat' && prepSide === 0) {
      beginPrep(1);
      return;
    }
    if (mode === 'ai') AI.placeArmy(S, CPU, rng);
    startBattle();
  }

  async function startBattle() {
    phase = 'battle';
    hideCard();
    busy = true;
    render();
    const my = token;
    banner('ARMIES REVEALED', 'neutral');
    sfx('turn');
    setInfo('Both armies are revealed. Capture the enemy flag!');
    await sleep(1200);
    if (my !== token) return;
    busy = false;
    startTurn();
  }

  function startTurn() {
    render();
    banner(sideName(S.side).toUpperCase() + (isCpu(S.side) ? '' : "'S TURN"), 's' + S.side);
    sfx('turn');
    idleInfo();
    if (S.turn === 0) {
      setInfo('<b>' + sideName(S.side) + '</b> moves first with ' + R.FIRST_TURN_ORDERS + ' orders (3 from the next turn on).');
    }
    if (isCpu(S.side)) runCpu();
  }

  function clearSel() {
    selected = -1; selMoves = []; selHits = []; selNoHits = [];
  }

  function select(i) {
    selected = i;
    const { moves, attacks } = R.reach(S, i);
    selMoves = moves;
    selHits = attacks.filter((t) => R.combat(S, i, t).win);
    selNoHits = attacks.filter((t) => selHits.indexOf(t) < 0);
    const p = S.cells[i];
    const u = R.UNITS[p.type];
    setInfo('<b>' + u.name + '</b> · ATK ' + (p.type === 'flag' ? '–' : u.att) + ' · DEF ' + u.def + ' · costs ' + u.cost + ' · ' + SHORT_HELP[p.type]);
    sfx('select');
    render();
  }

  function battleTap(i) {
    if (phase !== 'battle') return;
    if (busy) return;
    if (isCpu(S.side)) { setInfo('The computer is thinking…'); return; }
    const p = S.cells[i];
    if (selected >= 0) {
      if (selMoves.indexOf(i) >= 0) { act({ kind: 'move', from: selected, to: i }); return; }
      if (selHits.indexOf(i) >= 0) { act({ kind: 'attack', from: selected, to: i }); return; }
      if (selNoHits.indexOf(i) >= 0) { sfx('error'); setInfo(combatText(R.combat(S, selected, i))); return; }
      if (i === selected) { clearSel(); idleInfo(); render(); return; }
    }
    if (p && p.side === S.side) {
      if (R.canOrder(S, i)) { select(i); return; }
      clearSel(); render();
      sfx('error');
      if (S.acted.indexOf(p.id) >= 0) setInfo(R.UNITS[p.type].name + ' already has its orders this turn.');
      else setInfo(R.UNITS[p.type].name + ' costs ' + R.UNITS[p.type].cost + ' orders — you have ' + S.op + ' left.');
      return;
    }
    clearSel(); render();
    if (p) {
      const u = R.UNITS[p.type];
      const def = R.defenseParts(S, i);
      setInfo('Enemy <b>' + u.name + '</b> · DEF ' + partsText(def).replace(u.name + ' ', '') + ' · ' + SHORT_HELP[p.type]);
    } else {
      const t = R.terrainAt(i);
      const tips = {
        '.': 'Open ground: no modifiers.',
        F: 'Forest: +1 defense for infantry · stops tank charges · tanks −1 attack into it.',
        T: 'Town: +1 defense for infantry · tanks −1 attack into it.',
        '~': 'River: only infantry can wade in, at −1 defense. Use the bridges!',
        '=': 'Bridge: every unit can cross here.',
      };
      setInfo(tips[t]);
    }
  }

  async function act(a) {
    const before = S;
    const next = R.apply(S, a);
    if (!next) return;
    const my = token;
    busy = true;
    clearSel();
    S = next;
    const ok = await animate(before, my);
    if (!ok) return;
    busy = false;
    afterAction();
  }

  async function afterAction() {
    render();
    if (mode === 'tutorial') { lessonCheck(); return; }
    if (S.winner !== null) { gameOver(); return; }
    if (S.last && S.last.kind === 'move') idleInfo();
    if (isCpu(S.side)) return;
    if (S.op === 0 || R.legalActions(S).length === 0) {
      const my = token;
      busy = true;
      render();
      await sleep(450);
      if (my !== token) return;
      busy = false;
      endTurn();
    }
  }

  function endTurn() {
    if (phase !== 'battle' || busy) return;
    clearSel();
    S = R.endTurn(S);
    if (S.winner !== null) { render(); gameOver(); return; }
    startTurn();
  }

  async function runCpu() {
    const my = token;
    busy = true;
    render();
    await sleep(650);
    while (paused) { await sleep(120); if (my !== token) return; }
    if (my !== token) return;
    const plan = AI.planTurn(S, level, rng);
    for (const a of plan.seq) {
      while (paused) { await sleep(120); if (my !== token) return; }
      if (my !== token) return;
      selected = a.from;
      renderMarks();
      await sleep(300);
      if (my !== token) return;
      const before = S;
      const next = R.apply(S, a);
      selected = -1;
      if (!next) break;
      S = next;
      const ok = await animate(before, my);
      if (!ok) return;
      if (S.winner !== null) break;
      await sleep(180);
    }
    if (my !== token) return;
    busy = false;
    if (S.winner !== null) { render(); gameOver(); return; }
    await sleep(250);
    if (my !== token) return;
    endTurn();
  }

  async function gameOver() {
    phase = 'over';
    busy = false;
    clearSel();
    render();
    const my = token;
    await sleep(900);
    if (my !== token) return;
    const w = S.winner;
    let title;
    let cls = '';
    if (w === 'draw') title = 'Draw';
    else if (mode === 'ai') title = w === HUMAN ? 'Victory!' : 'Defeat';
    else title = sideName(w) + ' wins!';
    if (w !== 'draw') cls = 's' + w;
    let why = '';
    if (S.reason === 'flag') why = sideName(w) + ' captured the enemy flag.';
    else if (S.reason === 'time') why = sideName(1 - w) + ' ran out of time.';
    else if (S.reason === 'turns') why = 'Turn limit reached. Remaining strength: ' + sideName(0) + ' ' + R.material(S, 0) + ' · ' + sideName(1) + ' ' + R.material(S, 1) + '.';
    sfx(mode === 'ai' && w !== HUMAN ? 'lose' : 'win');
    showCard('<h2 class="' + cls + '">' + title + '</h2><p>' + why + '</p>' +
      '<div class="row"><button class="btn primary" data-action="rematch">Rematch</button><button class="btn" data-action="quit">Main menu</button></div>', 'over');
  }

  // ---------------------------------------------------------------- tutorial
  function startTutorial(k) {
    token++;
    mode = 'tutorial';
    lessonIdx = k;
    const b = T.build(k);
    S = b.state;
    lessonTargets = b.targets;
    phase = 'battle';
    untimed = true;
    busy = false;
    paused = false;
    clearSel();
    layout();
    buildBoard();
    screen('game');
    render();
    idleInfo();
    const L = T.LESSONS[k];
    showCard('<div class="lesson-head">' + miniTok(0, L.unit) + '<div><div class="lesson-num">Lesson ' + (k + 1) + ' of ' + T.LESSONS.length + '</div><h2>' + L.title + '</h2></div></div>' +
      '<p>' + L.intro + '</p><p class="goal-line"><b>Goal:</b> ' + L.goalText + '</p>' +
      '<button class="btn primary" data-action="lesson-go">Let\'s go</button>', 'lesson');
  }

  async function lessonCheck() {
    const my = token;
    const L = T.LESSONS[lessonIdx];
    if (T.goalMet(lessonIdx, S, lessonTargets)) {
      busy = true;
      sfx('win');
      try { localStorage.setItem('st-tutorial', String(Math.max(lessonIdx + 1, Number(localStorage.getItem('st-tutorial')) || 0))); } catch (e) { /* ignore */ }
      await sleep(700);
      if (my !== token) return;
      busy = false;
      const last = lessonIdx === T.LESSONS.length - 1;
      showCard('<h2>' + (last ? 'Tutorial complete!' : 'Well done!') + '</h2><p>' + L.done + '</p>' +
        (last
          ? '<div class="row"><button class="btn primary" data-action="ai" data-level="easy">Play vs Easy</button><button class="btn" data-action="quit">Main menu</button></div>'
          : '<button class="btn primary" data-action="lesson-next">Next: ' + T.LESSONS[lessonIdx + 1].title + ' ›</button>'), 'lesson');
      return;
    }
    if (S.op === 0 || R.legalActions(S).length === 0) {
      busy = true;
      await sleep(500);
      if (my !== token) return;
      busy = false;
      sfx('lose');
      showCard('<h2>Not quite</h2><p>You are out of orders. ' + L.hint + '</p>' +
        '<div class="row"><button class="btn primary" data-action="lesson-restart">Try again</button><button class="btn" data-action="lesson-skip">Skip</button></div>', 'lesson');
      return;
    }
    idleInfo();
  }

  // ---------------------------------------------------------------- clock loop
  function loop(t) {
    const dt = lastTick ? Math.min(250, t - lastTick) : 0;
    lastTick = t;
    if (!paused && !document.hidden && overlay.classList.contains('hidden')) tick(dt);
    requestAnimationFrame(loop);
  }
  function tick(dt) {
    if (untimed || mode === 'tutorial') return;
    if (phase === 'prep') {
      const before = prepLeft;
      prepLeft -= dt;
      if (Math.ceil(before / 1000) !== Math.ceil(prepLeft / 1000) && prepLeft < 5000 && prepLeft > 0) sfx('tick');
      if (prepLeft <= 0) { prepLeft = 0; finishPrep(); return; }
      updateClocks();
    } else if (phase === 'battle' && !isCpu(S.side) && S.winner === null) {
      const side = S.side;
      clocks[side] -= dt;
      if (clocks[side] < 10000 && !lowTimeWarned[side]) { lowTimeWarned[side] = true; sfx('tick'); buzz(30); }
      if (clocks[side] <= 0) {
        clocks[side] = 0;
        token++;
        S = R.timeout(S, side);
        gameOver();
        return;
      }
      updateClocks();
    }
  }
  document.addEventListener('visibilitychange', () => { lastTick = 0; });

  // ---------------------------------------------------------------- rules page
  function buildRules() {
    const rows = TRAY_ORDER.map((t) => {
      const u = R.UNITS[t];
      return '<tr><td>' + miniTok(0, t) + '</td><td><b>' + u.name + '</b></td><td>' + (t === 'flag' ? '–' : u.att) + '</td><td>' + u.def + '</td><td>' + u.cost + '</td><td>' + R.UNIT_HELP[t] + '</td></tr>';
    }).join('');
    $('#rules-body').innerHTML =
      '<h2>Goal</h2><p>Capture the enemy <b>Flag</b>. Both armies are identical: 1 Flag, 4 Infantry, 2 Tanks, 2 Cavalry, 1 Artillery.</p>' +
      '<h2>A match</h2><ul>' +
      '<li><b>New?</b> Play the <b>Tutorial</b> from the main menu: six one-minute lessons, one per unit.</li>' +
      '<li><b>Deploy (30 s):</b> each player secretly places their army in their two edge columns. Then both armies are revealed.</li>' +
      '<li><b>Turns:</b> players alternate. Each turn you get <b>3 orders</b> (the first player gets 2 on the very first turn). Each unit can act once per turn, and its cost is taken from your orders.</li>' +
      '<li><b>Clock:</b> pick the time per player on the main menu: 1, 1½, 3 or 5 minutes for the whole match, or no limit. It only runs on your turn. Run out and you lose. With no limit, deployment is untimed too.</li>' +
      '<li><b>Turn limit:</b> after 20 turns each, the side with more strength left wins (Tank 5, Artillery 4, Cavalry 3, Infantry 2).</li></ul>' +
      '<h2>Units</h2><table><tr><th></th><th>Unit</th><th>ATK</th><th>DEF</th><th>Cost</th><th>How it works</th></tr>' + rows + '</table>' +
      '<h2>Combat — no dice</h2><ul>' +
      '<li>Tap one of your units, then an enemy in reach. <b>Attack higher than defense = enemy destroyed.</b> Otherwise the attack is not allowed, and the game tells you why.</li>' +
      '<li><b>Support:</b> +1 attack for every other friendly unit (not the Flag) touching the target, diagonals included.</li>' +
      '<li><b>Flanking:</b> −1 defense if the target is touched on 2 or more straight sides by your units.</li>' +
      '<li>Units that win a fight move into the target\'s tile (Artillery stays put).</li>' +
      '<li>Red rings = attacks that win. Dashed rings = in reach but too weak. White dots = moves.</li></ul>' +
      '<h2>Terrain</h2><ul>' +
      '<li><b>Forest:</b> +1 defense for Infantry. Tank charges stop when they enter it. Tanks get −1 attack into forest.</li>' +
      '<li><b>Town:</b> +1 defense for Infantry. Tanks get −1 attack into towns.</li>' +
      '<li><b>River:</b> only Infantry can wade in, at −1 defense. Everyone else crosses on the <b>bridges</b>. Cavalry can jump over the river.</li></ul>' +
      '<h2>Tips</h2><ul><li>Infantry on its own can\'t beat infantry: 2 vs 2 bounces. Bring a friend for +1.</li>' +
      '<li>Tanks smash infantry in the open but struggle in forests and towns.</li>' +
      '<li>Cavalry is fragile but can hop around a wall of defenders to reach the Flag.</li>' +
      '<li>Artillery hits from 2–3 tiles away over anything — keep it behind your lines.</li></ul>';
  }

  // ---------------------------------------------------------------- input
  board.addEventListener('click', (e) => {
    audio();
    const r = board.getBoundingClientRect();
    const t = r.width / R.COLS;
    const c = Math.floor((e.clientX - r.left) / t);
    const row = Math.floor((e.clientY - r.top) / t);
    if (!R.onBoard(row, c)) return;
    const i = R.idx(row, c);
    if (phase === 'prep') prepTap(i);
    else battleTap(i);
  });

  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    audio();
    const a = b.dataset.action;
    switch (a) {
      case 'hotseat': sfx('click'); startMatch('hotseat'); break;
      case 'ai': sfx('click'); startMatch('ai', b.dataset.level); break;
      case 'rules': sfx('click'); rulesReturn = 'menu'; screen('rules'); break;
      case 'rules-back':
        sfx('click');
        if (rulesReturn === 'game') { screen('game'); pauseMenu(); } else screen('menu');
        break;
      case 'rules-from-game': sfx('click'); hideCard(); rulesReturn = 'game'; screen('rules'); break;
      case 'sound':
        soundOn = !soundOn;
        localStorage.setItem('st-sound', soundOn ? 'on' : 'off');
        $('#sound-btn').textContent = 'Sound: ' + (soundOn ? 'on' : 'off');
        if (phase !== 'menu') pauseMenu();
        sfx('click');
        break;
      case 'pause': sfx('click'); pauseMenu(); break;
      case 'resume': sfx('click'); paused = false; hideCard(); lastTick = 0; break;
      case 'restart': sfx('click'); if (mode === 'tutorial') startTutorial(lessonIdx); else startMatch(mode, level); break;
      case 'tutorial': sfx('click'); startTutorial(0); break;
      case 'lesson-go': sfx('click'); hideCard(); break;
      case 'lesson-restart': sfx('click'); startTutorial(lessonIdx); break;
      case 'lesson-next': sfx('click'); startTutorial(lessonIdx + 1); break;
      case 'lesson-skip':
        sfx('click');
        if (lessonIdx < T.LESSONS.length - 1) startTutorial(lessonIdx + 1);
        else { token++; phase = 'menu'; hideCard(); screen('menu'); }
        break;
      case 'hint': sfx('click'); showCard('<h2>Hint</h2><p>' + T.LESSONS[lessonIdx].hint + '</p><button class="btn primary" data-action="lesson-go">Got it</button>', 'lesson'); break;
      case 'time':
        timeMs = Number(b.dataset.ms);
        try { localStorage.setItem('st-time', String(timeMs)); } catch (e) { /* ignore */ }
        renderTimeChips();
        sfx('click');
        break;
      case 'rematch': sfx('click'); startMatch(mode, level, true); break;
      case 'quit': sfx('click'); token++; phase = 'menu'; paused = false; hideCard(); screen('menu'); break;
      case 'start-prep': sfx('click'); hideCard(); phase = 'prep'; lastTick = 0; render(); break;
      case 'tray': sfx('click'); traySel = b.dataset.type; render(); break;
      case 'autofill': sfx('click'); R.randomPlace(S, prepSide, tray, rng); tray = []; traySel = null; setInfo('Army placed. Tap units to rearrange, then <b>Ready</b>.'); render(); break;
      case 'ready': sfx('click'); finishPrep(); break;
      case 'end': sfx('click'); endTurn(); break;
    }
  });

  /** Called by the Android app when the back button is pressed. Returns true if handled. */
  window.handleBack = function () {
    if ($('#rules').classList.contains('active')) {
      if (rulesReturn === 'game') { screen('game'); pauseMenu(); } else screen('menu');
      return true;
    }
    if (phase === 'menu') return false;
    if (!overlay.classList.contains('hidden') && paused) { paused = false; hideCard(); lastTick = 0; return true; }
    pauseMenu();
    return true;
  };

  // test hooks (used by the automated browser tests)
  window.__st = {
    state: () => S, phase: () => phase, clocks: () => clocks.slice(),
    start: startMatch, tutorial: startTutorial, lesson: () => lessonIdx, tapTile: (i) => (phase === 'prep' ? prepTap(i) : battleTap(i)),
    setState: (s) => { S = s; render(); },
  };

  function renderTimeChips() {
    $('#time-chips').innerHTML = TIME_OPTIONS.map(([ms, label]) =>
      '<button class="chip' + (ms === timeMs ? ' on' : '') + '" data-action="time" data-ms="' + ms + '">' + label + '</button>').join('');
  }

  $('#sound-btn').textContent = 'Sound: ' + (soundOn ? 'on' : 'off');
  renderTimeChips();
  buildRules();
  layout();
  requestAnimationFrame(loop);
})();

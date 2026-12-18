// Split Chess — main app. Plain ES module, no build step.
// Engine: Stockfish (WASM, single-threaded) in a Web Worker, spoken to via UCI.
import { Chess } from './lib/chess.js';

const $ = s => document.querySelector(s);
const FILES = 'abcdefgh';
const GLYPH = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };
const glyph = t => GLYPH[t] + '\uFE0E'; // \uFE0E forces text (not emoji) rendering
const DEFAULTS = { mode: 'normal', color: 'w', skill: 'max', time: 500, theme: 'dark', hints: false, evalbar: false, sound: true };

// ---------- persistence ----------
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
let S = { ...DEFAULTS, ...load('chess.settings', {}) };

// ---------- game state ----------
let game = new Chess();
let human = 'w';          // human colour in Normal mode (Split mode ignores this)
let flipped = false, sel = null, legal = [], last = null, over = false, thinking = false;
let hintMove = null, token = 0;

// THE KEY RULE. Normal: fixed colour. Split: human is White ONLY for the very
// first move (no moves played yet); afterwards the human is Black for good.
function humanSide() {
  if (S.mode === 'split') return game.history().length === 0 ? 'w' : 'b';
  return human;
}

// ---------- sound (Web Audio, no files) ----------
let actx;
function beep(freq, dur, type = 'sine', vol = 0.15, when = 0) {
  if (!S.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime + when;
    o.type = type; o.frequency.value = freq; o.connect(g); g.connect(actx.destination);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.start(t); o.stop(t + dur);
  } catch {}
}
function sound(m) {
  if (m.san.includes('#') || m.san.includes('+')) { beep(660, .12, 'square', .1); beep(880, .15, 'square', .1, .1); }
  else if (m.captured) { beep(180, .12, 'sawtooth', .18); }
  else beep(420, .06, 'triangle', .2);
}

// ---------- engine (Web Worker + UCI) ----------
let sf, engineReady = false, queued = [];
const jobs = []; // one entry per 'go' sent; each 'bestmove' answers the oldest
function initEngine() {
  sf = new Worker('stockfish/stockfish-19-lite-single.js');
  sf.onmessage = e => onEngine(String(e.data));
  sf.postMessage('uci'); sf.postMessage('isready');
}
function toEngine(fn) { engineReady ? fn() : queued.push(fn); }
function skillValue() { return S.skill === 'max' ? 20 : +S.skill; }
function cancelSearch() { token++; if (jobs.length) sf.postMessage('stop'); }
function search(kind) {
  const job = { token, kind, turn: game.turn(), fen: game.fen() };
  toEngine(() => {
    jobs.push(job);
    sf.postMessage('setoption name Skill Level value ' + (kind === 'hint' ? 20 : skillValue()));
    sf.postMessage('position fen ' + job.fen);
    sf.postMessage('go movetime ' + (kind === 'hint' ? 800 : S.time));
  });
}
function onEngine(line) {
  if (line === 'readyok') { engineReady = true; queued.splice(0).forEach(f => f()); return; }
  const job = jobs[0];
  if (line.startsWith('info') && job && job.token === token) {
    const m = line.match(/score (cp|mate) (-?\d+)/);
    if (m) showEval(job.turn, m[1], +m[2]);
  } else if (line.startsWith('bestmove')) {
    jobs.shift();
    if (!job || job.token !== token || job.fen !== game.fen()) return; // stale result
    const mv = line.split(' ')[1];
    if (!mv || mv === '(none)') return;
    const move = { from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] };
    if (job.kind === 'hint') { hintMove = move; render(); }
    else { thinking = false; doMove(move); }
  }
}
function showEval(turn, kind, v) {
  if (!S.evalbar) return;
  const w = turn === 'w' ? v : -v; // always from White's point of view
  const pct = kind === 'mate' ? (w > 0 ? 100 : 0) : 100 / (1 + Math.exp(-w / 300));
  $('#evalFill').style.height = pct + '%';
  $('#evalNum').textContent = kind === 'mate' ? 'M' + Math.abs(v) : (w / 100).toFixed(1);
}

// ---------- moving ----------
function doMove(m) {
  let r;
  try { r = game.move(m); } catch { return null; }
  if (!r) return null;
  last = [r.from, r.to]; hintMove = null; sel = null; legal = [];
  sound(r);
  // SPLIT MODE SWITCH: first move just made by me (White) -> I am now Black.
  if (S.mode === 'split' && game.history().length === 1) {
    flipped = true;
    toast('Bot now plays White, you play Black');
  }
  save(); render();
  if (!checkOver()) botTurn();
  return r;
}
function botTurn() {
  if (over || game.turn() === humanSide()) return;
  thinking = true; render(); search('bot');
}
function checkOver() {
  let t = '', d = '';
  if (game.isCheckmate()) { const win = game.turn() !== humanSide(); t = 'Checkmate'; d = win ? 'You win!' : 'Stockfish wins.'; }
  else if (game.isStalemate()) { t = 'Draw'; d = 'Stalemate.'; }
  else if (game.isInsufficientMaterial()) { t = 'Draw'; d = 'Insufficient material.'; }
  else if (game.isThreefoldRepetition()) { t = 'Draw'; d = 'Threefold repetition.'; }
  else if (game.isDraw()) { t = 'Draw'; d = '50-move rule.'; }
  if (!t) return false;
  endGame(t, d); return true;
}
function endGame(t, d) {
  over = true; thinking = false; cancelSearch(); save();
  $('#resultTitle').textContent = t; $('#resultText').textContent = d; $('#result').hidden = false;
  $('#status').textContent = t + ' — ' + d; render();
}
function tryMove(from, to) {
  const ms = legal.filter(m => m.from === from && m.to === to);
  if (!ms.length) return;
  if (ms.length > 1) { askPromotion(ms[0].color, p => doMove({ from, to, promotion: p })); }
  else doMove({ from, to });
}
function askPromotion(color, cb) {
  const box = $('#promoChoices'); box.innerHTML = '';
  for (const p of 'qrbn') {
    const b = document.createElement('button');
    b.innerHTML = `<span class="p ${color}" style="font-size:2.4rem">${glyph(p)}</span>`;
    b.onclick = () => { $('#promo').hidden = true; cb(p); };
    box.appendChild(b);
  }
  $('#promo').hidden = false;
}

// ---------- rendering ----------
function render() {
  const b = game.board(), hs = humanSide();
  const kingSq = game.isCheck() ? findKing(b, game.turn()) : null;
  const targets = new Map(legal.filter(m => m.from === sel).map(m => [m.to, m]));
  let h = '';
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const rr = flipped ? 7 - r : r, cc = flipped ? 7 - c : c, sq = FILES[cc] + (8 - rr), p = b[rr][cc];
    let cls = 'sq' + ((rr + cc) % 2 ? ' d' : '');
    if (last && last.includes(sq)) cls += ' last';
    if (sq === sel) cls += ' sel';
    if (sq === kingSq) cls += ' chk';
    if (hintMove && (sq === hintMove.from || sq === hintMove.to)) cls += ' hint';
    if (targets.has(sq)) cls += p ? ' mv cp' : ' mv';
    const edge = (c === 0 ? ` data-r="${8 - rr}"` : '') + (r === 7 ? ` data-f="${FILES[cc]}"` : '');
    h += `<div class="${cls}" data-sq="${sq}"${edge}>${p ? `<span class="p ${p.color}">${glyph(p.type)}</span>` : ''}</div>`;
  }
  $('#board').innerHTML = h;
  // player strips
  const top = flipped ? 'w' : 'b', bot = flipped ? 'b' : 'w';
  strip('#strip-top', top); strip('#strip-bottom', bot);
  // status
  if (!over) {
    const myTurn = game.turn() === hs;
    $('#status').textContent = (thinking ? 'Stockfish is thinking…' : myTurn ? 'Your move' : '…') + (game.isCheck() ? ' — check!' : '');
  }
  // move list
  const hist = game.history(); let ml = '';
  hist.forEach((s, i) => { ml += i % 2 ? s + ' ' : `<span><b>${i / 2 + 1}.</b> ${s} `; if (i % 2 || i === hist.length - 1) ml += '</span>'; });
  const mv = $('#moves'); mv.innerHTML = ml; mv.scrollTop = mv.scrollHeight;
  $('#modeLabel').textContent = S.mode === 'split' ? 'Split mode' : 'Normal game';
  $('#undoBtn').disabled = !hist.length;
  $('#hintBtn').disabled = !S.hints || over || thinking || game.turn() !== hs;
  $('#hintBtn').hidden = !S.hints;
  $('#evalWrap').hidden = !S.evalbar;
}
function findKing(b, color) {
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) { const p = b[r][c]; if (p && p.type === 'k' && p.color === color) return FILES[c] + (8 - r); }
}
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
function strip(sel_, color) {
  // pieces this colour has captured = opponent pieces missing from the board
  const opp = color === 'w' ? 'b' : 'w', have = { p: 0, n: 0, b: 0, r: 0, q: 0 };
  game.board().flat().forEach(p => { if (p && p.color === opp && p.type !== 'k') have[p.type]++; });
  let caps = '';
  for (const t of 'qrbnp') caps += glyph(t).repeat(START[t] - have[t]);
  const who = color === humanSide() ? 'You' : 'Stockfish';
  $(sel_).innerHTML = `<span>${who} (${color === 'w' ? 'White' : 'Black'})</span><span class="cap">${caps}</span>`;
}

// ---------- input: tap-to-move + drag-and-drop (pointer events) ----------
let drag = null;
const boardEl = $('#board');
const sqOf = el => el && el.closest && el.closest('.sq') ? el.closest('.sq').dataset.sq : null;
boardEl.addEventListener('pointerdown', e => {
  if (over || thinking || game.turn() !== humanSide()) return;
  const sq = sqOf(e.target); if (!sq) return;
  if (sel && legal.some(m => m.from === sel && m.to === sq)) { tryMove(sel, sq); return; }
  const p = game.get(sq);
  if (p && p.color === humanSide()) {
    sel = sq; legal = game.moves({ verbose: true }); render();
    drag = { sq, x: e.clientX, y: e.clientY, ghost: null, glyph: glyph(p.type), color: p.color };
    boardEl.setPointerCapture(e.pointerId);
  } else { sel = null; legal = []; render(); }
});
boardEl.addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.ghost && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 8) {
    const g = document.createElement('span');
    g.className = `p ghost-p ${drag.color}`; g.textContent = drag.glyph; document.body.appendChild(g);
    drag.ghost = g;
    const o = boardEl.querySelector(`[data-sq="${drag.sq}"]`); if (o) o.classList.add('drag');
  }
  if (drag.ghost) { drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px'; }
});
const endDrag = e => {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.ghost) {
    d.ghost.remove();
    const to = sqOf(document.elementFromPoint(e.clientX, e.clientY));
    if (to && to !== d.sq && legal.some(m => m.from === d.sq && m.to === to)) { tryMove(d.sq, to); return; }
    render();
  }
};
boardEl.addEventListener('pointerup', endDrag);
boardEl.addEventListener('pointercancel', endDrag);

// ---------- buttons ----------
$('#undoBtn').onclick = () => {
  if (!game.history().length) return;
  cancelSearch(); thinking = false; over = false; $('#result').hidden = true; hintMove = null;
  game.undo();
  // keep undoing until it is the human's turn again (undoes bot + my move)
  while (game.history().length > 0 && game.turn() !== humanSide()) game.undo();
  const h = game.history({ verbose: true }); last = h.length ? [h[h.length - 1].from, h[h.length - 1].to] : null;
  if (S.mode === 'split' && game.history().length === 0) flipped = false; // back to move 1 as White
  sel = null; legal = []; save(); render(); botTurn(); // bot moves if it is first to move (e.g. I'm Black)
};
$('#flipBtn').onclick = () => { flipped = !flipped; save(); render(); };
$('#hintBtn').onclick = () => { $('#hintBtn').disabled = true; search('hint'); };
$('#resignBtn').onclick = () => { if (!over && confirm('Resign this game?')) endGame('Resigned', 'You resigned.'); };
$('#newBtn').onclick = () => { if (over || confirm('Leave this game?')) showStart(); };
$('#resNew').onclick = () => { $('#result').hidden = true; showStart(); };
$('#resClose').onclick = () => { $('#result').hidden = true; };
$('#soundBtn').onclick = () => { S.sound = !S.sound; store('chess.settings', S); toast(S.sound ? 'Sound on' : 'Sound off'); };
document.querySelectorAll('.themeBtn').forEach(b => b.onclick = () => { S.theme = S.theme === 'dark' ? 'light' : 'dark'; applyTheme(); store('chess.settings', S); });
function applyTheme() {
  document.documentElement.dataset.theme = S.theme;
  document.querySelector('meta[name=theme-color]').content = S.theme === 'dark' ? '#101615' : '#eaf0ee';
}
let toastT;
function toast(t) { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => e.hidden = true, 3500); }

// ---------- start screen ----------
function syncStart() {
  document.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.v === String(S[g.dataset.key]))));
  $('#colorGroup').hidden = S.mode === 'split'; // Split mode: colour is fixed by the rules
  $('#skill').value = S.skill; $('#time').value = S.time;
  $('#hints').checked = S.hints; $('#evalbar').checked = S.evalbar; $('#sound').checked = S.sound;
  $('#resumeBtn').hidden = !(load('chess.game', null) && !load('chess.game', {}).over);
}
document.querySelectorAll('.seg button').forEach(b => b.onclick = () => { S[b.parentElement.dataset.key] = b.dataset.v; syncStart(); });
function showStart() { cancelSearch(); $('#game').hidden = true; $('#start').hidden = false; syncStart(); }
function readStart() {
  S.skill = $('#skill').value; S.time = +$('#time').value;
  S.hints = $('#hints').checked; S.evalbar = $('#evalbar').checked; S.sound = $('#sound').checked;
  store('chess.settings', S);
}
$('#startBtn').onclick = () => {
  readStart(); beep(1, .01, 'sine', 0.001); // unlock audio on iOS
  cancelSearch(); game = new Chess(); over = false; thinking = false; last = null; sel = null; legal = []; hintMove = null;
  if (S.mode === 'split') { human = 'w'; flipped = false; }
  else { human = S.color === 'r' ? (Math.random() < .5 ? 'w' : 'b') : S.color; flipped = human === 'b'; }
  $('#evalFill').style.height = '50%'; $('#evalNum').textContent = '';
  enterGame(); save(); botTurn(); // bot moves first only if I chose Black
};
$('#resumeBtn').onclick = () => {
  readStart(); const g = load('chess.game', null); if (!g) return;
  restore(g); enterGame(); botTurn();
};
function enterGame() { $('#start').hidden = true; $('#game').hidden = false; $('#result').hidden = true; render(); }
function save() { store('chess.game', { mode: S.mode, human, flipped, pgn: game.pgn(), over, last }); }
function restore(g) {
  S.mode = g.mode; human = g.human; flipped = g.flipped; over = !!g.over; last = g.last || null;
  game = new Chess(); if (g.pgn) game.loadPgn(g.pgn);
  thinking = false; sel = null; legal = [];
}

// ---------- boot ----------
applyTheme(); initEngine();
const saved = load('chess.game', null);
if (saved && !saved.over) { restore(saved); enterGame(); botTurn(); } else showStart();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
// legal moves are refreshed whenever the selection changes (see pointerdown)

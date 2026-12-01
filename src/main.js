import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.brown.css';
import 'chessground/assets/chessground.cburnett.css';
import './style.css';
import { Chessground } from 'chessground';
import { Chess } from 'chess.js';
import { MODELS, DEFAULT_MODEL, CLAUDE_LEVELS, SF_LEVELS, ENGINE_URL, EVAL_MOVETIME, ANALYSIS_MOVETIME } from './config.js';
import * as L from './logic.js';
import { callClaude, ApiError } from './claude.js';
import { Engine } from './engine.js';
import { moveFeedback, unlockAudio } from './feedback.js';

const $ = (id) => document.getElementById(id);
const K = { key: 'chess.apiKey', settings: 'chess.settings', game: 'chess.game', history: 'chess.history', totals: 'chess.totals' };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));

let apiKey = localStorage.getItem(K.key) || '';
const settings = {
  claudeComments: true, sfComments: false, commentModel: DEFAULT_MODEL, evalBar: true, sound: true,
  mode: 'claude', model: DEFAULT_MODEL, claudeLevel: 'normal', sfLevel: 'medium', elo: 1800, color: 'w',
  ...load(K.settings, {}),
};
let totals = load(K.totals, { in: 0, out: 0, cost: 0 });
let game = load(K.game, null);
let token = 0; // растёт при каждом изменении партии: устаревшие ответы ИИ отбрасываются
let busy = false;
const evalCache = new Map(); // fen -> оценка за белых
const engine = new Engine(ENGINE_URL);

const persist = () => save(K.game, game);
const saveSettings = () => save(K.settings, settings);
const current = () => L.replay(game.moves);
const opponentLabel = (g) => g.mode === 'claude'
  ? `Claude ${MODELS[g.model].label}`
  : `Stockfish ${g.level === 'elo' ? 'Elo ' + g.elo : SF_LEVELS[g.level].label}`;
const randomMove = (chess) => { const m = chess.moves(); return m[Math.floor(Math.random() * m.length)]; };

// ---------- доска ----------
const cg = Chessground($('board'), {
  coordinates: true,
  autoCastle: true,
  animation: { duration: 200 },
  highlight: { lastMove: true, check: true },
  movable: { free: false, showDests: true, events: { after: onUserMove } },
  premovable: { enabled: false },
  draggable: { showGhost: true },
  drawable: { enabled: false },
});

// Что показано на доске: партия из истории (review) или текущая; viewPly = номер полухода при просмотре
let viewPly = null;
let review = null;
const shown = () => review || game;
const shownPly = () => viewPly ?? shown().moves.length;
const displayed = () => L.replay(shown().moves.slice(0, shownPly()));

function render() {
  const g = shown();
  if (!g) return;
  const full = L.replay(g.moves);
  const hist = full.history({ verbose: true });
  const ply = shownPly();
  const chess = ply === g.moves.length ? full : displayed();
  const last = hist[ply - 1];
  const live = !review && ply === g.moves.length;
  const myTurn = live && !g.result && !busy && chess.turn() === g.player;
  cg.set({
    orientation: L.colorName(g.player),
    fen: chess.fen(),
    turnColor: L.colorName(chess.turn()),
    lastMove: last ? [last.from, last.to] : undefined,
    check: chess.inCheck(),
    movable: { color: L.colorName(g.player), dests: myTurn ? L.destsOf(chess) : new Map() },
    drawable: { autoShapes: shapes(g, ply, chess.fen(), live) },
  });

  $('matchup').textContent = review
    ? `Из истории: ${review.title}`
    : `Вы (${g.player === 'w' ? 'белые' : 'чёрные'}) против ${opponentLabel(g)}`;
  const t = review ? null : g.tokens;
  $('cost').textContent = t && t.in + t.out ? `${t.in + t.out} ток · $${t.cost.toFixed(4)}` : '';

  const st = $('status');
  st.classList.toggle('thinking', busy && !review);
  const viewing = ply < g.moves.length ? `Просмотр: ход ${ply} из ${g.moves.length}. ` : '';
  if (review) st.textContent = viewing + resultTitle(g) + ': ' + g.result.reason;
  else if (busy) st.textContent = viewing + (g.mode === 'claude' ? 'Claude' : 'Stockfish') + ' думает';
  else if (viewing && !mistakeNote(g, ply)) st.textContent = viewing + 'Нажми » чтобы вернуться';
  else if (g.result) st.textContent = resultTitle(g) + ': ' + g.result.reason;
  else if (chess.turn() === g.player) st.textContent = chess.inCheck() ? 'Ваш ход. Шах!' : 'Ваш ход';
  else st.textContent = 'Ход соперника';
  if (mistakeNote(g, ply)) st.textContent = viewing + mistakeNote(g, ply);

  const c = $('comment');
  c.hidden = !!review || !g.comment;
  if (!c.hidden) { c.textContent = g.comment.text; c.classList.toggle('random', !!g.comment.random); }

  $('review-bar').hidden = !review;
  $('btn-review-analyze').hidden = !review || !!review.marks;
  $('btn-undo').disabled = !!review || !!g.result || L.undoForPlayer(g.moves, g.player).length === g.moves.length;
  $('btn-resign').disabled = !!review || !!g.result || g.moves.length === 0;
  $('btn-hint').disabled = !myTurn;
  $('nav-first').disabled = $('nav-prev').disabled = ply === 0;
  $('nav-next').disabled = $('nav-last').disabled = ply === g.moves.length;
  renderMoves(hist.map((m) => m.san), g.marks, ply);
  renderEvalBar();
}

// Стрелки: зелёная = подсказка или лучший ход вместо ошибки, красная = сыгранный ход-ошибка
let hint = null; // {fen, orig, dest}
function shapes(g, ply, fen, live) {
  if (live && hint?.fen === fen) return [{ orig: hint.orig, dest: hint.dest, brush: 'green' }];
  const best = g.marks?.[ply - 1] && g.best?.[ply - 1];
  const a = best && L.arrowOf(g.moves, ply - 1, best);
  return a ? [{ orig: a.orig, dest: a.dest, brush: 'green' }] : [];
}
function mistakeNote(g, ply) {
  const mark = g.marks?.[ply - 1];
  const best = g.best?.[ply - 1];
  return mark && best ? `${g.moves[ply - 1]}${mark} Лучше было ${best} (зелёная стрелка).` : '';
}

async function showHint() {
  const fen = current().fen();
  const btn = $('btn-hint');
  btn.disabled = true;
  btn.textContent = 'Думаю…';
  try {
    const r = await engine.search(fen, { skill: 20, movetime: 1000 });
    if (r.uci && current().fen() === fen) {
      hint = { fen, orig: r.uci.slice(0, 2), dest: r.uci.slice(2, 4) };
      game.hints = (game.hints || 0) + 1;
      persist();
    }
  } catch (e) {
    showError('Подсказка не удалась: ' + e.message);
  }
  btn.textContent = 'Подсказка';
  render();
}
$('btn-hint').onclick = showHint;

function renderMoves(sans, marks, ply) {
  const ol = $('moves');
  ol.innerHTML = '';
  for (let i = 0; i < sans.length; i += 2) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="num">${i / 2 + 1}.</span>`;
    for (const j of [i, i + 1]) {
      const s = document.createElement('span');
      if (j < sans.length) {
        const mark = marks?.[j] || '';
        s.textContent = sans[j] + mark;
        s.dataset.ply = j + 1;
        if (mark === '??') s.className = 'm-blunder';
        if (mark === '?') s.className = 'm-mistake';
        if (j === ply - 1) s.classList.add('last');
      }
      li.appendChild(s);
    }
    ol.appendChild(li);
  }
}

function goPly(p) {
  const n = shown().moves.length;
  p = Math.max(0, Math.min(n, p));
  viewPly = p === n ? null : p;
  render();
  updateEval();
}
$('moves').onclick = (e) => { if (e.target.dataset.ply) goPly(+e.target.dataset.ply); };
$('nav-first').onclick = () => goPly(0);
$('nav-prev').onclick = () => goPly(shownPly() - 1);
$('nav-next').onclick = () => goPly(shownPly() + 1);
$('nav-last').onclick = () => goPly(Infinity);

// ---------- шкала оценки ----------
let barCp = null;
function renderEvalBar() {
  const bar = $('evalbar');
  if (bar.hidden !== !settings.evalBar) bar.hidden = !settings.evalBar;
  bar.classList.toggle('flip', shown()?.player === 'b');
  if (barCp == null) return;
  const pct = 50 + 50 * (2 / (1 + Math.exp(-barCp / 400)) - 1);
  $('evalfill').style.height = pct + '%';
  $('evaltext').textContent = L.evalText(barCp);
}

async function evalWhite(fen) {
  if (evalCache.has(fen)) return evalCache.get(fen);
  const s = await engine.evaluate(fen, EVAL_MOVETIME);
  const v = L.toWhiteCp(s, fen.split(' ')[1]);
  evalCache.set(fen, v);
  return v;
}

async function updateEval() {
  if (!settings.evalBar || !shown()) return;
  const fen = displayed().fen();
  try {
    const v = await evalWhite(fen);
    if (shown() && displayed().fen() === fen) { barCp = v; renderEvalBar(); }
  } catch { /* шкала не критична */ }
}

// ---------- ходы ----------
function onUserMove(orig, dest) {
  const chess = current();
  const cands = chess.moves({ verbose: true }).filter((m) => m.from === orig && m.to === dest);
  if (!cands.length) return render();
  if (cands[0].promotion) {
    askPromotion(chess.turn()).then((p) => (p ? applyMove(cands.find((m) => m.promotion === p).san) : render()));
    return;
  }
  applyMove(cands[0].san);
}

function applyMove(san) {
  game.moves.push(san);
  token++;
  viewPly = null;
  const chess = current();
  game.result = L.gameResult(chess);
  persist();
  if (!review) {
    render();
    updateEval();
    if (settings.sound) moveFeedback(chess.history({ verbose: true }).at(-1));
  }
  if (game.result) finish();
  else maybeAiTurn();
}

async function maybeAiTurn() {
  const chess = current();
  if (!game || game.result || busy || chess.turn() === game.player) return;
  const my = token;
  busy = true;
  hideError();
  render();
  try {
    const r = game.mode === 'claude' ? await claudeMove(chess, my) : await engineMove(chess);
    if (my !== token) return;
    busy = false;
    if (r.comment !== undefined) game.comment = r.comment ? { text: r.comment, random: !!r.random } : null;
    applyMove(r.san);
    if (game.mode === 'stockfish' && !game.result) commentate(game.id);
  } catch (e) {
    if (my !== token) return;
    busy = false;
    showError(e.message || String(e), true);
    render();
  }
}

function addUsage(usage, model, gid) {
  const u = L.costOf(usage, model);
  totals = { in: totals.in + u.in, out: totals.out + u.out, cost: totals.cost + u.cost };
  save(K.totals, totals);
  if (game && game.id === gid) {
    game.tokens = { in: game.tokens.in + u.in, out: game.tokens.out + u.out, cost: game.tokens.cost + u.cost };
    persist();
  }
}

async function claudeMove(chess, my) {
  if (!apiKey) throw new ApiError('Нет API-ключа. Добавь его в настройках.');
  const gid = game.id;
  const legal = chess.moves({ verbose: true });
  const comments = settings.claudeComments;
  const { system, user } = L.buildClaudePrompt({ chess, aiColor: chess.turn(), level: game.level, comments });
  const messages = [{ role: 'user', content: user }];
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await callClaude({ apiKey, model: game.model, system, messages });
    addUsage(r.usage, game.model, gid);
    if (my !== token) return {};
    const p = r.refusal ? { error: 'модель отказалась отвечать' } : L.parseClaudeMove(r.text, legal);
    if (p.san) return { san: p.san, comment: comments ? p.comment : null };
    console.warn('Claude ответил мусором:', r.text, p.error);
    messages.push(
      { role: 'assistant', content: r.text || '(пусто)' },
      { role: 'user', content: `Ошибка: ${p.error}. Ответь только JSON, ход строго из списка: ${chess.moves().join(', ')}` },
    );
  }
  return { san: randomMove(chess), comment: 'Claude затупил, ход случайный', random: true };
}

async function engineMove(chess) {
  const lv = SF_LEVELS[game.level];
  const r = await engine.search(chess.fen(), {
    skill: lv.skill,
    elo: game.level === 'elo' ? game.elo : null,
    movetime: lv.movetime,
  });
  const m = r.uci && chess.moves({ verbose: true }).find((x) => x.from + x.to + (x.promotion || '') === r.uci);
  if (!m) throw new Error(`Stockfish вернул странный ход: ${r.uci}`);
  return { san: m.san };
}

async function commentate(gid) {
  if (!settings.sfComments || !apiKey) return;
  const chess = current();
  const fens = [];
  const c = new Chess();
  for (const m of game.moves) { fens.push(c.fen()); c.move(m); }
  const h = chess.history();
  if (h.length < 2) return;
  const sign = game.player === 'w' ? 1 : -1;
  const fmt = (v) => (v == null ? 'неизвестно' : L.evalText(sign * v));
  let now = null;
  try { now = await evalWhite(chess.fen()); } catch { /* без оценки */ }
  const before = evalCache.get(fens[fens.length - 1]); // до моего хода
  const model = settings.commentModel;
  try {
    const r = await callClaude({
      apiKey, model, maxTokens: MODELS[model].commentTokens,
      system: 'Ты язвительный шахматный комментатор. Человек играет против Stockfish. Ответь ОДНОЙ короткой саркастичной фразой на русском (до 15 слов), без кавычек. Подъёбывай человека за зевки и слабые ходы, можно с лёгким матом. Хвали редко и неохотно.',
      messages: [{
        role: 'user',
        content: [
          `FEN: ${chess.fen()}`,
          `Человек играет ${L.colorRu(game.player)}.`,
          `Ход человека: ${h[h.length - 2]}`,
          `Ответ Stockfish: ${h[h.length - 1]}`,
          `Оценка Stockfish с точки зрения человека (в пешках): до его хода ${fmt(before)}, сейчас ${fmt(now)}.`,
        ].join('\n'),
      }],
    });
    addUsage(r.usage, model, gid);
    if (game.id !== gid || !r.text.trim()) return;
    game.comment = { text: r.text.trim().slice(0, 300) };
  } catch (e) {
    if (game.id !== gid) return;
    game.comment = { text: 'Комментатор молчит: ' + e.message, random: true };
  }
  persist();
  render();
}

// ---------- партия ----------
function newGame() {
  const player = settings.color === 'r' ? (Math.random() < 0.5 ? 'w' : 'b') : settings.color;
  game = {
    id: Date.now(),
    date: new Date().toISOString(),
    mode: settings.mode,
    model: settings.model,
    level: settings.mode === 'claude' ? settings.claudeLevel : settings.sfLevel,
    elo: settings.mode === 'stockfish' && settings.sfLevel === 'elo' ? settings.elo : null,
    player,
    moves: [],
    comment: null,
    tokens: { in: 0, out: 0, cost: 0 },
    result: null,
    marks: null,
  };
  token++;
  busy = false;
  viewPly = null;
  barCp = 0;
  hideError();
  persist();
  render();
  updateEval();
  maybeAiTurn();
}

function undo() {
  if (!game || game.result) return;
  const nm = L.undoForPlayer(game.moves, game.player);
  if (nm.length === game.moves.length) return;
  game.moves = nm;
  game.comment = null;
  token++;
  busy = false;
  viewPly = null;
  hideError();
  persist();
  render();
  updateEval();
}

function resign() {
  if (!game || game.result || !confirm('Сдаться?')) return;
  token++;
  busy = false;
  viewPly = null;
  game.result = { winner: game.player === 'w' ? 'b' : 'w', reason: 'Вы сдались' };
  persist();
  render();
  finish();
}

const outcome = (g) => (g.result.winner == null ? 'draw' : g.result.winner === g.player ? 'win' : 'loss');
const resultTitle = (g) => ({ win: 'Победа', loss: 'Поражение', draw: 'Ничья' })[outcome(g)];
const pgnOf = (g) => {
  const me = 'Я';
  const opp = opponentLabel(g);
  return L.buildPgn(g, g.player === 'w' ? me : opp, g.player === 'w' ? opp : me);
};

function finish() {
  if (!game.recorded) {
    const hist = load(K.history, []);
    hist.unshift({
      id: game.id, date: game.date, mode: game.mode, opponent: opponentLabel(game),
      group: game.mode === 'claude' ? MODELS[game.model].label : (game.level === 'elo' ? 'По Elo' : SF_LEVELS[game.level].label),
      outcome: outcome(game), reason: game.result.reason, pgn: pgnOf(game), cost: game.tokens.cost,
      player: game.player, moves: game.moves.slice(), marks: game.marks, best: game.best,
    });
    save(K.history, hist.slice(0, 300));
    game.recorded = true;
    persist();
  }
  showResult();
}

function showResult() {
  $('result-title').textContent = resultTitle(game);
  $('result-reason').textContent = `${game.result.reason} · ${opponentLabel(game)} · ходов: ${Math.ceil(game.moves.length / 2)}${game.hints ? ` · подсказок: ${game.hints}` : ''}`;
  $('analysis-status').textContent = game.marks ? analysisSummary(game.marks) : '';
  $('btn-analyze').hidden = !!game.marks || game.moves.length === 0;
  $('btn-analyze').disabled = false;
  $('dlg-result').showModal();
}

function analysisSummary(marks) {
  const b = marks.filter((m) => m === '??').length;
  const m = marks.filter((x) => x === '?').length;
  return `Анализ: зевков (??) ${b}, ошибок (?) ${m}. Тапни по отмеченному ходу, чтобы увидеть, как было лучше.`;
}

// g: текущая партия или партия из истории; out: куда писать прогресс
async function analyze(g, btn, out) {
  btn.disabled = true;
  const c = new Chess();
  const evals = [];
  const bests = [];
  try {
    for (let i = 0; i <= g.moves.length; i++) {
      if (i > 0) c.move(g.moves[i - 1]);
      out.textContent = `Stockfish смотрит партию: ${i}/${g.moves.length}`;
      const r = await engine.search(c.fen(), { skill: 20, movetime: ANALYSIS_MOVETIME });
      evals.push(L.toWhiteCp(r.score, c.turn()));
      bests.push(L.sanFromUci(c.fen(), r.uci));
      if (shown() !== g && game !== g) return;
    }
    g.marks = L.analysisMarks(evals, g.player);
    g.best = g.marks.map((m, i) => (m ? bests[i] : ''));
    if (g === game) persist();
    const hist = load(K.history, []);
    const h = hist.find((x) => x.id === g.id);
    if (h) { h.marks = g.marks; h.best = g.best; save(K.history, hist); }
    render();
    out.textContent = analysisSummary(g.marks);
    btn.hidden = true;
  } catch (e) {
    out.textContent = 'Анализ не удался: ' + e.message;
    btn.disabled = false;
  }
}

// ---------- просмотр партии из истории ----------
function openReview(h) {
  let { moves, player } = h;
  if (!moves) { // записи до этой версии хранили только PGN
    const c = new Chess();
    c.loadPgn(h.pgn);
    moves = c.history();
    player = /\[White "Я"\]/.test(h.pgn) ? 'w' : 'b';
  }
  const other = player === 'w' ? 'b' : 'w';
  const winner = h.outcome === 'draw' ? null : h.outcome === 'win' ? player : other;
  const date = new Date(h.date).toLocaleDateString('ru-RU');
  review = { id: h.id, moves, player, marks: h.marks || null, best: h.best || null, result: { winner, reason: h.reason }, title: `${date}, ${h.opponent}` };
  viewPly = null;
  $('dlg-history').close();
  render();
  updateEval();
}

function closeReview() {
  review = null;
  viewPly = null;
  render();
  updateEval();
}

// ---------- ошибки ----------
function showError(msg, retry) {
  $('error-text').textContent = msg;
  $('btn-retry').hidden = !retry;
  $('error').hidden = false;
}
function hideError() { $('error').hidden = true; }

// ---------- превращение ----------
function askPromotion(color) {
  const dlg = $('dlg-promo');
  return new Promise((resolve) => {
    const box = $('promo-pieces');
    box.innerHTML = '';
    for (const [p, role] of [['q', 'queen'], ['r', 'rook'], ['b', 'bishop'], ['n', 'knight']]) {
      const b = document.createElement('button');
      b.innerHTML = `<span class="cg-wrap"><piece class="${role} ${L.colorName(color)}"></piece></span>`;
      b.onclick = () => { dlg.close(); resolve(p); };
      box.appendChild(b);
    }
    $('btn-promo-cancel').onclick = () => { dlg.close(); resolve(null); };
    dlg.oncancel = () => resolve(null);
    dlg.showModal();
  });
}

// ---------- копирование ----------
async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    const old = btn.textContent;
    btn.textContent = 'Скопировано';
    setTimeout(() => { btn.textContent = old; }, 1500);
  } catch {
    prompt('Скопируй PGN:', text);
  }
}

// ---------- настройки ----------
function fillSelect(sel, obj, value) {
  sel.innerHTML = Object.entries(obj).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  sel.value = value;
}

function renderSettings() {
  $('key-status').textContent = apiKey ? `Ключ сохранён: …${apiKey.slice(-4)}` : 'Ключа нет.';
  $('set-key').value = '';
  $('set-claude-comments').checked = settings.claudeComments;
  $('set-sf-comments').checked = settings.sfComments;
  $('set-evalbar').checked = settings.evalBar;
  $('set-sound').checked = settings.sound;
  fillSelect($('set-comment-model'), MODELS, settings.commentModel);
  $('totals').textContent = `За всё время: ${totals.in} ток. вход, ${totals.out} ток. выход, ≈ $${totals.cost.toFixed(4)}`;
}

$('btn-settings').onclick = () => { renderSettings(); $('dlg-settings').showModal(); };
$('btn-key-save').onclick = () => {
  const v = $('set-key').value.trim();
  if (!v) return;
  apiKey = v;
  localStorage.setItem(K.key, v);
  renderSettings();
};
$('btn-key-del').onclick = () => {
  if (!confirm('Удалить ключ с этого устройства?')) return;
  apiKey = '';
  localStorage.removeItem(K.key);
  renderSettings();
};
$('set-claude-comments').onchange = (e) => { settings.claudeComments = e.target.checked; saveSettings(); };
$('set-sf-comments').onchange = (e) => { settings.sfComments = e.target.checked; saveSettings(); };
$('set-comment-model').onchange = (e) => { settings.commentModel = e.target.value; saveSettings(); };
$('set-sound').onchange = (e) => { settings.sound = e.target.checked; saveSettings(); };
$('set-evalbar').onchange = (e) => { settings.evalBar = e.target.checked; saveSettings(); render(); updateEval(); };
$('btn-settings-close').onclick = () => {
  $('dlg-settings').close();
  if (!game) openNewGame();
};

// ---------- новая партия ----------
function renderNewGame() {
  for (const b of $('new-mode').children) b.classList.toggle('on', b.dataset.v === settings.mode);
  for (const b of $('new-color').children) b.classList.toggle('on', b.dataset.v === settings.color);
  $('new-claude').hidden = settings.mode !== 'claude';
  $('new-sf').hidden = settings.mode !== 'stockfish';
  $('new-nokey').hidden = !!apiKey;
  $('btn-new-start').disabled = settings.mode === 'claude' && !apiKey;
  $('new-elo-wrap').hidden = settings.sfLevel !== 'elo';
  $('new-elo').value = settings.elo;
  $('new-elo-val').textContent = settings.elo;
}
function openNewGame() {
  fillSelect($('new-model'), MODELS, settings.model);
  fillSelect($('new-claude-level'), CLAUDE_LEVELS, settings.claudeLevel);
  fillSelect($('new-sf-level'), SF_LEVELS, settings.sfLevel);
  renderNewGame();
  $('dlg-new').showModal();
}
$('new-mode').onclick = (e) => { if (e.target.dataset.v) { settings.mode = e.target.dataset.v; renderNewGame(); } };
$('new-color').onclick = (e) => { if (e.target.dataset.v) { settings.color = e.target.dataset.v; renderNewGame(); } };
$('new-model').onchange = (e) => { settings.model = e.target.value; };
$('new-claude-level').onchange = (e) => { settings.claudeLevel = e.target.value; };
$('new-sf-level').onchange = (e) => { settings.sfLevel = e.target.value; renderNewGame(); };
$('new-elo').oninput = (e) => { settings.elo = +e.target.value; $('new-elo-val').textContent = settings.elo; };
$('btn-new-cancel').onclick = () => $('dlg-new').close();
$('btn-new-start').onclick = () => { saveSettings(); $('dlg-new').close(); newGame(); };

$('btn-new').onclick = () => {
  if (review) closeReview();
  if (game && !game.result && game.moves.length && !confirm('Бросить текущую партию? Она не попадёт в статистику.')) return;
  openNewGame();
};
$('btn-undo').onclick = undo;
$('btn-resign').onclick = resign;
$('btn-retry').onclick = () => { hideError(); maybeAiTurn(); };
$('btn-analyze').onclick = () => analyze(game, $('btn-analyze'), $('analysis-status'));
$('btn-review-analyze').onclick = () => analyze(review, $('btn-review-analyze'), $('status'));
$('btn-review-close').onclick = closeReview;
$('btn-copy-pgn').onclick = (e) => copyText(pgnOf(game), e.target);
$('btn-result-new').onclick = () => { $('dlg-result').close(); openNewGame(); };
$('btn-result-close').onclick = () => $('dlg-result').close();
$('status').onclick = () => { if (!review && viewPly == null && game?.result) showResult(); };

// ---------- история и статистика ----------
function renderHistory() {
  const hist = load(K.history, []);
  const groups = new Map();
  for (const h of hist) {
    const key = (h.mode === 'claude' ? 'Claude · ' : 'Stockfish · ') + h.group;
    const s = groups.get(key) || { win: 0, loss: 0, draw: 0 };
    s[h.outcome]++;
    groups.set(key, s);
  }
  const rows = [...groups.entries()].sort().map(([k, s]) =>
    `<tr><td>${k}</td><td class="n">${s.win}</td><td class="n">${s.loss}</td><td class="n">${s.draw}</td></tr>`).join('');
  $('stats').innerHTML = rows
    ? `<table><tr><th>Соперник</th><th class="n">В</th><th class="n">П</th><th class="n">Н</th></tr>${rows}</table>`
    : '<p class="muted">Пока нет сыгранных партий.</p>';
  const list = $('history-list');
  list.innerHTML = '';
  for (const h of hist.slice(0, 100)) {
    const d = document.createElement('div');
    d.className = 'game-item';
    const res = { win: 'Победа', loss: 'Поражение', draw: 'Ничья' }[h.outcome];
    d.innerHTML = `<div>${new Date(h.date).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })} · ${h.opponent}</div>
      <div><b class="res-${h.outcome}">${res}</b> <span class="muted">(${h.reason}${h.cost ? `, $${h.cost.toFixed(4)}` : ''})</span></div>
      <div class="row"><button class="small">Открыть</button><button class="small">Скопировать PGN</button></div>`;
    const [openBtn, copyBtn] = d.querySelectorAll('button');
    openBtn.onclick = () => openReview(h);
    copyBtn.onclick = (e) => copyText(h.pgn, e.target);
    list.appendChild(d);
  }
}
$('btn-history').onclick = () => { renderHistory(); $('dlg-history').showModal(); };
$('btn-history-close').onclick = () => $('dlg-history').close();

// ---------- старт ----------
document.addEventListener('pointerdown', unlockAudio, { passive: true });
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

if (game) {
  render();
  updateEval();
  if (!game.result) maybeAiTurn();
} else if (!apiKey) {
  renderSettings();
  $('dlg-settings').showModal();
} else {
  openNewGame();
}

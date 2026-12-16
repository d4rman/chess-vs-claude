// Экран «Дебюты»: список, просмотр варианта с пояснениями, тренировка (игрок вводит ходы своей стороны)
import { Chessground } from 'chessground';
import { freshBounds } from './cgbounds.js';
import { Chess } from 'chess.js';
import { OPENINGS } from './openings.js';
import { moveFeedback } from './feedback.js';

const $ = (id) => document.getElementById(id);
const KEY = 'chess.openings';
const progress = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })();
const saveProgress = () => { localStorage.setItem(KEY, JSON.stringify(progress)); D?.changed?.(); };
// после слияния с аккаунтом
export function setProgress(p) {
  for (const k of Object.keys(progress)) delete progress[k];
  Object.assign(progress, p);
  localStorage.setItem(KEY, JSON.stringify(progress));
}

let D; // {showTab(t), sound(), changed()}
let cg = null;
let op = null; // открытый дебют
let sans = [];
let ply = 0;
let train = null; // {errors, done} во время тренировки
let filter = 'all';
let wait = 0; // отменяет отложенный ход соперника
let ext = null; // дебют не из списка (челлендж): {back(), onPass()}

export function initOpenings(deps) {
  D = deps;
  $('op-filter').onclick = (e) => { const v = e.target.closest('[data-v]')?.dataset.v; if (v) { filter = v; renderList(); } };
  $('op-back').onclick = () => { stopTrain(); if (ext) ext.back(); else showList(); };
  $('op-list-back').onclick = () => D.showTab('more');
  $('op-first').onclick = () => go(0);
  $('op-prev').onclick = () => go(ply - 1);
  $('op-next').onclick = () => go(ply + 1);
  $('op-last').onclick = () => go(sans.length);
  $('op-train').onclick = () => (train ? stopTrain() : startTrain());
  $('op-moves').onclick = (e) => { const t = e.target.closest('[data-ply]'); if (t && !train) go(+t.dataset.ply); };
}

export function showList() {
  ext = null;
  D.showTab('openings');
  renderList();
}

function renderList() {
  for (const b of $('op-filter').children) b.classList.toggle('on', b.dataset.v === filter);
  const list = OPENINGS.filter((o) => filter === 'all' || (filter === 'gambit' ? o.gambit : o.side === filter));
  const el = $('op-list');
  el.innerHTML = '';
  for (const o of list) {
    const b = document.createElement('button');
    b.className = 'person';
    const p = progress[o.id];
    const first = o.moves.split(' ').slice(0, 6);
    const line = first.map((m, i) => (i % 2 ? m : `${i / 2 + 1}.${m}`)).join(' ');
    b.innerHTML = `<div class="ava${o.side === 'w' ? '' : ' white'}"><span class="cg-wrap"><piece class="king ${o.side === 'w' ? 'white' : 'black'}"></piece></span></div>
      <div class="grow"><b>${o.name}</b><div class="tag">${o.side === 'w' ? 'За белых' : 'За чёрных'}${o.gambit ? ' · гамбит' : ''} · ${line}…</div></div>
      ${p?.learned ? '<span class="res-win">✓</span>' : '<span class="muted">›</span>'}`;
    b.onclick = () => openOpening(o);
    el.appendChild(b);
  }
}

// Тренировка дебюта из челленджа: o = {id, name, side, moves, about?}; onPass, когда вариант пройден без ошибок
export function learnOpening(o, cb) {
  openOpening({ notes: {}, about: '', ...o });
  ext = cb;
  startTrain();
}

function openOpening(o) {
  ext = null;
  op = o;
  sans = o.moves.split(' ');
  train = null;
  D.showTab('opening');
  $('op-name').textContent = o.name;
  $('op-about').textContent = o.about;
  if (!cg) {
    freshBounds($('op-board'), () => cg);
    cg = Chessground($('op-board'), {
      coordinates: true,
      animation: { duration: 250 },
      highlight: { lastMove: true, check: true },
      movable: { free: false, showDests: true, events: { after: onMove } },
      premovable: { enabled: false },
      drawable: { enabled: false },
    });
  }
  go(0);
}

const position = (n) => {
  const c = new Chess();
  for (const m of sans.slice(0, n)) c.move(m);
  return c;
};
const myTurn = () => (ply % 2 === 0) === (op.side === 'w');

function render(arrow = null) {
  const c = position(ply);
  const last = c.history({ verbose: true }).at(-1);
  const canMove = train && !train.done && ply < sans.length && myTurn();
  const dests = new Map();
  if (canMove) for (const m of c.moves({ verbose: true })) dests.set(m.from, [...(dests.get(m.from) || []), m.to]);
  cg.set({
    orientation: op.side === 'w' ? 'white' : 'black',
    fen: c.fen(),
    turnColor: c.turn() === 'w' ? 'white' : 'black',
    lastMove: last ? [last.from, last.to] : undefined,
    check: c.inCheck(),
    movable: { color: op.side === 'w' ? 'white' : 'black', dests },
    drawable: { autoShapes: arrow ? [{ orig: arrow.from, dest: arrow.to, brush: 'green' }] : [] },
  });
  const ol = $('op-moves');
  ol.innerHTML = '';
  for (let i = 0; i < (train ? ply : sans.length); i += 2) { // в тренировке будущие ходы скрыты
    const li = document.createElement('li');
    li.innerHTML = `<span class="num">${i / 2 + 1}.</span>`;
    for (const j of [i, i + 1]) {
      const s = document.createElement('span');
      if (j < sans.length && (!train || j < ply)) {
        s.textContent = sans[j];
        s.dataset.ply = j + 1;
        if (j === ply - 1) s.classList.add('last');
      }
      li.appendChild(s);
    }
    ol.appendChild(li);
  }
  for (const id of ['op-first', 'op-prev', 'op-next', 'op-last']) $(id).disabled = !!train;
  if (!train) {
    $('op-first').disabled = $('op-prev').disabled = ply === 0;
    $('op-next').disabled = $('op-last').disabled = ply === sans.length;
  }
  $('op-train').textContent = train ? 'Закончить тренировку' : 'Тренировать';
  $('op-train').classList.toggle('primary', !train);
}

function note(text, kind = '') {
  const n = $('op-note');
  n.textContent = text;
  n.className = 'card ' + kind;
}

function go(p) {
  ply = Math.max(0, Math.min(sans.length, p));
  render();
  if (ply === 0) note('Начальная позиция. Листай ходы кнопкой › или нажми «Тренировать».');
  else note(`${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${sans[ply - 1]}. ${op.notes[ply] || ''}`);
}

// ---------- тренировка ----------
function startTrain() {
  train = { errors: 0, done: false };
  ply = 0;
  render();
  step();
}

function stopTrain() {
  wait++;
  train = null;
  if (op) go(ply);
}

function step() {
  if (ply >= sans.length) return finish();
  if (myTurn()) {
    render();
    if (!op.notes[ply]) note(ply ? `Соперник: ${sans[ply - 1]}. Ваш ход.` : `Ваш ход за ${op.side === 'w' ? 'белых' : 'чёрных'}. Сыграйте ход по варианту.`);
    return;
  }
  const my = ++wait;
  render();
  setTimeout(() => {
    if (my !== wait || !train) return;
    playNext();
    step();
  }, 600);
}

function playNext() {
  const c = position(ply);
  const m = c.move(sans[ply]);
  ply++;
  if (D.sound()) moveFeedback(m);
  note(`${Math.ceil(ply / 2)}${ply % 2 ? '.' : '...'} ${sans[ply - 1]}. ${op.notes[ply] || ''}`);
}

function onMove(orig, dest) {
  if (!train || train.done) return;
  const expected = position(ply).move(sans[ply]);
  if (expected.from === orig && expected.to === dest) {
    playNext();
    note($('op-note').textContent, 'ok');
    step();
    return;
  }
  train.errors++;
  render(expected); // фигура вернётся, стрелка покажет нужный ход
  note(`Не так. По варианту здесь ${expected.san}. Повтори ход по стрелке.`, 'bad');
}

function finish() {
  const errors = train.errors;
  if (ext) { // челлендж: прогресс списка дебютов не трогаем
    train = null;
    render();
    if (!errors) ext.onPass();
    return note(errors === 0
      ? 'Вариант пройден без ошибок. Дебют выучен, можно играть челлендж: нажми «‹ Назад».'
      : `Ошибок: ${errors}. Нажми «Тренировать» и пройди вариант ещё раз без ошибок, тогда откроется игра.`, errors ? 'bad' : 'ok');
  }
  const p = progress[op.id] || {};
  progress[op.id] = { learned: p.learned || train.errors === 0, best: Math.min(p.best ?? 99, train.errors) };
  saveProgress();
  train = null; // обратно в просмотр: можно листать и начать заново
  render();
  note(errors === 0
    ? 'Вариант пройден без ошибок. Дебют отмечен как выученный.'
    : `Вариант пройден, ошибок: ${errors}. Пройди ещё раз без ошибок, чтобы отметить как выученный.`, errors ? '' : 'ok');
}

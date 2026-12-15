// Чистые функции без DOM: их гоняют тесты в test/logic.test.mjs
import { Chess } from 'chess.js';

export const colorName = (c) => (c === 'w' ? 'white' : 'black');
// Материал как на chess.com: какие фигуры соперника взяты и перевес в очках. fen: позиция на доске
const PV = { p: 1, n: 3, b: 3, r: 5, q: 9 };
const START = { p: 8, n: 2, b: 2, r: 2, q: 1 };
export function material(fen) {
  const cnt = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of fen.split(' ')[0]) {
    const t = ch.toLowerCase();
    if (t in PV) cnt[ch === t ? 'b' : 'w'][t]++;
  }
  const score = (c) => Object.keys(PV).reduce((s, t) => s + cnt[c][t] * PV[t], 0);
  // взятые фигуры противника; превращённые пешки не считаем взятыми
  const took = (c) => {
    const o = cnt[c === 'w' ? 'b' : 'w'];
    const extra = Object.keys(PV).filter((t) => t !== 'p').reduce((s, t) => s + Math.max(0, o[t] - START[t]), 0);
    return Object.fromEntries(Object.keys(PV).map((t) => [t, Math.max(0, START[t] - o[t] - (t === 'p' ? extra : 0))]));
  };
  const diff = score('w') - score('b');
  return { w: { took: took('w'), plus: Math.max(0, diff) }, b: { took: took('b'), plus: Math.max(0, -diff) } };
}

export const colorRu = (c) => (c === 'w' ? 'белыми' : 'чёрными');

// fen: стартовая позиция (у задач), иначе начальная
export function replay(moves, fen) {
  const chess = new Chess(fen);
  for (const m of moves) chess.move(m);
  return chess;
}

export function destsOf(chess) {
  const dests = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    dests.get(m.from).push(m.to);
  }
  return dests;
}

const norm = (s) => s.replace(/[+#?!=\s]/g, '').replace(/0/g, 'O');

export function gameResult(chess) {
  if (chess.isCheckmate()) return { winner: chess.turn() === 'w' ? 'b' : 'w', reason: 'Мат' };
  if (chess.isStalemate()) return { winner: null, reason: 'Пат' };
  if (chess.isThreefoldRepetition()) return { winner: null, reason: 'Троекратное повторение' };
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'Недостаточно материала' };
  if (chess.isDrawByFiftyMoves()) return { winner: null, reason: 'Правило 50 ходов' };
  return null;
}

// Откат: ответ ИИ + мой ход. Если моих ходов нет (я чёрными, ИИ сделал первый ход), ничего не трогаем.
export function undoForPlayer(moves, player) {
  const moverOf = (i) => (i % 2 === 0 ? 'w' : 'b');
  let n = moves.length;
  if (n && moverOf(n - 1) !== player) n--;
  if (n && moverOf(n - 1) === player) n--;
  else return moves.slice();
  return moves.slice(0, n);
}

// 'info depth 10 ... score cp 34 ...' -> {cp:34} | {mate:-2} | null
export function parseScore(line) {
  const m = line.match(/ score (cp|mate) (-?\d+)/);
  if (!m) return null;
  return m[1] === 'cp' ? { cp: +m[2] } : { mate: +m[2] };
}

// Оценка UCI идёт от стороны, которая ходит. Переводим в сантипешки за белых.
export function toWhiteCp(score, turn) {
  if (!score) return 0;
  const v = score.mate != null ? (score.mate > 0 ? 10000 - score.mate : -10000 - score.mate) : score.cp;
  return turn === 'w' ? v : -v;
}

export function evalText(whiteCp) {
  if (Math.abs(whiteCp) > 9000) return (whiteCp > 0 ? '' : '-') + 'M' + (10000 - Math.abs(whiteCp));
  return (whiteCp > 0 ? '+' : '') + (whiteCp / 100).toFixed(1);
}

export function buildPgn(game, whiteName, blackName) {
  const chess = replay(game.moves);
  const d = new Date(game.date);
  chess.setHeader('Event', 'Casual game');
  chess.setHeader('Date', `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`);
  chess.setHeader('White', whiteName);
  chess.setHeader('Black', blackName);
  const r = game.result;
  chess.setHeader('Result', !r ? '*' : r.winner === 'w' ? '1-0' : r.winner === 'b' ? '0-1' : '1/2-1/2');
  return chess.pgn();
}

// SAN в позиции после первых ply полуходов -> {orig, dest} для стрелки на доске
export function arrowOf(moves, ply, san) {
  const c = replay(moves.slice(0, ply));
  try {
    const m = c.move(san);
    return { orig: m.from, dest: m.to };
  } catch {
    return null;
  }
}

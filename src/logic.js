// Чистые функции без DOM: их гоняют тесты в test/logic.test.mjs
import { Chess } from 'chess.js';

export const colorName = (c) => (c === 'w' ? 'white' : 'black');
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

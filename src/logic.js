// Чистые функции без DOM: их гоняют тесты в test/logic.test.mjs
import { Chess } from 'chess.js';
import { MODELS, CLAUDE_LEVELS } from './config.js';

export const colorName = (c) => (c === 'w' ? 'white' : 'black');
export const colorRu = (c) => (c === 'w' ? 'белыми' : 'чёрными');

export function replay(moves) {
  const chess = new Chess();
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

// Достаёт ход из ответа Claude. legal = chess.moves({verbose:true})
export function parseClaudeMove(text, legal) {
  if (!text || !text.trim()) return { error: 'пустой ответ' };
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return { error: 'ответ не JSON' };
  let obj;
  try {
    obj = JSON.parse(m[0]);
  } catch {
    return { error: 'кривой JSON' };
  }
  const raw = typeof obj.move === 'string' ? obj.move.trim() : '';
  if (!raw) return { error: 'нет поля "move"' };
  const uci = raw.toLowerCase().replace(/[-x=\s]/g, '');
  const hit =
    legal.find((x) => norm(x.san) === norm(raw)) ||
    legal.find((x) => x.from + x.to + (x.promotion || '') === uci);
  if (!hit) return { error: `ход "${raw}" нелегален в этой позиции` };
  const comment = typeof obj.comment === 'string' ? obj.comment.trim().slice(0, 300) : '';
  return { san: hit.san, comment };
}

export function movesText(history) {
  let out = '';
  history.forEach((san, i) => {
    if (i % 2 === 0) out += `${i / 2 + 1}. `;
    out += san + ' ';
  });
  return out.trim() || '(партия только началась)';
}

export function buildClaudePrompt({ chess, aiColor, level, comments }) {
  const format = comments
    ? '{"move":"<ход в SAN из списка>","comment":"<фраза>"}'
    : '{"move":"<ход в SAN из списка>"}';
  const system = [
    `Ты играешь в шахматы ${colorRu(aiColor)} против человека.`,
    CLAUDE_LEVELS[level].prompt,
    `Ответ строго один JSON-объект без markdown и пояснений: ${format}`,
    'Ход обязан быть из списка легальных ходов, в нотации SAN как в списке.',
    comments
      ? 'comment: одна короткая (до 15 слов) саркастичная фраза на русском, подъёбывай соперника, можно с лёгким матом.'
      : '',
  ].filter(Boolean).join('\n');
  const user = [
    `FEN: ${chess.fen()}`,
    `Ходы партии: ${movesText(chess.history())}`,
    `Ты играешь: ${aiColor === 'w' ? 'белые' : 'чёрные'}, сейчас твой ход.`,
    `Легальные ходы: ${chess.moves().join(', ')}`,
  ].join('\n');
  return { system, user };
}

export function costOf(usage, model) {
  const p = MODELS[model];
  const inTok = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  const outTok = usage.output_tokens || 0;
  return { in: inTok, out: outTok, cost: (inTok * p.priceIn + outTok * p.priceOut) / 1e6 };
}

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

const clamp = (v) => Math.max(-1000, Math.min(1000, v));

// evals[i] = оценка позиции после i полуходов (за белых). Метки только на ходах игрока.
export function analysisMarks(evals, player) {
  const sign = player === 'w' ? 1 : -1;
  const marks = [];
  for (let i = 0; i + 1 < evals.length; i++) {
    const mover = i % 2 === 0 ? 'w' : 'b';
    if (mover !== player) { marks.push(''); continue; }
    const drop = sign * clamp(evals[i]) - sign * clamp(evals[i + 1]);
    marks.push(drop > 200 ? '??' : drop > 100 ? '?' : '');
  }
  return marks;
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

// 'g1f3' в позиции fen -> 'Nf3' (null, если хода нет)
export function sanFromUci(fen, uci) {
  if (!uci) return null;
  const m = new Chess(fen).moves({ verbose: true }).find((x) => x.from + x.to + (x.promotion || '') === uci);
  return m ? m.san : null;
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

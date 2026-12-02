// Характер бота: из почти равных по оценке ходов движка выбирает тот, что ближе его стилю.
import { relCp } from './review.js';

export const CHARACTERS = {
  normal: { label: 'Обычный', about: 'Просто лучший ход по оценке' },
  attacker: { label: 'Атакующий', about: 'Шахи, взятия, фигуры к королю соперника' },
  positional: { label: 'Позиционный', about: 'Тихие ходы, развитие, без лишних разменов' },
  trader: { label: 'Любитель разменов', about: 'Меняет фигуры при любой возможности' },
};

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const sq = (s) => [s.charCodeAt(0) - 97, +s[1] - 1];
const dist = (a, b) => { const [x1, y1] = sq(a); const [x2, y2] = sq(b); return Math.max(Math.abs(x1 - x2), Math.abs(y1 - y2)); };

// Насколько ход хуже лучшего можно сыграть ради стиля: слабым ботам больше, сильным меньше
export const tolerance = (elo) => Math.max(25, Math.min(150, Math.round(30 + (2400 - (elo || 2000)) / 12)));

// m: verbose-ход chess.js; enemyKing: поле короля соперника
export function styleScore(ch, m, enemyKing) {
  const check = /[+#]/.test(m.san);
  const cap = m.captured ? VAL[m.captured] : 0;
  if (ch === 'attacker') return (check ? 3 : 0) + (m.captured ? 1 : 0) + Math.max(-2, Math.min(2, dist(m.from, enemyKing) - dist(m.to, enemyKing)));
  if (ch === 'trader') return m.captured ? (cap >= VAL[m.piece] - 1 ? 3 : 1) : 0;
  if (ch === 'positional') {
    let s = m.captured ? (cap > VAL[m.piece] ? 0 : -1) : 1;
    if (m.flags.includes('k') || m.flags.includes('q')) s += 2;
    const home = m.color === 'w' ? '1' : '8';
    if ('nb'.includes(m.piece) && m.from[1] === home) s += 1;
    if (m.piece === 'p' && 'cde'.includes(m.to[0])) s += 0.5;
    return s;
  }
  return 0;
}

// pvs: [{score, uci}] от стороны, которая ходит. Возвращает uci или null (тогда играет ход движка)
export function pickMove(ch, chess, pvs, elo) {
  if (!ch || ch === 'normal' || !pvs?.length) return null;
  const best = relCp(pvs[0].score);
  const tol = tolerance(elo);
  const king = chess.board().flat().find((p) => p && p.type === 'k' && p.color !== chess.turn());
  const enemyKing = king?.square || 'e8';
  const legal = chess.moves({ verbose: true });
  let pick = null;
  let top = -Infinity;
  for (const pv of pvs) {
    if (!pv?.uci || relCp(pv.score) < best - tol) continue;
    const m = legal.find((x) => x.from + x.to + (x.promotion || '') === pv.uci);
    if (!m) continue;
    const s = styleScore(ch, m, enemyKing);
    if (s > top) { top = s; pick = pv.uci; } // при равенстве остаётся ход с лучшей оценкой
  }
  return pick;
}

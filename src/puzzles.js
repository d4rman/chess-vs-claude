// Задачи Lichess без ИИ: решение уже есть в базе. Чистые функции, тесты в test/logic.test.mjs
import { Chess } from 'chess.js';

// list: [[fen, 'ходы uci', рейтинг]] по возрастанию рейтинга; seen: Set индексов
export function pickPuzzle(list, rating, seen, rnd = Math.random) {
  for (const range of [100, 200, 400, 3000]) {
    const pool = [];
    list.forEach((p, i) => { if (Math.abs(p[2] - rating) <= range && !seen.has(i)) pool.push(i); });
    if (pool.length) return pool[Math.floor(rnd() * pool.length)];
  }
  return Math.floor(rnd() * list.length); // всё решено: начинаем по кругу
}

// Ход верный, если совпал с решением или (на последнем ходу) тоже ставит мат, как принимает Lichess
// Номер задачи дня: одинаковый у всех для одной даты (YYYY-MM-DD, UTC)
export function dailyIndex(day, n) {
  let h = 2166136261;
  for (const ch of day) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  return h % n;
}

export function puzzleMoveOk(fen, uci, expected, isLast) {
  if (uci === expected) return true;
  if (!isLast) return false;
  const c = new Chess(fen);
  try {
    c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
  } catch {
    return false;
  }
  return c.isCheckmate();
}

// Рейтинг игрока в задачах (Эло): score 1 = решил с первой попытки, 0 = ошибся
export function eloUpdate(rating, puzzleRating, score, k = 24) {
  const expected = 1 / (1 + 10 ** ((puzzleRating - rating) / 400));
  return Math.round(rating + k * (score - expected));
}

export const uciOf = (m) => m.from + m.to + (m.promotion || '');

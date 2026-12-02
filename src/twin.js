// «Против себя»: двойник играет ходами игрока из его партий, а где их нет, движком на уровне игрока.
import { Chess } from 'chess.js';
import * as R from './review.js';

const key = (fen) => fen.split(' ').slice(0, 4).join(' ');
const PLIES = 60; // дальше позиции почти не повторяются

// История -> книга: позиция, где ходил игрок -> {ход: сколько раз}. Партии вдвоём не берём: там ходили двое.
export function buildBook(history) {
  const book = new Map();
  let games = 0;
  for (const h of history) {
    if (!h.moves?.length || !h.player || h.mode === 'local') continue;
    games++;
    const c = new Chess();
    for (const san of h.moves.slice(0, PLIES)) {
      const mine = c.turn() === h.player;
      const k = key(c.fen());
      try { c.move(san); } catch { break; }
      if (!mine) continue;
      const m = book.get(k) || {};
      m[san] = (m[san] || 0) + 1;
      book.set(k, m);
    }
  }
  return { book, games, positions: book.size };
}

// Ход игрока в этой позиции, с вероятностью по частоте; null, если игрок в ней не был
export function bookMove(book, fen, rnd = Math.random) {
  const m = book.get(key(fen));
  if (!m) return null;
  const entries = Object.entries(m);
  let x = rnd() * entries.reduce((s, [, n]) => s + n, 0);
  for (const [san, n] of entries) { x -= n; if (x < 0) return san; }
  return entries.at(-1)[0];
}

// Уровень двойника: рейтинг из рейтингового режима, иначе средняя оценка разобранных партий, иначе 1000
export function twinElo(history, rating) {
  if (rating != null) return { elo: rating, from: 'рейтинг' };
  const est = history
    .filter((h) => h.analysis?.evals && h.player && h.mode !== 'local')
    .map((h) => R.gameElo(R.gameAccuracy(h.analysis.evals)[h.player], h.analysis.counts?.[h.player]))
    .filter((e) => e != null);
  if (est.length) return { elo: Math.round(est.reduce((s, x) => s + x, 0) / est.length / 50) * 50, from: `разборы ${est.length} партий` };
  return { elo: 1000, from: 'по умолчанию' };
}

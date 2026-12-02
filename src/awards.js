// Награды за рейтинг и серии, дневная серия игры
import { DIVISIONS } from './ranked.js';

export const isBotGame = (h) => (h.mode === 'claude' || h.mode === 'stockfish') && h.moves?.length;

export const AWARDS = [
  ...DIVISIONS.slice(1).map((d) => ({ id: 'div-' + d.id, group: 'Дивизионы', name: d.name, hint: `рейтинг ${d.min}+`, test: (s) => s.peak >= d.min })),
  ...[3, 5, 10].map((n) => ({ id: 'win' + n, group: 'Серии побед', name: `${n} побед подряд`, hint: 'против ботов', test: (s) => s.winStreak >= n })),
  ...[3, 7, 30].map((n) => ({ id: 'days' + n, group: 'Дни подряд', name: `${n} дней подряд`, hint: 'партия или задача каждый день', test: (s) => s.bestDays >= n })),
  ...[10, 50, 100].map((n) => ({ id: 'games' + n, group: 'Партии', name: `${n} партий`, hint: 'против ботов', test: (s) => s.games >= n })),
];

// history: новые первыми. peak: лучший рейтинг; streak: {best}
export function awardStats(history, peak, streak) {
  let run = 0;
  let winStreak = 0;
  let games = 0;
  for (const h of history.slice().reverse()) {
    if (!isBotGame(h)) continue;
    games++;
    run = h.outcome === 'win' ? run + 1 : 0;
    winStreak = Math.max(winStreak, run);
  }
  return { peak: peak || 0, winStreak, games, bestDays: streak?.best || 0 };
}
export const earned = (s) => new Set(AWARDS.filter((a) => a.test(s)).map((a) => a.id));

// ---------- дневная серия: день засчитан, если сыграна партия или решена задача ----------
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterday = (now) => dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));

export const newStreak = () => ({ last: null, current: 0, best: 0 });

export function markDay(st, now = new Date()) {
  const today = dayKey(now);
  if (st.last === today) return st;
  const current = st.last === yesterday(now) ? st.current + 1 : 1;
  return { last: today, current, best: Math.max(st.best || 0, current) };
}

// Текущая серия: если вчера и сегодня не играл, она прервалась
export const liveStreak = (st, now = new Date()) => (st.last === dayKey(now) || st.last === yesterday(now) ? st.current : 0);
export const playedToday = (st, now = new Date()) => st.last === dayKey(now);

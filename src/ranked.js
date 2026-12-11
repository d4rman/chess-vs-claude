// Рейтинговый режим против ботов: калибровка из 5 партий, потом Эло 100..3000 и дивизионы.
export const MIN = 100;
export const MAX = 3000; // порог Champion; выше рейтинг копится без потолка
export const PLACEMENT = 5;
const START = 1000;
const STEPS = [500, 400, 300, 200, 100]; // калибровка: шаг оценки после каждой из 5 партий
const UCI_MIN = 1320; // ниже Stockfish не ограничивает силу по Elo, там сила задаётся навыком и случайными ходами

const clamp = (r) => Math.max(MIN, Math.round(r));
const UCI_MAX = 3190; // максимум UCI_Elo у этой сборки Stockfish, выше играет полная сила

export const DIVISIONS = [
  { id: 'wood', name: 'Wood', min: 100, color: '#9a7b5a' },
  { id: 'bronze', name: 'Bronze', min: 400, color: '#c07f45' },
  { id: 'silver', name: 'Silver', min: 700, color: '#b4bec8' },
  { id: 'gold', name: 'Gold', min: 1000, color: '#e6b93e' },
  { id: 'platinum', name: 'Platinum', min: 1300, color: '#5ec8b8' },
  { id: 'diamond', name: 'Diamond', min: 1600, color: '#6aa8f2' },
  { id: 'master', name: 'Master', min: 1900, color: '#a97ee6' },
  { id: 'grandmaster', name: 'Grandmaster', min: 2200, color: '#e8645c' },
  { id: 'legend', name: 'Legend', min: 2500, color: '#f2903f' },
  { id: 'champion', name: 'Champion', min: 3000, color: '#ffe680' },
];
const ROMAN = ['III', 'II', 'I'];

// Дивизион и ступень (III, II, I по 100 Elo); next = рейтинг следующей ступени
export function divisionOf(r) {
  let idx = 0;
  DIVISIONS.forEach((d, i) => { if (r >= d.min) idx = i; });
  const d = DIVISIONS[idx];
  if (!DIVISIONS[idx + 1]) return { ...d, idx, label: d.name, tierMin: d.min, next: null, nextLabel: null };
  const step = Math.min(2, Math.max(0, Math.floor((r - d.min) / 100)));
  const tierMin = d.min + step * 100;
  const next = step < 2 ? tierMin + 100 : DIVISIONS[idx + 1].min;
  return { ...d, idx, label: `${d.name} ${ROMAN[step]}`, tierMin, next, nextLabel: divisionOf(next).label };
}

export const expected = (r, opp) => 1 / (1 + 10 ** ((opp - r) / 400));
export const eloUpdate = (r, opp, score, k = 32) => clamp(r + k * (score - expected(r, opp)));

// «Ровня»: один бот, его Elo всегда равно твоему; старт с рейтинговой или 1000
export const newEqual = (start) => ({ rating: start ?? START, n: 0, peak: 0 });
export function applyEqual(st, score) {
  const rating = eloUpdate(st.rating, st.rating, score, st.n < 10 ? 48 : 32); // первые 10 партий быстрее находит уровень
  return { rating, n: st.n + 1, peak: Math.max(st.peak, rating) };
}

export const newState = () => ({ rating: null, est: START, placed: 0, peak: 0, log: [] });

// Соперник: во время калибровки по текущей оценке, потом рейтинг ±60
export function nextOpponent(st, rnd = Math.random) {
  if (st.rating == null) return clamp(st.est);
  return clamp(st.rating + (rnd() - 0.5) * 120);
}

// score: 1 победа, 0.5 ничья, 0 поражение. Возвращает новое состояние; log[0] = итог партии
export function applyResult(st, opp, score) {
  const s = { ...st, log: st.log || [] };
  const placement = s.rating == null;
  const before = placement ? s.est : s.rating;
  if (placement) {
    s.est = clamp(s.est + STEPS[s.placed] * (score - 0.5) * 2);
    s.placed++;
    if (s.placed >= PLACEMENT) s.rating = s.est;
  } else {
    s.rating = eloUpdate(s.rating, opp, score);
  }
  s.n = (st.n ?? (st.log?.length || 0)) + 1; // всего рейтинговых партий, для слияния с аккаунтом
  s.peak = Math.max(s.peak || 0, s.rating || 0);
  const after = s.rating ?? s.est;
  s.log = [{ date: new Date().toISOString(), opp, score, before, after, placement }, ...s.log].slice(0, 50);
  return s;
}

// Настройки бота под Elo. Ниже UCI_MIN: опорные точки, как у именных ботов (навык + доля случайных ходов)
const LOW = [
  [100, 0, 0.8, 50],
  [400, 0, 0.45, 100],
  [700, 0, 0.25, 150],
  [1000, 2, 0.12, 200],
  [1300, 5, 0.05, 300],
];
export function botFor(elo) {
  if (elo >= UCI_MAX) return { skill: 20, movetime: 2000, random: 0 };
  if (elo >= UCI_MIN) {
    return { uciElo: elo, movetime: Math.round(300 + ((elo - UCI_MIN) / (MAX - UCI_MIN)) * 1500), random: 0 };
  }
  let i = 1;
  while (i < LOW.length - 1 && elo > LOW[i][0]) i++;
  const [e0, s0, r0, m0] = LOW[i - 1];
  const [e1, s1, r1, m1] = LOW[i];
  const t = Math.max(0, Math.min(1, (elo - e0) / (e1 - e0)));
  return { skill: Math.round(s0 + t * (s1 - s0)), random: r0 + t * (r1 - r0), movetime: Math.round(m0 + t * (m1 - m0)) };
}

const FIRST = ['James', 'Oliver', 'Henry', 'Lucas', 'Ethan', 'Noah', 'Samuel', 'Adrian', 'Felix', 'Hugo', 'Emma', 'Sophia', 'Grace', 'Clara', 'Alice', 'Nora', 'Ivy', 'Laura', 'Diana', 'Paula'];
const LAST = ['Carter', 'Bennett', 'Hayes', 'Morgan', 'Fisher', 'Walsh', 'Turner', 'Price', 'Foster', 'Hughes', 'Russell', 'Barnes', 'Shaw', 'Lambert', 'Ward', 'Ellis', 'Grant', 'Pierce', 'Sutton', 'Lowe'];
export const randomName = (rnd = Math.random) => `${FIRST[Math.floor(rnd() * FIRST.length)]} ${LAST[Math.floor(rnd() * LAST.length)]}`;

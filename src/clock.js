// Шахматные часы. clock = {w, b, inc, at}: остаток в мс, добавка за ход, когда начался текущий ход (null = часы ещё не пошли)
export const TIME_CONTROLS = {
  none: { label: 'Без времени' },
  '1+0': { label: '1 мин', base: 60, inc: 0 },
  '3+0': { label: '3 мин', base: 180, inc: 0 },
  '3+2': { label: '3+2', base: 180, inc: 2 },
  '5+0': { label: '5 мин', base: 300, inc: 0 },
  '10+0': { label: '10 мин', base: 600, inc: 0 },
};

export function makeClock(id) {
  const t = TIME_CONTROLS[id];
  return t?.base ? { w: t.base * 1000, b: t.base * 1000, inc: t.inc * 1000, at: null } : null;
}

// Ход сделан стороной mover. Первый ход белых бесплатный: часы стартуют после него.
export function afterMove(clock, mover, now) {
  if (clock.at != null) clock[mover] += clock.inc - (now - clock.at);
  clock.at = now;
}

export const left = (clock, side, turn, now) => clock[side] - (turn === side && clock.at != null ? now - clock.at : 0);

export function fmt(ms) {
  const s = Math.max(0, ms) / 1000;
  if (s < 20) return s.toFixed(1);
  return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

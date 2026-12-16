// Режим «Челлендж»: колесо выбирает дебют, дальше N партий подряд только этим дебютом.
// Чистые функции, тесты в test/logic.test.mjs
export const MIN_GAMES = 5;
export const MAX_GAMES = 15;
export const NEED_OWN = 3; // сколько своих ходов по теории нужно сыграть, чтобы дебют засчитался
export const MIN_PLIES = 20; // короче только мат: иначе можно сдаваться после дебюта

// 12 разных дебютов на колесо
export function wheelOf(openings, rnd = Math.random, n = 12) {
  const pool = openings.slice();
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.slice(0, n);
}

// Новый челлендж после вращения: сектор и число партий
export function spin(wheel, rnd = Math.random) {
  const idx = Math.floor(rnd() * wheel.length);
  return { op: wheel[idx].id, idx, total: MIN_GAMES + Math.floor(rnd() * (MAX_GAMES - MIN_GAMES + 1)), games: [], started: new Date().toISOString() };
}

// Сыграл ли игрок дебют: первые min(NEED_OWN, своих ходов в линии) своих ходов совпали с теорией.
// Возвращает {ok, miss: {ply, played, expected} | null}
export function playedOpening(moves, line, side) {
  const own = (i) => (i % 2 === 0) === (side === 'w');
  const need = Math.min(NEED_OWN, line.filter((_, i) => own(i)).length);
  let got = 0;
  for (let i = 0; i < line.length && got < need; i++) {
    if (moves[i] == null) return { ok: false, miss: null };
    if (moves[i] !== line[i]) return { ok: false, miss: own(i) ? { ply: i, played: moves[i], expected: line[i] } : null };
    if (own(i)) got++;
  }
  return { ok: got === need, miss: null };
}

// Итог партии для челленджа: {counted, why}
export function judge(game, line, side) {
  const p = playedOpening(game.moves, line, side);
  if (!p.ok) {
    const m = p.miss;
    return { counted: false, why: m ? `дебют не сыгран: на ${Math.floor(m.ply / 2) + 1}-м ходу ${m.played} вместо ${m.expected}` : 'дебют не доигран до конца теории' };
  }
  if (game.moves.length < MIN_PLIES && !/мат/i.test(game.result?.reason || '')) return { counted: false, why: `партия короче ${MIN_PLIES / 2} ходов` };
  return { counted: true, why: '' };
}

export const doneCount = (ch) => ch.games.filter((g) => g.counted).length;
export const isComplete = (ch) => doneCount(ch) >= ch.total;

// Колесо в SVG: сектора с названиями, rot — угол поворота в градусах
const COLORS = ['#e6b93e', '#5ec8b8', '#e8645c', '#6aa8f2', '#a97ee6', '#78a83c', '#f2903f', '#c07f45'];
export function wheelSvg(wheel, size = 300) {
  const r = size / 2;
  const n = wheel.length;
  const a = (i) => (i / n) * 2 * Math.PI - Math.PI / 2;
  const pt = (ang, rad) => `${(r + rad * Math.cos(ang)).toFixed(1)},${(r + rad * Math.sin(ang)).toFixed(1)}`;
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const parts = wheel.map((o, i) => {
    const mid = ((i + 0.5) / n) * 360 - 90;
    const name = o.name.length > 18 ? o.name.slice(0, 17) + '…' : o.name;
    return `<path d="M${r},${r} L${pt(a(i), r)} A${r},${r} 0 0 1 ${pt(a(i + 1), r)} Z" fill="${COLORS[i % COLORS.length]}" stroke="#262421" stroke-width="2"/>
      <text transform="rotate(${mid.toFixed(1)} ${r} ${r}) translate(${(r + 18).toFixed(1)} ${r})" dy="0.35em" font-size="${size / 28}" font-weight="700" fill="#262421">${o.side === 'w' ? '♙' : '♟'} ${esc(name)}</text>`;
  }).join('');
  return `<svg viewBox="0 0 ${size} ${size}" width="100%">${parts}<circle cx="${r}" cy="${r}" r="${size / 14}" fill="#262421"/></svg>`;
}
// Угол, на котором сектор idx оказывается под стрелкой сверху; turns — сколько полных оборотов сделать
export const landAngle = (idx, n, turns = 5) => turns * 360 - ((idx + 0.5) / n) * 360;

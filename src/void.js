// Партии «не засчитано (технический сбой)»: остаются в истории, но не идут в статистику, награды и двойника,
// а их изменение Эло откатывается. Чистые функции, тесты в test/logic.test.mjs
import { MIN } from './ranked.js';

const SCORE = { win: 1, draw: 0.5, loss: 0 };
export const RANKED = 'Рейтинговая';
export const EQUAL = 'Ровня';

export const counted = (hist) => hist.filter((h) => !h.void);

// Сколько Эло принесла партия. Новые партии хранят это в h.elo. Для старых:
// «Рейтинговая»: ranked.log хранит те же партии в том же порядке, новые сверху;
// «Ровня»: по формуле, K = 48 первые 10 партий, потом 32 (соперник равен тебе, ожидание 0.5).
// 0 для нерейтинговых, null если узнать нельзя.
export function eloDelta(hist, h, ranked, equal) {
  if (h.elo != null) return h.elo;
  if (h.group !== RANKED && h.group !== EQUAL) return 0;
  const k = hist.filter((x) => x.group === h.group).findIndex((x) => String(x.id) === String(h.id));
  if (k < 0) return null;
  if (h.group === RANKED) {
    const e = ranked?.log?.[k];
    return e ? e.after - e.before : null;
  }
  const n = (equal?.n ?? 0) - 1 - k; // сколько партий «Ровни» было до этой
  return n < 0 ? null : Math.round((n < 10 ? 48 : 32) * (SCORE[h.outcome] - 0.5));
}

// Переключает пометку у партии id. Возвращает {hist, ranked, equal, delta} или null.
// Число партий n не уменьшаем: иначе при синхронизации аккаунт с большим n вернул бы старый рейтинг.
// adj растёт при каждом откате, чтобы при равном n побеждал исправленный рейтинг.
export function toggleVoid(hist, id, ranked, equal) {
  const h = hist.find((x) => String(x.id) === String(id));
  if (!h) return null;
  const on = !h.void;
  const delta = on ? eloDelta(hist, h, ranked, equal) ?? 0 : h.voidElo ?? 0;
  const shift = on ? -delta : delta;
  const out = { hist: hist.map((x) => (x === h ? { ...x, void: on, voidElo: on ? delta : null } : x)), ranked, equal, delta };
  if (shift && h.group === RANKED && ranked) {
    const key = ranked.rating != null ? 'rating' : 'est'; // во время калибровки рейтинга ещё нет, только оценка
    out.ranked = { ...ranked, [key]: Math.max(MIN, ranked[key] + shift), adj: (ranked.adj || 0) + 1 };
  } else if (shift && h.group === EQUAL && equal) {
    out.equal = { ...equal, rating: Math.max(MIN, equal.rating + shift), adj: (equal.adj || 0) + 1 };
  }
  return out;
}

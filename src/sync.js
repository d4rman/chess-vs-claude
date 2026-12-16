// Слияние прогресса телефона и аккаунта: ничего не теряем, берём лучшее из двух.
// data = {ranked, openings, ach, streak}

const games = (r) => (r ? r.n ?? ((r.placed || 0) + (r.log?.length || 0)) : -1);
// при равном числе партий побеждает рейтинг с большим adj (откат незасчитанных партий)
const newer = (a, b, n) => n(b) > n(a) || (n(b) === n(a) && (b?.adj || 0) > (a?.adj || 0));
export const mergeRanked = (a, b) => (newer(a, b, games) ? b : a);

// прогресс дебютов: id -> {learned, best}
export function mergeOpenings(a = {}, b = {}) {
  const out = { ...a };
  for (const [id, p] of Object.entries(b)) {
    const q = out[id];
    out[id] = q ? { learned: !!(q.learned || p.learned), best: Math.min(q.best ?? 99, p.best ?? 99) } : p;
  }
  return out;
}

// открытые дебюты: id -> дата первой партии
export function mergeAch(a = {}, b = {}) {
  const out = { ...a };
  for (const [id, d] of Object.entries(b)) if (!out[id] || d < out[id]) out[id] = d;
  return out;
}

export function mergeStreak(a, b) {
  if (!a?.last) return b || a;
  if (!b?.last) return a;
  const later = b.last > a.last ? b : a.last > b.last ? a : { ...a, current: Math.max(a.current, b.current) };
  return { ...later, best: Math.max(a.best || 0, b.best || 0, later.current) };
}

// История партий: добавляем с сервера то, чего нет на телефоне (после переустановки телефон пустой).
// Локальная запись важнее: в ней есть PGN. Возвращает null, если добавлять нечего.
export function mergeHistory(local, remote) {
  const have = new Set(local.map((h) => String(h.id)));
  const add = remote.filter((r) => !have.has(String(r.id))).map((r) => ({ ...r, synced: true }));
  if (!add.length) return null;
  return [...local, ...add].sort((a, b) => new Date(b.date) - new Date(a.date));
}

// настройки: побеждает более позднее изменение
export const mergeSettings = (a, b) => ((b?.savedAt || 0) > (a?.savedAt || 0) ? b : a);

export function mergeAll(local, remote = {}) {
  return {
    settings: mergeSettings(local.settings, remote.settings),
    ranked: mergeRanked(local.ranked, remote.ranked),
    openings: mergeOpenings(local.openings, remote.openings),
    ach: mergeAch(local.ach, remote.ach),
    streak: mergeStreak(local.streak, remote.streak),
    equal: newer(local.equal, remote.equal, (e) => e?.n || 0) ? remote.equal : local.equal, // «Ровня»: где больше партий
    brill: local.brill, // считается из истории, на пустом устройстве уже взят из аккаунта
  };
}

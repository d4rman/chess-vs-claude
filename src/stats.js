// Сводка для профиля. rows: [{mode, grp, outcome, n}] (с сервера или из локальной истории)
export const rowsFromHistory = (hist) => {
  const m = new Map();
  for (const h of hist) {
    if (h.mode === 'local') continue; // партии вдвоём не против ботов
    const k = [h.mode, h.group, h.outcome].join('\u0000');
    m.set(k, (m.get(k) || 0) + 1);
  }
  return [...m].map(([k, n]) => { const [mode, grp, outcome] = k.split('\u0000'); return { mode, grp, outcome, n }; });
};

const MODE = { claude: 'Claude', stockfish: 'Stockfish', import: 'chess.com' };

// -> {bots: {total, win, loss, draw}, imported: n, groups: [{label, win, loss, draw}]}
export function summarize(rows) {
  const bots = { total: 0, win: 0, loss: 0, draw: 0 };
  let imported = 0;
  const groups = new Map();
  for (const r of rows) {
    if (r.mode === 'local') continue; // партии вдвоём не против ботов
    const n = Number(r.n);
    if (r.mode === 'import') imported += n;
    else { bots.total += n; bots[r.outcome] += n; }
    const label = r.mode === 'import' ? MODE.import : `${MODE[r.mode] || r.mode} · ${r.grp}`;
    const g = groups.get(label) || { label, win: 0, loss: 0, draw: 0 };
    g[r.outcome] += n;
    groups.set(label, g);
  }
  return { bots, imported, groups: [...groups.values()].sort((a, b) => a.label.localeCompare(b.label)) };
}

// Неделя: партии за 7 дней (без «Вдвоём»), точность по разобранным, ошибки на партию, лучший дебют.
// accOf(h) -> точность игрока или null; openingOf(moves) -> id дебюта или null
export function weekStats(hist, now, accOf, openingOf) {
  const from = now - 7 * 864e5;
  const g = hist.filter((h) => h.mode !== 'local' && h.outcome && new Date(h.date).getTime() >= from);
  const out = { n: g.length, win: 0, loss: 0, draw: 0, acc: null, blunders: null, best: null };
  const accs = [];
  let bl = 0;
  let analysed = 0;
  const op = new Map();
  for (const h of g) {
    out[h.outcome]++;
    const a = accOf(h);
    if (a != null) accs.push(a);
    const cls = h.analysis?.cls;
    if (cls && h.player) {
      analysed++;
      cls.forEach((c, i) => { if ((i % 2 === 0 ? 'w' : 'b') === h.player && (c === 'blunder' || c === 'mistake')) bl++; });
    }
    const id = h.moves?.length ? openingOf(h.moves) : null;
    if (id) {
      const s = op.get(id) || { id, n: 0, pts: 0 };
      s.n++;
      s.pts += { win: 1, draw: 0.5, loss: 0 }[h.outcome];
      op.set(id, s);
    }
  }
  if (accs.length) out.acc = Math.round((accs.reduce((x, y) => x + y, 0) / accs.length) * 10) / 10;
  if (analysed) out.blunders = Math.round((bl / analysed) * 10) / 10;
  // лучший дебют недели: больше всего очков, при равенстве чаще сыгранный
  out.best = [...op.values()].sort((a, b) => (b.pts - a.pts) || (b.n - a.n))[0] || null;
  return out;
}

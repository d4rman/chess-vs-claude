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

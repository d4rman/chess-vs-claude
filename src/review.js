// Разбор партии: оценка каждого хода по потере ожидаемых очков (как на популярных шахматных сайтах).
// Чистые функции: тесты в test/logic.test.mjs
import { Chess } from 'chess.js';

export const CLASS_META = {
  brilliant: { label: 'Блестящий', sym: '!!', color: '#1fb5a0' },
  great: { label: 'Отличный', sym: '!', color: '#5a8fc4' },
  best: { label: 'Лучший', sym: '★', color: '#78a83c' },
  excellent: { label: 'Превосходный', sym: '✓', color: '#93b84a' },
  good: { label: 'Хороший', sym: '✓', color: '#8fa889' },
  forced: { label: 'Вынужденный', sym: '→', color: '#8fa889' },
  inaccuracy: { label: 'Неточность', sym: '?!', color: '#e8b737' },
  miss: { label: 'Упущение', sym: '✕', color: '#e06c5a' },
  mistake: { label: 'Ошибка', sym: '?', color: '#e3862a' },
  blunder: { label: 'Зевок', sym: '??', color: '#c9302c' },
};
export const CLASS_ORDER = Object.keys(CLASS_META);

const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

// Оценка от стороны, которая ходит, в сантипешках (мат = ±10000)
export function relCp(score) {
  if (!score) return 0;
  if (score.mate != null) return score.mate > 0 ? 10000 - score.mate : -10000 - score.mate;
  return score.cp;
}

// Шанс на победу 0..100 (формула Lichess)
export const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);

// Точность хода 0..100 по падению шанса на победу (lila AccuracyPercent.fromWinPercents, с бонусом +1)
export function moveAccuracy(wpBefore, wpAfter) {
  if (wpAfter >= wpBefore) return 100;
  const a = 103.1668100711649 * Math.exp(-0.04354415386753951 * (wpBefore - wpAfter)) - 3.166924740191411 + 1;
  return Math.max(0, Math.min(100, a));
}

// Точность партии как на Lichess: среднее из взвешенного по волатильности среднего и гармонического.
// evals: оценка за белых в сантипешках для позиций 0..n (партия с начальной позиции)
export function gameAccuracy(evals) {
  const wp = evals.map(winPct);
  const n = wp.length;
  if (n < 2) return { w: null, b: null };
  const ws = Math.min(8, Math.max(2, Math.floor((n - 1) / 10)));
  const windows = [];
  for (let k = 0; k < Math.min(ws, n) - 2; k++) windows.push(wp.slice(0, ws));
  if (n <= ws) windows.push(wp);
  else for (let i = 0; i + ws <= n; i++) windows.push(wp.slice(i, i + ws));
  const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) ** 2, 0) / a.length); };
  const weights = windows.map((w) => Math.min(12, Math.max(0.5, sd(w))));
  const out = {};
  for (const side of ['w', 'b']) {
    let ws2 = 0; let wsum = 0; let inv = 0; let cnt = 0;
    for (let i = side === 'w' ? 0 : 1; i < n - 1 && i < weights.length; i += 2) {
      const a = side === 'w' ? moveAccuracy(wp[i], wp[i + 1]) : moveAccuracy(100 - wp[i], 100 - wp[i + 1]);
      ws2 += a * weights[i]; wsum += weights[i];
      inv += 1 / Math.max(a, 0.01); // shortcut: 0% заменён на 0.01, иначе гармоническое среднее делит на ноль
      cnt++;
    }
    out[side] = cnt ? Math.round(((ws2 / wsum + cnt / inv) / 2) * 10) / 10 : null;
  }
  return out;
}

// Примерная сила игры в партии по точности. Своя калибровка, у chess.com и Lichess публичной формулы нет.
const ELO_BY_ACC = [[40, 250], [50, 400], [60, 650], [70, 950], [75, 1150], [80, 1400], [85, 1700], [90, 2000], [94, 2350], [97, 2650], [99, 2900]];
export function eloFromAccuracy(acc) {
  if (acc == null) return null;
  const t = ELO_BY_ACC;
  if (acc <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) {
    if (acc <= t[i][0]) {
      const [a0, e0] = t[i - 1]; const [a1, e1] = t[i];
      return Math.round((e0 + ((acc - a0) / (a1 - a0)) * (e1 - e0)) / 50) * 50;
    }
  }
  return t.at(-1)[1];
}

// Точность прощает зевки, если остальные ходы точные (так играют слабые боты: хорошие ходы вперемешку со случайными).
// Поэтому грубые ошибки ограничивают оценку сверху. counts: {blunder, mistake, miss} одной стороны
export function gameElo(acc, counts = {}) {
  const base = eloFromAccuracy(acc);
  if (base == null) return null;
  const b = counts.blunder || 0;
  const m = (counts.mistake || 0) + (counts.miss || 0);
  const cap = Math.min(b >= 3 ? 900 : b === 2 ? 1300 : b === 1 ? 1800 : 3000, m >= 4 ? 1500 : 3000);
  return Math.min(base, cap);
}

const NAME = { p: 'Пешка', n: 'Конь', b: 'Слон', r: 'Ладья', q: 'Ферзь' };
const BY = { p: 'пешкой', n: 'конём', b: 'слоном', r: 'ладьёй', q: 'ферзём', k: 'королём' };
const pct = (cp) => Math.round(winPct(cp)) + '%';

// Почему ход плохой: мат, фигура под боем, падение оценки. moves: SAN с начальной позиции, i: индекс хода,
// evals: оценка за белых для позиций 0..n. Возвращает строки пояснения.
export function explainMove(moves, i, evals) {
  const side = i % 2 === 0 ? 'w' : 'b';
  const sign = side === 'w' ? 1 : -1;
  const before = sign * evals[i];
  const after = sign * evals[i + 1];
  const out = [];
  if (after <= -9000) out.push(`Ход пропускает мат в ${10000 - Math.abs(after)}.`);
  else if (before >= 9000 && after < 9000) out.push(`Был мат в ${10000 - before}, а после хода его нет.`);

  const c = new Chess();
  for (let k = 0; k <= i; k++) c.move(moves[k]);
  const op = side === 'w' ? 'b' : 'w';
  // своя фигура, которую соперник берёт с выгодой: без защиты или атакована более дешёвой
  let worst = null;
  for (const p of c.board().flat()) {
    if (!p || p.color !== side || p.type === 'k') continue;
    const att = c.attackers(p.square, op);
    if (!att.length) continue;
    const cheapest = att.map((s) => c.get(s).type).sort((a, b) => VAL[a] - VAL[b])[0];
    const defended = c.isAttacked(p.square, side);
    const loss = defended ? VAL[p.type] - VAL[cheapest] : VAL[p.type];
    if (loss > 0 && (!worst || loss > worst.loss)) worst = { ...p, loss, by: cheapest, defended };
  }
  if (worst && after < before - 50 && out.length === 0) {
    const he = ['n', 'b', 'q'].includes(worst.type); // мужской род
    const it = he ? 'его' : 'её';
    out.push(worst.defended
      ? `${NAME[worst.type]} на ${worst.square} ${he ? 'защищён' : 'защищена'}, но ${it} бьют ${BY[worst.by]}, размен невыгоден.`
      : `${NAME[worst.type]} на ${worst.square} без защиты, ${it} бьют ${BY[worst.by]}.`);
  }
  if (Math.abs(before) < 9000 && Math.abs(after) < 9000) {
    out.push(`Оценка за ${side === 'w' ? 'белых' : 'чёрных'} ${evalText(before)} → ${evalText(after)}, шанс на победу ${pct(before)} → ${pct(after)}.`);
  }
  return out;
}

const evalText = (w) => (w > 0 ? '+' : '') + (w / 100).toFixed(1);

const ACC = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя' };
const REASON = {
  brilliant: 'Блестящий ход: жертва фигуры, которая работает. Найти такое очень трудно.',
  great: 'Отличный ход: единственный сильный в позиции, остальные заметно хуже.',
  best: 'Лучший ход: так сыграл бы движок.',
  forced: 'Вынужденный ход: других ходов не было.',
  inaccuracy: 'Неточность: ход немного ухудшает позицию.',
  mistake: 'Ошибка: ход заметно ухудшает позицию.',
  miss: 'Упущение: соперник перед этим ошибся, а этот ход ошибку не наказал.',
  blunder: 'Зевок: ход сильно ухудшает позицию, теряет материал или партию.',
};

// Пояснение к ходу любого класса: почему он такой и что он сделал. best: SAN лучшего хода или null
export function describeMove(moves, i, evals, c, best) {
  const out = [];
  if (c === 'excellent') out.push(`Превосходный ход: почти как лучший${best ? ` (${best})` : ''}, разница минимальная.`);
  else if (c === 'good') out.push(`Хороший ход, но ${best ? best + ' был' : 'был ход'} точнее.`);
  else if (REASON[c]) out.push(REASON[c]);
  const ch = new Chess();
  for (let k = 0; k < i; k++) ch.move(moves[k]);
  const m = ch.move(moves[i]);
  const acts = [];
  if (m.captured) acts.push(`берёт ${ACC[m.captured]}`);
  if (m.promotion) acts.push(`превращает пешку в ${{ q: 'ферзя', r: 'ладью', b: 'слона', n: 'коня' }[m.promotion]}`);
  if (m.isKingsideCastle() || m.isQueensideCastle()) acts.push('рокировка, король в безопасности');
  if (ch.isCheckmate()) acts.push('ставит мат');
  else if (ch.inCheck()) acts.push('объявляет шах');
  if (acts.length) out.push(acts.join(', ').replace(/^./, (x) => x.toUpperCase()) + '.');
  if (!['brilliant', 'great', 'best', 'excellent', 'good', 'forced'].includes(c)) out.push(...explainMove(moves, i, evals));
  return out;
}

// Строка для списка партий: «точность 94.6 · ≈ 2400 Elo» за игрока h.player, '' если разбора нет
export function playedLine(h) {
  const ev = h?.analysis?.evals;
  if (!ev || !h.player) return '';
  const acc = gameAccuracy(ev)[h.player];
  if (acc == null) return '';
  const few = (ev.length - 1) / 2 < 10; // как на экране разбора: меньше 10 ходов, Elo не считаем
  return `точность ${acc}` + (few ? '' : ` · ≈ ${gameElo(acc, h.analysis.counts?.[h.player])} Elo`);
}

// Жертва как на chess.com: после хода соперник может законно взять нашу фигуру (не пешку) с чистым
// плюсом от 2 пешек. Считается и фигура, которой пошли, и брошенная под боем (проигнорировали угрозу).
// Чистый плюс: взятое минус то, что мы сразу берём в ответ (на том же поле или в другом месте доски).
// after: позиция после хода, ход соперника
export const isSacrifice = (after, move) => !!sacrificeOf(after, move);

// Что именно отдали: {san: взятие соперника, piece, square} или null, если это не жертва
export function sacrificeOf(after, move) {
  const gained = move.captured ? VAL[move.captured] : 0;
  let worst = null;
  for (const m of after.moves({ verbose: true })) {
    if (!m.captured || m.captured === 'p') continue;
    const t = new Chess(after.fen());
    t.move(m);
    const net = VAL[m.captured] - bestCapture(t);
    if (!worst || net > worst.net) worst = { net, san: m.san, piece: m.captured, square: m.to };
  }
  return worst && worst.net - gained >= 2 ? worst : null;
}

// Фраза «отдаёшь ладью на h1» для объяснения жертвы
export const sacrificeText = (s) => `${ACC[s.piece]} на ${s.square}`;

// Лучшее немедленное взятие для стороны, которая ходит: ценность взятого минус свою фигуру, если поле защищено
function bestCapture(pos) {
  let best = 0;
  for (const m of pos.moves({ verbose: true })) {
    if (!m.captured) continue;
    const t = new Chess(pos.fen());
    t.move(m);
    best = Math.max(best, VAL[m.captured] - (t.isAttacked(m.to, t.turn()) ? VAL[m.piece] : 0));
  }
  return best;
}

// moves: SAN; positions[i] = {score, second, uci} для позиции после i полуходов
export function buildReview(moves, positions) {
  const chess = new Chess();
  const evals = positions.map((p, i) => {
    const cp = relCp(p.score);
    return i % 2 === 0 ? cp : -cp; // партия с начальной позиции: чётные полуходы = ход белых
  });
  const cls = [];
  const best = [];
  for (let i = 0; i < moves.length; i++) {
    const p = positions[i];
    const legalCount = chess.moves().length;
    const fenBefore = chess.fen();
    const move = chess.move(moves[i]);
    const uci = move.from + move.to + (move.promotion || '');
    const wpBefore = winPct(relCp(p.score));
    const wpAfter = 100 - winPct(relCp(positions[i + 1]?.score));
    const loss = Math.max(0, wpBefore - wpAfter) / 100;
    const isBest = uci === p.uci;
    const gap = p.second ? (wpBefore - winPct(relCp(p.second))) / 100 : 1;
    // без этого хода позиция не была бы и так полностью выигранной (по второй линии движка)
    const wpAlt = p.second ? winPct(relCp(p.second)) : wpBefore;
    let c;
    if (legalCount === 1) c = 'forced';
    // Блестящий (правила chess.com): лучший или почти лучший ход, жертва фигуры, после хода позиция не хуже равной
    else if ((isBest || loss < 0.02) && wpAfter >= 50 && wpAlt < 90 && isSacrifice(chess, move)) c = 'brilliant';
    // «Лучший» только за ход движка или равный ему по оценке (разница меньше 0.1 пешки), иначе в выигранной позиции лучшим стал бы почти любой ход
    else if (isBest || relCp(p.score) + relCp(positions[i + 1]?.score) < 10) {
      if (isBest && gap >= 0.2 && wpBefore < 95) c = 'great';
      else c = 'best';
    } else if (loss < 0.02) c = 'excellent';
    else if (loss < 0.05) c = 'good';
    else if (loss < 0.1) c = 'inaccuracy';
    else if (loss < 0.2) c = 'mistake';
    else c = 'blunder';
    // соперник только что ошибся, а мы не наказали
    if ((c === 'inaccuracy' || c === 'mistake') && ['mistake', 'blunder'].includes(cls[i - 1])) c = 'miss';
    // мат решает всё, даже если позиция и так была плохой
    const before = relCp(p.score);
    const after = -relCp(positions[i + 1]?.score);
    if (after <= -9000 && before > -9000) c = 'blunder'; // подставился под мат
    else if (before >= 9000 && after < 9000) c = 'miss'; // упустил мат
    cls.push(c);
    best.push(isBest ? null : sanOf(fenBefore, p.uci));
  }
  return { evals, cls, best, accuracy: gameAccuracy(evals), counts: countCls(cls), v: 2 }; // v2: «Блестящий» по правилам chess.com
}

function countCls(cls) {
  const counts = { w: {}, b: {} };
  cls.forEach((c, i) => {
    const side = i % 2 === 0 ? 'w' : 'b';
    counts[side][c] = (counts[side][c] || 0) + 1;
  });
  return counts;
}

// Разбор до v2: дописываем «Блестящие» по новым правилам за обе стороны, чтобы их было видно в просмотре
export function upgradeAnalysis(moves, a) {
  if (!a?.evals || !a.cls || a.v === 2 || !moves?.length) return a;
  const cls = [...a.cls];
  for (const player of ['w', 'b']) for (const { ply } of brilliantsOf({ moves, player, analysis: a })) cls[ply - 1] = 'brilliant';
  return { ...a, cls, counts: countCls(cls), v: 2 };
}

// Блестящие ходы игрока в разобранной партии: [{ply, san}], ply с 1. Разборы до v2 пересчитываем по сохранённым
// оценкам; второй линии движка там нет, поэтому «и так выигрывал» проверяем по позиции до хода.
export function brilliantsOf(h) {
  const a = h?.analysis;
  if (!a?.evals || !h.moves?.length || !h.player) return [];
  const out = [];
  const c = new Chess();
  try {
    for (let i = 0; i < h.moves.length; i++) {
      const m = c.move(h.moves[i]);
      if ((i % 2 === 0 ? 'w' : 'b') !== h.player) continue;
      let ok = a.cls?.[i] === 'brilliant';
      if (!ok && a.v !== 2 && a.cls?.[i] !== 'forced') {
        const sign = h.player === 'w' ? 1 : -1;
        const wb = winPct(sign * a.evals[i]);
        const wa = winPct(sign * a.evals[i + 1]);
        // второй линии нет: «и так выигрывал» по оценке до хода, порог как у второй линии в buildReview
        ok = (a.best?.[i] == null || wb - wa < 2) && wa >= 50 && wb < 90 && isSacrifice(c, m);
      }
      if (ok) out.push({ ply: i + 1, san: m.san });
    }
  } catch { /* битая запись партии */ }
  return out;
}

function sanOf(fen, uci) {
  if (!uci) return null;
  const m = new Chess(fen).moves({ verbose: true }).find((x) => x.from + x.to + (x.promotion || '') === uci);
  return m ? m.san : null;
}

// Значок класса в SVG. size = диаметр в px.
export function badgeSvg(c, size = 18) {
  const m = CLASS_META[c];
  const fs = m.sym.length > 1 ? 9 : 12;
  return `<svg width="${size}" height="${size}" viewBox="0 0 20 20" aria-label="${m.label}"><circle cx="10" cy="10" r="9.5" fill="${m.color}"/><text x="10" y="10" dy="0.35em" text-anchor="middle" font-size="${fs}" font-weight="800" font-family="-apple-system,Segoe UI,sans-serif" fill="#fff">${m.sym}</text></svg>`;
}

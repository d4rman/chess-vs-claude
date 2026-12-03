// Модовый режим: шахматы со скиллами. Взятые фигуры соперника копятся в «банке» и тратятся на скиллы.
// Каждый скилл занимает ход. Взятия скиллом (прыжок через портал, гибель по связи) в банк не идут.
import { Chess } from 'chess.js';

export const SKILLS = {
  portal: { name: 'Портал', cost: { p: 2 }, about: 'Две клетки: твоя фигура (не пешка), вставшая на первую, следующим ходом может прыгнуть на вторую. Один прыжок.' },
  link: { name: 'Связь', cost: { n: 1, p: 1 }, about: 'Свяжи свою фигуру с фигурой соперника: если одну заберут, погибнет и вторая. Короли не связываются.' },
  swap: { name: 'Обмен', cost: { b: 1, n: 1 }, about: '3 твоих фигуры на выбор, потом 3 фигуры соперника: выбранные меняются местами. Ферзь только на ферзя или ладью, король только на короля.' },
  revive: { name: 'Возрождение', cost: { q: 1 }, about: 'За взятого ферзя: слон, конь или две пешки на их начальные клетки.' },
};

export const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const opp = (c) => (c === 'w' ? 'b' : 'w');
const clone = (x) => JSON.parse(JSON.stringify(x));
const emptyBank = () => ({ p: 0, n: 0, b: 0, r: 0, q: 0 });

export const newModGame = (fen = START) => ({ fen, bank: { w: emptyBank(), b: emptyBank() }, portals: [], links: [], seen: {}, last: null, result: null });

export const turn = (st) => st.fen.split(' ')[1];
const board = (st) => new Chess(st.fen, { skipValidation: true });

export const canPay = (st, side, skill) => Object.entries(SKILLS[skill].cost).every(([t, n]) => st.bank[side][t] >= n);
function pay(st, side, skill) {
  for (const [t, n] of Object.entries(SKILLS[skill].cost)) st.bank[side][t] -= n;
}

const linkOf = (st, sq) => st.links.find((l) => l.w === sq || l.b === sq);
const moveTracked = (st, from, to) => {
  for (const l of st.links) for (const c of ['w', 'b']) if (l[c] === from) l[c] = to;
};
// Фигуру на sq взяли ходом from-to (клетки до хода): связь рвётся, напарник тоже погибает, даже если это сам взявший
function killLinked(st, chess, sq, from, to) {
  const l = linkOf(st, sq);
  if (!l) return;
  st.links = st.links.filter((x) => x !== l);
  const other = l.w === sq ? l.b : l.w;
  chess.remove(other === from ? to : other);
}

// Права на рокировку остаются, только если король и ладья на месте
function castling(prev, chess) {
  const at = (sq, t, c) => { const p = chess.get(sq); return p && p.type === t && p.color === c; };
  const keep = { K: at('e1', 'k', 'w') && at('h1', 'r', 'w'), Q: at('e1', 'k', 'w') && at('a1', 'r', 'w'), k: at('e8', 'k', 'b') && at('h8', 'r', 'b'), q: at('e8', 'k', 'b') && at('a8', 'r', 'b') };
  const s = [...prev].filter((c) => keep[c]).join('');
  return s || '-';
}

const kingSq = (chess, c) => chess.findPiece({ type: 'k', color: c })[0];
const posKey = (fen) => fen.split(' ').slice(0, 3).join(' ');

// Собирает итоговую позицию после хода или скилла. null, если позиция недопустима.
function finish(st, chess, mover, { ep = '-', reset = true, castle = null } = {}) {
  const [, , prevCastle, , half, full] = st.fen.split(' ');
  const placement = chess.fen().split(' ')[0];
  const rows = placement.split('/');
  if (/p/i.test(rows[0]) || /p/i.test(rows[7])) return null; // пешка на крайней горизонтали
  const fen = [placement, opp(mover), castling(castle ?? prevCastle, chess), ep, reset ? 0 : +half + 1, mover === 'b' ? +full + 1 : +full].join(' ');
  const c = new Chess(fen, { skipValidation: true });
  const k = kingSq(c, mover);
  if (!k || !kingSq(c, opp(mover)) || c.isAttacked(k, opp(mover))) return null;
  st.fen = fen;
  const key = posKey(fen);
  st.seen[key] = (st.seen[key] || 0) + 1;
  return st;
}

// ---------- ходы ----------
// Обычные ходы chess.js плюс прыжки через порталы. {from, to, promotion?, portal?}
export function legalMoves(st) {
  const chess = board(st);
  const side = chess.turn();
  const out = [];
  for (const m of chess.moves({ verbose: true })) {
    const mv = { from: m.from, to: m.to, promotion: m.promotion };
    if (applyMove(st, mv, true)) out.push(mv);
  }
  for (const p of st.portals) {
    if (p.side !== side) continue;
    const pc = chess.get(p.a);
    const dst = chess.get(p.b);
    if (!pc || pc.color !== side || pc.type === 'p') continue;
    if (dst && (dst.color === side || dst.type === 'k')) continue;
    const mv = { from: p.a, to: p.b, portal: true };
    if (applyMove(st, mv, true)) out.push(mv);
  }
  return out;
}

// Возвращает новое состояние или null. dry: только проверка
export function applyMove(st0, mv, dry = false) {
  const st = clone(st0);
  const chess = board(st);
  const side = chess.turn();
  let info;
  if (mv.portal) {
    const p = st.portals.find((x) => x.side === side && x.a === mv.from && x.b === mv.to);
    const pc = chess.get(mv.from);
    if (!p || !pc || pc.type === 'p' || pc.color !== side) return null;
    const dst = chess.get(mv.to);
    if (dst && (dst.color === side || dst.type === 'k')) return null;
    st.portals = st.portals.filter((x) => x !== p);
    chess.remove(mv.from);
    chess.put(pc, mv.to);
    if (dst) killLinked(st, chess, mv.to, mv.from, mv.to);
    moveTracked(st, mv.from, mv.to);
    info = { from: mv.from, to: mv.to, captured: dst?.type, portal: true };
    if (!finish(st, chess, side)) return null;
  } else {
    let m;
    try { m = chess.move({ from: mv.from, to: mv.to, promotion: mv.promotion }); } catch { return null; }
    const capSq = m.flags.includes('e') ? m.to[0] + m.from[1] : m.to;
    if (m.captured) {
      st.bank[side][m.captured]++;
      killLinked(st, chess, capSq, m.from, m.to);
    }
    moveTracked(st, m.from, m.to);
    if (m.flags.includes('k') || m.flags.includes('q')) {
      const r = { g1: ['h1', 'f1'], c1: ['a1', 'd1'], g8: ['h8', 'f8'], c8: ['a8', 'd8'] }[m.to];
      moveTracked(st, r[0], r[1]);
    }
    const [, , castle, ep] = chess.fen().split(' ');
    const reset = !!m.captured || m.piece === 'p';
    if (!finish(st, chess, side, { ep, reset, castle: castle === '-' ? '' : castle })) return null;
    info = { from: m.from, to: m.to, captured: m.captured, san: m.san };
  }
  if (dry) return st;
  st.last = info;
  st.result = resultOf(st);
  return st;
}

// ---------- скиллы ----------
function useSkill(st0, skill, fn) {
  const st = clone(st0);
  const side = turn(st);
  if (st.result || !canPay(st, side, skill)) return null;
  const chess = board(st);
  if (fn(st, chess, side) === false) return null;
  pay(st, side, skill);
  if (!finish(st, chess, side)) return null;
  st.last = { skill, side };
  st.result = resultOf(st);
  return st;
}

// Клетки для портала: первая не под фигурой соперника, вторая не под своей фигурой и не под королём
export function portalSquares(st, a = null) {
  const chess = board(st);
  const side = turn(st);
  return chess.board().flat().map((_, i) => 'abcdefgh'[i % 8] + (8 - Math.floor(i / 8))).filter((sq) => {
    const p = chess.get(sq);
    if (a == null) return !p || p.color === side;
    return sq !== a && (!p || (p.color !== side && p.type !== 'k'));
  });
}
export const addPortal = (st, a, b) => useSkill(st, 'portal', (s, chess, side) => {
  if (!portalSquares(st).includes(a) || !portalSquares(st, a).includes(b)) return false;
  s.portals.push({ side, a, b });
});

export function linkSquares(st, mine = null) {
  const chess = board(st);
  const side = turn(st);
  const want = mine == null ? side : opp(side);
  return chess.board().flat().filter((p) => p && p.color === want && p.type !== 'k' && !linkOf(st, p.square)).map((p) => p.square);
}
export const addLink = (st, mine, theirs) => useSkill(st, 'link', (s, chess, side) => {
  if (!linkSquares(st).includes(mine) || !linkSquares(st, mine).includes(theirs)) return false;
  s.links.push(side === 'w' ? { w: mine, b: theirs } : { w: theirs, b: mine });
});

// Можно ли менять мою фигуру a на фигуру соперника b
function swapOk(st, a, b) {
  const chess = board(st);
  const pa = chess.get(a);
  const pb = chess.get(b);
  if (!pa || !pb || pa.color === pb.color) return false;
  if ((pa.type === 'k') !== (pb.type === 'k')) return false;
  if (pa.type === 'q' && !'qr'.includes(pb.type)) return false;
  if (pb.type === 'q' && !'qr'.includes(pa.type)) return false;
  if (pa.type === 'k' && chess.inCheck()) return false; // своему королю ничего не должно угрожать
  const after = doSwap(st, a, b);
  if (!after) return false;
  if (pa.type === 'k' && new Chess(after.fen).isCheckmate()) return false; // и сопернику не будет мата
  return true;
}
const pick3 = (arr, rnd) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, 3); };
const piecesOf = (chess, c) => chess.board().flat().filter((p) => p && p.color === c).map((p) => p.square);

// 3 случайные свои фигуры, у которых есть хотя бы один допустимый обмен
export function swapOffer(st, rnd = Math.random) {
  const chess = board(st);
  const side = turn(st);
  const theirs = piecesOf(chess, opp(side));
  return pick3(piecesOf(chess, side).filter((a) => theirs.some((b) => swapOk(st, a, b))), rnd);
}
export function swapTargets(st, a, rnd = Math.random) {
  const chess = board(st);
  return pick3(piecesOf(chess, opp(turn(st))).filter((b) => swapOk(st, a, b)), rnd);
}
function doSwap(st, a, b) {
  return useSkill(st, 'swap', (s, chess) => {
    const pa = chess.get(a);
    const pb = chess.get(b);
    if (!pa || !pb) return false;
    chess.remove(a); chess.remove(b);
    chess.put(pa, b); chess.put(pb, a);
    for (const l of s.links) for (const c of ['w', 'b']) l[c] = l[c] === a ? b : l[c] === b ? a : l[c];
  });
}
export const swap = (st, a, b) => (swapOk(st, a, b) ? doSwap(st, a, b) : null);

// Начальные клетки для возрождения, только пустые
export function reviveSquares(st) {
  const chess = board(st);
  const side = turn(st);
  const r = side === 'w' ? '1' : '8';
  const pr = side === 'w' ? '2' : '7';
  const free = (sqs) => sqs.filter((s) => !chess.get(s));
  return { b: free(['c' + r, 'f' + r]), n: free(['b' + r, 'g' + r]), p: free([...'abcdefgh'].map((f) => f + pr)) };
}
export const revive = (st, kind, squares) => useSkill(st, 'revive', (s, chess, side) => {
  const ok = reviveSquares(st)[kind] || [];
  const need = kind === 'p' ? 2 : 1;
  if (squares.length !== need || new Set(squares).size !== need || !squares.every((q) => ok.includes(q))) return false;
  for (const q of squares) chess.put({ type: kind, color: side }, q);
});

// ---------- конец партии ----------
// shortcut: мат и пат считаются по ходам, без учёта скиллов, которые могли бы спасти
export function resultOf(st) {
  const chess = new Chess(st.fen, { skipValidation: true });
  const side = chess.turn();
  const moves = legalMoves({ ...st, result: null });
  if (!moves.length) {
    return chess.inCheck() ? { winner: opp(side), reason: 'мат' } : { winner: null, reason: 'пат' };
  }
  if (chess.isInsufficientMaterial()) return { winner: null, reason: 'недостаточно материала' };
  if (+st.fen.split(' ')[4] >= 100) return { winner: null, reason: 'правило 50 ходов' };
  if ((st.seen[posKey(st.fen)] || 0) >= 3) return { winner: null, reason: 'троекратное повторение' };
  return null;
}

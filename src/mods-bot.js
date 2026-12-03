// Бот модового режима: ходы берёт у движка, скиллы оценивает движком по итоговой позиции.
import { Chess } from 'chess.js';
import * as M from './mods.js';
import { relCp } from './review.js';

const key = (m) => m.from + m.to + (m.promotion || '');
const material = (fen, c) => new Chess(fen, { skipValidation: true }).board().flat().reduce((s, p) => s + (p && p.color === c ? M.VAL[p.type] : 0), 0);
const MARGIN = 30; // скилл стоит фигур из банка, тратим только с явной пользой

// search(fen, {multipv}) -> {pvs:[{score, uci}]}; evaluate(fen) -> score от стороны, которая ходит
// Возвращает действие: {type:'move', mv} | {type:'portal', a, b} | {type:'link', mine, theirs} | {type:'swap', a, b} | {type:'revive', kind, squares}
export async function botAction(st, { search, evaluate, random = 0, rnd = Math.random }) {
  const side = M.turn(st);
  const moves = M.legalMoves(st);
  if (!moves.length) return null;
  if (random && rnd() < random) return { type: 'move', mv: moves[Math.floor(rnd() * moves.length)] };

  // обычный ход: штраф, если по связи погибнет своя фигура
  let best = null;
  const r = await search(st.fen, { multipv: 5 });
  for (const pv of r.pvs || []) {
    const mv = moves.find((m) => !m.portal && key(m) === pv.uci);
    if (!mv) continue;
    const after = M.applyMove(st, mv);
    const lost = Math.max(0, material(st.fen, side) - material(after.fen, side));
    const sc = relCp(pv.score) - lost * 100;
    if (!best || sc > best.sc) best = { sc, act: { type: 'move', mv } };
  }
  if (!best) best = { sc: -Infinity, act: { type: 'move', mv: moves.find((m) => !m.portal) || moves[0] } };

  const cands = [];
  const scoreOf = async (next) => (next ? -relCp(await evaluate(next.fen)) : -Infinity);
  const add = async (act, next, bonus = 0) => { if (next) cands.push({ sc: (await scoreOf(next)) + bonus, act }); };

  for (const mv of moves.filter((m) => m.portal)) await add({ type: 'move', mv }, M.applyMove(st, mv));

  if (M.canPay(st, side, 'revive')) {
    const sq = M.reviveSquares(st);
    for (const s of sq.b) await add({ type: 'revive', kind: 'b', squares: [s] }, M.revive(st, 'b', [s]));
    for (const s of sq.n) await add({ type: 'revive', kind: 'n', squares: [s] }, M.revive(st, 'n', [s]));
    const pawns = sq.p.slice().sort((a, b) => Math.abs(a.charCodeAt(0) - 100.5) - Math.abs(b.charCodeAt(0) - 100.5)).slice(0, 2);
    if (pawns.length === 2) await add({ type: 'revive', kind: 'p', squares: pawns }, M.revive(st, 'p', pawns));
  }

  if (M.canPay(st, side, 'swap')) {
    for (const a of M.swapOffer(st, rnd)) {
      for (const b of M.swapTargets(st, a, rnd)) await add({ type: 'swap', a, b }, M.swap(st, a, b));
    }
  }

  const chess = new Chess(st.fen, { skipValidation: true });
  const mine = chess.board().flat().filter((p) => p && p.color === side && p.type !== 'k');
  const theirs = chess.board().flat().filter((p) => p && p.color !== side && p.type !== 'k');
  const top = theirs.slice().sort((a, b) => M.VAL[b.type] - M.VAL[a.type])[0];

  // связь: самую дешёвую свою фигуру под ударом (или просто самую дешёвую) с самой ценной фигурой соперника
  if (M.canPay(st, side, 'link') && top && M.VAL[top.type] >= 5) {
    const free = M.linkSquares(st);
    const own = mine.filter((p) => free.includes(p.square)).sort((a, b) =>
      (chess.isAttacked(b.square, top.color) - chess.isAttacked(a.square, top.color)) || M.VAL[a.type] - M.VAL[b.type])[0];
    const target = M.linkSquares(st, own?.square).includes(top.square) ? top : null;
    if (own && target) await add({ type: 'link', mine: own.square, theirs: target.square }, M.addLink(st, own.square, target.square), 40 + 30 * (M.VAL[target.type] - M.VAL[own.type]));
  }

  // портал: вторая клетка на ценной фигуре соперника, первая там, куда своя фигура дойдёт за ход и где её не возьмут
  if (M.canPay(st, side, 'portal') && top && M.VAL[top.type] >= 5 && !st.portals.some((p) => p.side === side)) {
    const hop = moves.filter((m) => !m.portal && !m.promotion)
      .map((m) => ({ m, p: chess.get(m.from) }))
      .filter(({ m, p }) => p.type !== 'p' && p.type !== 'k' && !chess.get(m.to) && !chess.isAttacked(m.to, top.color))
      .sort((a, b) => M.VAL[a.p.type] - M.VAL[b.p.type])[0];
    if (hop) await add({ type: 'portal', a: hop.m.to, b: top.square }, M.addPortal(st, hop.m.to, top.square), 25 * M.VAL[top.type]);
  }

  const skill = cands.sort((a, b) => b.sc - a.sc)[0];
  return skill && skill.sc > best.sc + MARGIN ? skill.act : best.act;
}

// Применяет действие бота или игрока к состоянию
export function applyAction(st, act) {
  if (act.type === 'move') return M.applyMove(st, act.mv);
  if (act.type === 'portal') return M.addPortal(st, act.a, act.b);
  if (act.type === 'link') return M.addLink(st, act.mine, act.theirs);
  if (act.type === 'swap') return M.swap(st, act.a, act.b);
  if (act.type === 'revive') return M.revive(st, act.kind, act.squares);
  return null;
}

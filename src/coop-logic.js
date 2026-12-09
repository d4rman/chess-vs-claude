// Правила режима «вдвоём против бота»: чистые функции над state, возвращают новый state или null, если действие не к месту
import { replay, gameResult } from './logic.js';

export const newCoop = (bot, side) => ({ kind: 'coop', bot, side, moves: [], props: {}, chat: [], result: null });
export const position = (st) => replay(st.moves);
const teamTurn = (st) => !st.result && position(st).turn() === st.side;

function play(st, san) {
  const c = position(st);
  let m;
  try { m = c.move(san); } catch { return null; }
  return { ...st, moves: [...st.moves, m.san], props: {}, result: gameResult(c) };
}

// Предложить ход; совпал с ходом друга, значит он сыгран
export function propose(st, uid, san) {
  if (!teamTurn(st)) return null;
  if (Object.entries(st.props).some(([u, s]) => u !== uid && s === san)) return play(st, san);
  return { ...st, props: { ...st.props, [uid]: san } };
}

// Согласиться с ходом друга
export function acceptPartner(st, uid) {
  const his = Object.entries(st.props).find(([u]) => u !== uid)?.[1];
  return his && teamTurn(st) ? play(st, his) : null;
}

export function botMove(st, uci) {
  if (st.result || teamTurn(st)) return null;
  return play(st, { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
}

export const chat = (st, uid, t) => ({ ...st, chat: [...st.chat, { u: uid, t }].slice(-50) });
export const resign = (st) => (st.result ? null : { ...st, result: { winner: st.side === 'w' ? 'b' : 'w', reason: 'Сдались' } });
export const needsMe = (st, uid) => teamTurn(st) && !st.props[uid];
export const movesText = (moves) => moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(' ');

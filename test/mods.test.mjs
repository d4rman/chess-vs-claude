import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import * as M from '../src/mods.js';

const at = (st, sq) => new Chess(st.fen, { skipValidation: true }).get(sq);
const play = (st, from, to, extra = {}) => { const r = M.applyMove(st, { from, to, ...extra }); assert.ok(r, `ход ${from}${to}`); return r; };
const rich = (fen) => { const st = M.newModGame(fen); for (const c of ['w', 'b']) st.bank[c] = { p: 4, n: 2, b: 2, r: 0, q: 1 }; return st; };

test('mods: взятие пополняет банк, скилл тратит', () => {
  let st = M.newModGame('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1');
  st = play(st, 'e4', 'd5');
  assert.equal(st.bank.w.p, 1);
  assert.equal(M.canPay(st, 'w', 'portal'), false);
  st.bank.w.p = 2;
  st = play(st, 'e8', 'e7');
  const s2 = M.addPortal(st, 'e2', 'e6');
  assert.ok(s2);
  assert.equal(s2.bank.w.p, 0);
  assert.equal(M.turn(s2), 'b'); // скилл занимает ход
});

test('mods: портал, один прыжок, пешке нельзя, взятие в банк не идёт', () => {
  let st = rich('3qk3/8/8/8/8/8/8/R3K3 w - - 0 1');
  st = M.addPortal(st, 'b1', 'd8');
  st = play(st, 'e8', 'f7');
  st = play(st, 'a1', 'b1');
  st = play(st, 'f7', 'g7');
  assert.ok(M.legalMoves(st).some((m) => m.portal && m.to === 'd8'));
  const bankBefore = st.bank.w.q;
  st = play(st, 'b1', 'd8', { portal: true });
  assert.equal(at(st, 'd8').type, 'r');
  assert.equal(st.bank.w.q, bankBefore);
  assert.equal(st.portals.length, 0);

  let p = rich('4k3/8/8/8/8/8/1P6/4K3 w - - 0 1');
  p = M.addPortal(p, 'b2', 'b7');
  p = play(p, 'e8', 'd8');
  assert.ok(!M.legalMoves(p).some((m) => m.portal));
});

test('mods: связь работает в обе стороны и ходит за фигурой', () => {
  // белый ферзь d1 связан с чёрным ферзём d8; чёрная пешка e2 берёт ферзя d1
  let st = rich('3qk3/8/8/8/8/8/4p3/3QK2R w - - 0 1');
  st = M.addLink(st, 'd1', 'd8');
  st = play(st, 'e2', 'd1', { promotion: 'q' });
  assert.equal(at(st, 'd8'), undefined); // ферзь d8 погиб по связи
  assert.equal(st.links.length, 0);

  let s = rich('3qk3/8/8/8/8/8/8/3QK3 w - - 0 1');
  s = M.addLink(s, 'd1', 'd8');
  s = play(s, 'd8', 'd5');
  assert.deepEqual(s.links[0], { w: 'd1', b: 'd5' });
  s = play(s, 'd1', 'd5'); // забрал ферзя, мой ферзь исчез
  assert.equal(at(s, 'd5'), undefined);
  assert.equal(s.bank.w.q, 2);
});

test('mods: королей не связывают, ход под шах из-за гибели по связи запрещён', () => {
  const st = rich('4k3/8/8/8/8/8/8/3QK3 w - - 0 1');
  assert.ok(!M.linkSquares(st).includes('e1'));
  assert.equal(M.addLink(st, 'e1', 'e8'), null);
  // белая ладья e2 закрывает короля от ферзя e8; она связана с чёрным конём a5. Если белые возьмут коня, ладья исчезнет и король под шахом
  let s = rich('4q2k/8/8/n7/8/8/4R3/1B2K3 w - - 0 1');
  s = M.addLink(s, 'e2', 'a5');
  s = play(s, 'h8', 'g8');
  assert.ok(!M.legalMoves(s).some((m) => m.to === 'a5'));
});

test('mods: обмен с правилами ферзя и короля', () => {
  const st = rich('r2qk3/8/8/8/8/8/7K/1N1Q4 w - - 0 1');
  const t = M.swapTargets(st, 'd1', () => 0.1);
  assert.ok(t.every((sq) => ['a8', 'd8'].includes(sq)));
  assert.equal(M.swap(st, 'b1', 'd8'), null); // конь на ферзя нельзя
  assert.equal(M.swap(st, 'b1', 'e8'), null); // конь на короля нельзя
  const s = M.swap(st, 'd1', 'a8');
  assert.equal(at(s, 'a8').color, 'w');
  assert.equal(at(s, 'd1').type, 'r');
  assert.equal(at(s, 'd1').color, 'b');
  assert.ok(M.swapOffer(st, Math.random).length <= 3);
});

test('mods: возрождение только на пустые начальные клетки, без ферзя и ладьи', () => {
  const st = rich('4k3/8/8/8/8/8/PPPPPP2/4K3 w - - 0 1');
  const sq = M.reviveSquares(st);
  assert.deepEqual(sq.b, ['c1', 'f1']);
  assert.deepEqual(sq.p, ['g2', 'h2']);
  assert.equal(M.revive(st, 'q', ['d1']), null);
  assert.equal(M.revive(st, 'p', ['g2']), null);
  const s = M.revive(st, 'p', ['g2', 'h2']);
  assert.equal(at(s, 'h2').type, 'p');
  assert.equal(s.bank.w.q, 0);
  assert.equal(M.revive(M.newModGame(st.fen), 'n', ['b1']), null); // нечем платить
});

test('mods: мат и рокировка с отслеживанием связи', () => {
  let st = M.newModGame();
  for (const [f, t] of [['f2', 'f3'], ['e7', 'e5'], ['g2', 'g4'], ['d8', 'h4']]) st = play(st, f, t);
  assert.deepEqual(st.result, { winner: 'b', reason: 'мат' });
  let c = rich('4k3/8/8/8/8/8/8/4K2R w K - 0 1');
  c = M.addLink(c, 'h1', 'e8') || c; // король не связывается
  c = rich('3nk3/8/8/8/8/8/8/4K2R w K - 0 1');
  c = M.addLink(c, 'h1', 'd8');
  c = play(c, 'e8', 'e7');
  c = play(c, 'e1', 'g1');
  assert.deepEqual(c.links[0], { w: 'f1', b: 'd8' });
});

test('mods-bot: возрождает при выгоде, иначе ходит движком', async () => {
  const { botAction, applyAction } = await import('../src/mods-bot.js');
  const st = rich('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
  const search = async () => ({ pvs: [{ uci: 'e1e2', score: { cp: 0 } }] });
  // оценка: чем больше белого материала, тем хуже для чёрных (сторона, которая ходит после скилла)
  const evaluate = async (fen) => ({ cp: -100 * (fen.split(' ')[0].match(/[NBP]/g) || []).length });
  const act = await botAction(st, { search, evaluate });
  assert.equal(act.type, 'revive');
  assert.ok(applyAction(st, act));
  const plain = M.newModGame(st.fen);
  const a2 = await botAction(plain, { search, evaluate });
  assert.deepEqual(a2, { type: 'move', mv: { from: 'e1', to: 'e2', promotion: undefined } });
});

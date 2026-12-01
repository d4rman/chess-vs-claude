import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import * as L from '../src/logic.js';

const legalAt = (moves) => L.replay(moves).moves({ verbose: true });

test('parseClaudeMove: чистый JSON', () => {
  const r = L.parseClaudeMove('{"move":"Nf3","comment":"ну давай"}', legalAt([]));
  assert.deepEqual(r, { san: 'Nf3', comment: 'ну давай' });
});

test('parseClaudeMove: JSON в markdown и с текстом вокруг', () => {
  const r = L.parseClaudeMove('Мой ход:\n```json\n{"move": "e4", "comment": "x"}\n```', legalAt([]));
  assert.equal(r.san, 'e4');
});

test('parseClaudeMove: UCI-нотация и лишние символы', () => {
  assert.equal(L.parseClaudeMove('{"move":"e2e4"}', legalAt([])).san, 'e4');
  assert.equal(L.parseClaudeMove('{"move":"g1-f3"}', legalAt([])).san, 'Nf3');
  assert.equal(L.parseClaudeMove('{"move":"Nf3!"}', legalAt([])).san, 'Nf3');
});

test('parseClaudeMove: ошибки', () => {
  assert.match(L.parseClaudeMove('', legalAt([])).error, /пустой/);
  assert.match(L.parseClaudeMove('я хожу e4', legalAt([])).error, /не JSON/);
  assert.match(L.parseClaudeMove('{"move": e4}', legalAt([])).error, /кривой/);
  assert.match(L.parseClaudeMove('{"comment":"a"}', legalAt([])).error, /move/);
  assert.match(L.parseClaudeMove('{"move":"Ke2"}', legalAt([])).error, /нелегален/);
});

test('рокировка: O-O, 0-0 и e1g1 дают одну и ту же рокировку', () => {
  const pre = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
  const legal = legalAt(pre);
  for (const m of ['O-O', '0-0', 'e1g1']) assert.equal(L.parseClaudeMove(`{"move":"${m}"}`, legal).san, 'O-O');
  const c = L.replay([...pre, 'O-O']);
  assert.equal(c.get('g1').type, 'k');
  assert.equal(c.get('f1').type, 'r');
  // король прошёл через шах: рокировка запрещена
  const c2 = new Chess('4k3/8/8/8/8/8/5r2/4K2R w K - 0 1');
  assert.ok(!c2.moves().includes('O-O'));
});

test('превращение пешки: варианты и разбор', () => {
  const c = new Chess('8/P7/8/8/8/7k/8/4K3 w - - 0 1');
  const promos = c.moves({ verbose: true }).filter((m) => m.from === 'a7' && m.to === 'a8').map((m) => m.promotion).sort();
  assert.deepEqual(promos, ['b', 'n', 'q', 'r']);
  const legal = c.moves({ verbose: true });
  assert.equal(L.parseClaudeMove('{"move":"a8=Q"}', legal).san, 'a8=Q');
  assert.equal(L.parseClaudeMove('{"move":"a8N"}', legal).san, 'a8=N');
  assert.equal(L.parseClaudeMove('{"move":"a7a8r"}', legal).san, 'a8=R');
  c.move('a8=N');
  assert.equal(c.get('a8').type, 'n');
});

test('взятие на проходе', () => {
  const c = L.replay(['e4', 'a6', 'e5', 'd5']);
  assert.ok(c.moves().includes('exd6'));
  c.move('exd6');
  assert.equal(c.get('d5'), undefined);
});

test('undoForPlayer: откат моего хода и ответа ИИ', () => {
  assert.deepEqual(L.undoForPlayer(['e4', 'e5', 'Nf3', 'Nc6'], 'w'), ['e4', 'e5']);
  assert.deepEqual(L.undoForPlayer(['e4'], 'w'), []); // ИИ ещё думает
  assert.deepEqual(L.undoForPlayer(['e4', 'e5', 'Nf3'], 'b'), ['e4']);
  assert.deepEqual(L.undoForPlayer(['e4'], 'b'), ['e4']); // моих ходов нет
  assert.deepEqual(L.undoForPlayer([], 'w'), []);
});

test('результат: мат, пат, троекратка', () => {
  assert.deepEqual(L.gameResult(L.replay(['f3', 'e5', 'g4', 'Qh4#'])), { winner: 'b', reason: 'Мат' });
  assert.equal(L.gameResult(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')).reason, 'Пат');
  const rep = L.replay(['Nf3', 'Nf6', 'Ng1', 'Ng8', 'Nf3', 'Nf6', 'Ng1', 'Ng8']);
  assert.equal(L.gameResult(rep).reason, 'Троекратное повторение');
  assert.equal(L.gameResult(L.replay(['e4'])), null);
});

test('оценка: перевод в позицию белых и метки анализа', () => {
  assert.equal(L.toWhiteCp({ cp: 50 }, 'w'), 50);
  assert.equal(L.toWhiteCp({ cp: 50 }, 'b'), -50);
  assert.equal(L.toWhiteCp({ mate: 2 }, 'b'), -9998);
  assert.equal(L.toWhiteCp({ mate: 0 }, 'w'), -10000);
  assert.equal(L.evalText(9998), 'M2');
  assert.equal(L.evalText(-130), '-1.3');
  assert.deepEqual(L.parseScore('info depth 12 seldepth 15 multipv 1 score cp -34 nodes 1'), { cp: -34 });
  assert.deepEqual(L.parseScore('info depth 5 score mate 3 pv e2e4'), { mate: 3 });
  // ходы белых: 20 -> -250 (зевок ??), -260 -> -380 (ошибка ?); ходы чёрных не размечаются
  assert.deepEqual(L.analysisMarks([20, -250, -260, -380, -380], 'w'), ['??', '', '?', '']);
  assert.deepEqual(L.analysisMarks([20, 40, 300], 'b'), ['', '??']);
});

test('промпт содержит FEN, ходы, цвет и список легальных', () => {
  const chess = L.replay(['e4']);
  const { system, user } = L.buildClaudePrompt({ chess, aiColor: 'b', level: 'easy', comments: true });
  assert.match(system, /чёрными/);
  assert.match(system, /comment/);
  assert.match(user, /FEN: rnbqkbnr\/pppppppp\/8\/8\/4P3/);
  assert.match(user, /1\. e4/);
  assert.match(user, /Nf6/);
});

test('стоимость и PGN', () => {
  const c = L.costOf({ input_tokens: 1_000_000, output_tokens: 1_000_000 }, 'claude-haiku-5-5');
  assert.equal(c.in, 1_000_000);
  assert.ok(Math.abs(c.cost - 0.6) < 1e-9);
  const pgn = L.buildPgn({ moves: ['f3', 'e5', 'g4', 'Qh4#'], date: '2026-12-01T10:00:00Z', result: { winner: 'b' } }, 'Я', 'Claude');
  assert.match(pgn, /\[Result "0-1"\]/);
  assert.match(pgn, /2\. g4 Qh4# 0-1/);
  new Chess().loadPgn(pgn); // не кидает
});

test('лучший ход: UCI -> SAN и стрелка', () => {
  const fen = new Chess().fen();
  assert.equal(L.sanFromUci(fen, 'g1f3'), 'Nf3');
  assert.equal(L.sanFromUci(fen, 'e2e5'), null);
  assert.equal(L.sanFromUci(new Chess('8/P7/8/8/8/7k/8/4K3 w - - 0 1').fen(), 'a7a8q'), 'a8=Q');
  assert.deepEqual(L.arrowOf(['e4', 'e5'], 2, 'Nf3'), { orig: 'g1', dest: 'f3' });
  assert.equal(L.arrowOf(['e4'], 1, 'Nf3'), null);
});

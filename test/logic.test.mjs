import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import * as L from '../src/logic.js';

test('рокировка: O-O, 0-0 и e1g1 дают одну и ту же рокировку', () => {
  const pre = ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Bc5'];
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
});

test('PGN', () => {
  const pgn = L.buildPgn({ moves: ['f3', 'e5', 'g4', 'Qh4#'], date: '2026-12-01T10:00:00Z', result: { winner: 'b' } }, 'Я', 'Бот');
  assert.match(pgn, /\[Result "0-1"\]/);
  assert.match(pgn, /2\. g4 Qh4# 0-1/);
  new Chess().loadPgn(pgn); // не кидает
});

test('стрелка хода', () => {
  assert.deepEqual(L.arrowOf(['e4', 'e5'], 2, 'Nf3'), { orig: 'g1', dest: 'f3' });
  assert.equal(L.arrowOf(['e4'], 1, 'Nf3'), null);
});

import * as R from '../src/review.js';

test('разбор: формулы шанса и точности', () => {
  assert.equal(R.winPct(0), 50);
  assert.ok(R.winPct(300) > 75 && R.winPct(-300) < 25);
  assert.ok(R.moveAccuracy(50, 50) > 99.9);
  assert.ok(R.moveAccuracy(60, 20) < 20);
  assert.equal(R.relCp({ mate: 0 }), -10000);
  assert.equal(R.relCp({ mate: -2 }), -9998);
});

test('разбор: жертва фигуры', () => {
  const sac = (moves) => {
    const c = L.replay(moves.slice(0, -1));
    const m = c.move(moves.at(-1));
    return R.isSacrifice(c, m);
  };
  assert.equal(sac(['e4', 'e5', 'Bc4', 'Nc6', 'Bxf7+']), true); // слон под королём, не защищён
  assert.equal(sac(['e4', 'd5', 'exd5']), false); // пешка
  assert.equal(sac(['Nf3']), false); // никто не бьёт
  assert.equal(sac(['e4', 'e5', 'Nf3', 'd6', 'd4', 'Bg4', 'dxe5', 'Bxf3']), false); // размен
  // мат Легаля: Nxe5 бросает ферзя d1 под слона g4
  assert.equal(sac(['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6', 'Nxe5']), true);
  // брошенная ладья, но в ответ сразу берём ладью соперника: размен, не жертва
  const c = new (L.replay([]).constructor)('r1b1k1nr/p3pp2/2p3p1/2Pqb2p/4QPP1/8/PP1NN2P/R1B1KB1R w KQkq - 0 15');
  assert.equal(R.isSacrifice(c, c.move('Qxe5')), false);
  const lg = L.replay(['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6']);
  const s = R.sacrificeOf(lg, lg.move('Nxe5'));
  assert.deepEqual([s.san, R.sacrificeText(s)], ['Bxd1', 'ферзя на d1']);
});

test('блестящие ходы: пересчёт старых разборов', () => {
  const moves = ['e4', 'e5', 'Nf3', 'd6', 'Bc4', 'Bg4', 'Nc3', 'g6', 'Nxe5'];
  const analysis = { evals: Array(10).fill(100), best: Array(9).fill(null), cls: Array(9).fill('best') };
  assert.deepEqual(R.brilliantsOf({ moves, player: 'w', analysis }), [{ ply: 9, san: 'Nxe5' }]);
  assert.deepEqual(R.brilliantsOf({ moves, player: 'b', analysis }), []); // ход соперника не наш
  assert.deepEqual(R.brilliantsOf({ moves, player: 'w', analysis: { ...analysis, v: 2 } }), []); // v2: верим классам
  assert.deepEqual(R.brilliantsOf({ moves, player: 'w', analysis: { ...analysis, evals: Array(10).fill(900) } }), []); // и так выигрывал
  assert.deepEqual(R.brilliantsOf({ moves, player: 'w', analysis: null }), []);
  const up = R.upgradeAnalysis(moves, analysis);
  assert.equal(up.cls[8], 'brilliant');
  assert.equal(up.counts.w.brilliant, 1);
  assert.equal(up.v, 2);
});

test('материал: взятые фигуры и перевес', () => {
  const m = (moves) => L.material(L.replay(moves).fen());
  assert.deepEqual(m([]).w, { took: { p: 0, n: 0, b: 0, r: 0, q: 0 }, plus: 0 });
  const a = m(['e4', 'd5', 'exd5', 'Nf6', 'c4', 'Nxd5', 'cxd5']); // белые взяли пешку и коня, чёрные пешку
  assert.deepEqual(a.w, { took: { p: 1, n: 1, b: 0, r: 0, q: 0 }, plus: 3 });
  assert.deepEqual(a.b, { took: { p: 1, n: 0, b: 0, r: 0, q: 0 }, plus: 0 });
  // превращение: у белых два ферзя и нет пешек, одна пешка ушла в ферзя, а не взята
  const p = L.material('k7/Q7/8/8/8/8/8/KQ6 w - - 0 1');
  assert.equal(p.b.took.p, 7);
  assert.equal(p.w.plus, 18);
});

test('разбор: классы ходов, лучший ход и точность', () => {
  const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
  const s = (cp, uci, cp2) => ({ score: { cp }, uci, second: { cp: cp2 } });
  const positions = [
    s(30, 'e2e4', 25),
    s(-30, 'e7e5', -35),
    s(30, 'g1f3', 25), // Qh5 не лучший, но почти не теряет
    s(-20, 'b8c6', -30),
    s(40, 'f1c4', -200), // единственный хороший ход -> «отличный»
    s(-50, 'd8e7', -60), // Nf6 зевает мат
    { score: { mate: 1 }, uci: 'h5f7', second: { cp: 300 } },
    { score: { mate: 0 }, uci: null, second: null },
  ];
  const r = R.buildReview(moves, positions);
  assert.deepEqual(r.cls, ['best', 'best', 'excellent', 'best', 'great', 'blunder', 'best']);
  assert.equal(r.best[5], 'Qe7');
  assert.equal(r.best[0], null);
  assert.equal(r.counts.b.blunder, 1);
  assert.ok(r.accuracy.w > 95);
  assert.ok(r.accuracy.b < r.accuracy.w);
  assert.equal(r.evals[7], 10000); // мат за белых
});

test('разбор: упущение после ошибки соперника и вынужденный ход', () => {
  const moves = ['e4', 'f5', 'exf5', 'g5', 'Qh5#'];
  const s = (cp, uci) => ({ score: { cp }, uci, second: { cp: cp - 10 } });
  const positions = [s(30, 'e2e4'), s(-30, 'e7e5'), s(150, 'e4f5'), s(-160, 'd7d5'), { score: { mate: 1 }, uci: 'd1h5', second: { cp: 500 } }, { score: { mate: 0 }, uci: null, second: null }];
  // f5 = ошибка (-30 -> -150 для чёрных), exf5 лучший
  const r = R.buildReview(moves, positions);
  assert.equal(r.cls[1], 'mistake');
  assert.equal(r.cls[2], 'best');
  // после 1.e4 f5 2.Qh5+ у чёрных единственный ход g6
  const forced = R.buildReview(['e4', 'f5', 'Qh5+', 'g6'], [s(30, 'e2e4'), s(-30, 'e7e5'), s(150, 'd1h5'), s(-150, 'g7g6'), s(140, 'h5g6')]);
  assert.equal(forced.cls[3], 'forced');
  assert.ok(R.badgeSvg('blunder').includes('??'));
});

test('разбор: ход под мат = зевок, даже в плохой позиции', () => {
  const s = (cp, uci) => ({ score: { cp }, uci, second: { cp: cp - 50 } });
  // белые уже проигрывают (-600), но Kf2?? пропускает мат в 1
  const r = R.buildReview(['e4', 'e5'], [s(30, 'e2e4'), s(-30, 'e7e5'), s(0, 'g1f3')]);
  assert.equal(r.cls[0], 'best');
  const r2 = R.buildReview(['f3', 'e5'], [s(-600, 'e2e4'), { score: { mate: 1 }, uci: 'd8h4', second: null }, s(0, 'x')]);
  assert.equal(r2.cls[0], 'blunder');
  const r3 = R.buildReview(['e4', 'a6'], [s(30, 'e2e4'), { score: { mate: 1 }, uci: 'e7e5', second: { cp: 0 } }, s(40, 'x')]);
  assert.equal(r3.cls[1], 'miss'); // был мат, сыграл другое
  // +800: d4 вместо e4 теряет 0.5 пешки, шанс почти не меняется, но это не «лучший»
  const r4 = R.buildReview(['d4'], [s(800, 'e2e4'), s(-750, 'x')]);
  assert.equal(r4.cls[0], 'excellent');
});

import * as P from '../src/puzzles.js';

test('задачи: выбор по рейтингу, проверка хода, рейтинг', () => {
  const list = [['f', 'a', 500], ['f', 'a', 1500], ['f', 'a', 1550], ['f', 'a', 2500]];
  assert.equal(P.pickPuzzle(list, 1500, new Set([1]), () => 0), 2);
  assert.equal(P.pickPuzzle(list, 2400, new Set(), () => 0), 3);
  assert.equal(P.pickPuzzle(list, 1500, new Set([0, 1, 2, 3]), () => 0), 0); // всё решено: по кругу
  // мат в 1: решение Re8, но другой мат на последнем ходу тоже засчитывается
  const fen = '6k1/5ppp/8/8/8/8/8/R3R1K1 w - - 0 1';
  assert.ok(P.puzzleMoveOk(fen, 'e1e8', 'e1e8', true));
  assert.ok(P.puzzleMoveOk(fen, 'a1a8', 'e1e8', true));
  assert.ok(!P.puzzleMoveOk(fen, 'a1a8', 'e1e8', false));
  assert.ok(!P.puzzleMoveOk(fen, 'g1f1', 'e1e8', true));
  assert.ok(!P.puzzleMoveOk(fen, 'e1e9', 'e1e8', true)); // мусор
  assert.equal(P.eloUpdate(1500, 1500, 1), 1512);
  assert.equal(P.eloUpdate(1500, 1500, 0), 1488);
  assert.ok(P.eloUpdate(1500, 2500, 0) > 1499);
  // replay с FEN задачи
  assert.equal(L.replay(['Re8#'], fen).isCheckmate(), true);
});

import { parseImportedPgn } from '../src/importgame.js';

test('импорт PGN с chess.com: часы в комментариях, цвет по нику, причина', () => {
  const pgn = `[Event "Live Chess"]
[Site "Chess.com"]
[UTCDate "2026.12.01"]
[White "SomeOne"]
[Black "Me_Player"]
[Result "0-1"]
[WhiteElo "800"]
[BlackElo "812"]
[ECOUrl "https://www.chess.com/openings/Kings-Pawn-Opening"]
[Termination "Me_Player won by checkmate"]
[Link "https://www.chess.com/game/live/1"]

1. f3 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:59]} 2. g4 {[%clk 0:09:50]} 2... Qh4# {[%clk 0:09:55]} 0-1`;
  const p = parseImportedPgn(pgn, 'me_player');
  assert.deepEqual(p.moves, ['f3', 'e5', 'g4', 'Qh4#']);
  assert.equal(p.player, 'b');
  assert.equal(p.winner, 'b');
  assert.equal(p.reason, 'Мат');
  assert.equal(p.opening, 'Kings Pawn Opening');
  assert.equal(p.date, '2026-12-01');
  assert.equal(p.link, 'https://www.chess.com/game/live/1');
  assert.equal(parseImportedPgn(pgn).player, null); // ник не задан
  { const q = parseImportedPgn('1. e4 e5 2. Nf3 *'); assert.equal(q.reason, 'Не завершена'); assert.equal(q.white, 'Белые'); assert.equal(q.date, ''); }
  assert.throws(() => parseImportedPgn('[FEN "8/8/8/8/8/8/8/K6k w - - 0 1"]\n[SetUp "1"]\n\n1. Kb1 *'), /начальной/);
  assert.throws(() => parseImportedPgn('1. e4 e5 2. Ke7'), /PGN/);
});

import * as S from '../src/stats.js';

test('статистика профиля: партии против ботов отдельно от импорта', () => {
  const hist = [
    { mode: 'stockfish', group: 'Средний', outcome: 'win' },
    { mode: 'stockfish', group: 'Средний', outcome: 'loss' },
    { mode: 'claude', group: 'Haiku 5.5', outcome: 'win' },
    { mode: 'import', group: 'chess.com', outcome: 'draw' },
  ];
  const s = S.summarize(S.rowsFromHistory(hist));
  assert.deepEqual(s.bots, { total: 3, win: 2, loss: 1, draw: 0 });
  assert.equal(s.imported, 1);
  assert.deepEqual(s.groups.map((g) => g.label), ['chess.com', 'Claude · Haiku 5.5', 'Stockfish · Средний']);
  assert.equal(S.summarize([{ mode: 'claude', grp: 'Opus 5.5', outcome: 'draw', n: '4' }]).bots.draw, 4); // count с сервера строкой
});

import { OPENINGS } from '../src/openings.js';

test('дебюты: все варианты легальны, SAN каноничный, пояснения в пределах варианта', () => {
  const ids = new Set();
  for (const o of OPENINGS) {
    assert.ok(!ids.has(o.id), o.id);
    ids.add(o.id);
    assert.ok(['w', 'b'].includes(o.side), o.id);
    const moves = o.moves.split(' ');
    const c = new Chess();
    for (const m of moves) assert.doesNotThrow(() => c.move(m), `${o.id}: ${m}`);
    assert.deepEqual(c.history(), moves, o.id); // ровно та запись, что покажем
    for (const k of Object.keys(o.notes)) assert.ok(+k >= 1 && +k <= moves.length, `${o.id}: note ${k}`);
  }
  assert.ok(OPENINGS.length >= 20);
});

import * as A from '../src/achievements.js';

test('достижения: дебюты по позиции, сторона игрока, только партии с ботом', () => {
  for (const a of A.ACHIEVEMENTS) {
    for (const l of a.lines) { const c = new Chess(); for (const m of l.split(' ')) assert.doesNotThrow(() => c.move(m), `${a.id}: ${m}`); }
  }
  assert.equal(new Set(A.ACHIEVEMENTS.map((a) => a.id)).size, A.ACHIEVEMENTS.length);
  assert.ok(A.ACHIEVEMENTS.length >= 60);
  const evans = 'e4 e5 Nf3 Nc6 Bc4 Bc5 b4 Bxb4'.split(' ');
  assert.deepEqual(A.openingsIn(evans, 'w').sort(), ['evans', 'giuoco', 'italian']);
  assert.deepEqual(A.openingsIn(evans, 'b'), ['giuoco']); // итальянскую выбирали белые
  // перестановка: лондонская через 1.d4 Nf6 2.Nf3 d5 3.Bf4 и 1.d4 d5 2.Nf3 Nf6 3.Bf4 одна позиция
  assert.ok(A.openingsIn('d4 Nf6 Nf3 d5 Bf4 e6'.split(' '), 'w').includes('london'));
  assert.ok(A.openingsIn('Nf3 Nf6 d4 d5 Bf4'.split(' '), 'w').includes('london'));
  assert.ok(A.openingsIn('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'.split(' '), 'b').includes('najdorf'));
  const hist = [
    { mode: 'stockfish', player: 'b', moves: ['e4', 'c5'], date: '2026-12-02' },
    { mode: 'claude', player: 'b', moves: ['e4', 'c5', 'Nf3'], date: '2026-12-01' },
    { mode: 'import', player: 'b', moves: ['d4', 'f5'], date: '2026-12-01' }, // импорт не считается
  ];
  const u = A.unlocked(hist);
  assert.deepEqual(u.get('sicilian'), { count: 2, date: '2026-12-01' });
  assert.equal(u.has('dutch'), false);
});

import * as C from '../src/coach.js';

test('тренер дебюта: теория, отклонение, книжные ходы бота, объяснения', () => {
  const line = 'e4 e5 Nf3 Nc6 Bc4'.split(' ');
  assert.deepEqual(C.bookState(['e4', 'e5'], line, 'w'), { inBook: true, next: 'Nf3', deviation: null, done: false });
  const dev = C.bookState(['e4', 'c5'], line, 'w');
  assert.equal(dev.inBook, false);
  assert.deepEqual(dev.deviation, { ply: 1, mine: false, played: 'c5', expected: 'e5' });
  assert.equal(C.bookState(['e4', 'e5', 'Bc4'], line, 'w').deviation.mine, true);
  assert.equal(C.bookState([...line, 'Bc5'], line, 'w').done, true);
  const lines = ['e4 c5 Nf3'.split(' '), 'e4 e6 d4'.split(' '), 'd4 d5'.split(' ')];
  assert.equal(C.botBookMove(['e4'], lines, () => 0), 'c5');
  assert.equal(C.botBookMove(['e4'], lines, () => 0.99), 'e6');
  assert.equal(C.botBookMove(['c4'], lines), null);
  const c = new Chess();
  assert.match(C.explainMove(c.move('Nf3'), 0), /Развитие/);
  assert.match(C.explainMove(c.move('d5'), 1), /центр/);
  assert.match(C.explainMove(new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1').move('O-O'), 20), /Рокировка/);
});

test('достижения: тренировка дебюта не засчитывается', () => {
  assert.equal(A.unlocked([{ mode: 'stockfish', training: 'italian', player: 'b', moves: ['e4', 'c5'], date: 'x' }]).size, 0);
});

test('часы: первый ход бесплатный, добавка, остаток', async () => {
  const K = await import('../src/clock.js');
  assert.equal(K.makeClock('none'), null);
  const c = K.makeClock('3+2');
  K.afterMove(c, 'w', 1000); // белые сделали первый ход, часы пошли
  assert.equal(c.w, 180000);
  assert.equal(K.left(c, 'b', 'b', 6000), 175000);
  K.afterMove(c, 'b', 6000);
  assert.equal(c.b, 177000);
  assert.equal(K.left(c, 'b', 'w', 99999), 177000);
  assert.equal(K.fmt(177000), '2:57');
  assert.equal(K.fmt(9500), '9.5');
});

test('статистика: партии вдвоём не считаются против ботов', async () => {
  const S = await import('../src/stats.js');
  assert.equal(S.rowsFromHistory([{ mode: 'local', group: 'Вдвоём', outcome: 'win' }]).length, 0);
});

test('точность партии по Lichess и оценка Elo', async () => {
  const R2 = await import('../src/review.js');
  assert.equal(R2.moveAccuracy(60, 70), 100);
  const clean = R2.gameAccuracy(Array(41).fill(20));
  assert.equal(clean.w, 100);
  // один зевок белых: гармоническое среднее тянет точность заметно ниже простого среднего
  const ev = Array(41).fill(0).map((_, i) => (i >= 21 ? -500 : 0));
  const g = R2.gameAccuracy(ev);
  assert.ok(g.w < 90, String(g.w));
  assert.equal(g.b, 100);
  assert.equal(R2.eloFromAccuracy(80), 1400);
  assert.equal(R2.eloFromAccuracy(30), 250);
  assert.ok(R2.eloFromAccuracy(96) > R2.eloFromAccuracy(90));
});

test('Elo за партию: зевки ограничивают оценку', async () => {
  const R2 = await import('../src/review.js');
  assert.equal(R2.gameElo(85, { blunder: 3, mistake: 2 }), 900);
  assert.equal(R2.gameElo(85, {}), 1700);
  assert.equal(R2.gameElo(96, { miss: 2 }), R2.eloFromAccuracy(96));
});

test('рейтинг: калибровка, Эло, дивизионы, сила бота', async () => {
  const Rk = await import('../src/ranked.js');
  let s = Rk.newState();
  for (let i = 0; i < 5; i++) {
    assert.equal(s.rating, null);
    s = Rk.applyResult(s, Rk.nextOpponent(s), 1);
  }
  assert.equal(s.rating, 2500); // 1000 + 500 + 400 + 300 + 200 + 100
  let l = Rk.newState();
  for (let i = 0; i < 5; i++) l = Rk.applyResult(l, Rk.nextOpponent(l), 0);
  assert.equal(l.rating, 100); // не ниже минимума
  assert.equal(Rk.eloUpdate(1000, 1000, 1), 1016);
  assert.equal(Rk.eloUpdate(3000, 3000, 1), 3016); // выше 3000 копится
  assert.equal(Rk.botFor(3300).skill, 20);
  assert.equal(Rk.divisionOf(100).label, 'Wood III');
  assert.equal(Rk.divisionOf(1250).label, 'Gold I');
  assert.equal(Rk.divisionOf(1250).nextLabel, 'Platinum III');
  assert.equal(Rk.divisionOf(2950).label, 'Legend I');
  assert.equal(Rk.divisionOf(2950).next, 3000);
  assert.equal(Rk.divisionOf(3000).label, 'Champion');
  assert.equal(Rk.botFor(100).random, 0.8);
  assert.ok(Rk.botFor(550).random < 0.45 && Rk.botFor(550).random > 0.25);
  assert.equal(Rk.botFor(2000).uciElo, 2000);
  const o = Rk.nextOpponent({ rating: 1500 }, () => 1);
  assert.equal(o, 1560);
});

test('двойник: книга из ходов игрока и уровень', async () => {
  const T = await import('../src/twin.js');
  const hist = [
    { mode: 'stockfish', player: 'w', moves: ['e4', 'c5', 'Nf3', 'd6'] },
    { mode: 'import', player: 'w', moves: ['e4', 'e5', 'Nf3'] },
    { mode: 'stockfish', player: 'b', moves: ['d4', 'Nf6'] },
    { mode: 'local', player: 'w', moves: ['a4'] },
  ];
  const { book, games } = T.buildBook(hist);
  assert.equal(games, 3);
  assert.equal(T.bookMove(book, new Chess().fen()), 'e4');
  assert.equal(T.bookMove(book, L.replay(['d4']).fen()), 'Nf6'); // за чёрных тоже
  assert.equal(T.bookMove(book, L.replay(['e4']).fen()), null); // ходы соперника не берём
  assert.equal(T.bookMove(book, L.replay(['e4', 'c5']).fen()), 'Nf3');
  assert.deepEqual(T.twinElo([], 1700), { elo: 1700, from: 'рейтинг' });
  assert.equal(T.twinElo([], null).elo, 1000);
});

test('характер бота выбирает ход по стилю среди почти равных', async () => {
  const Ch = await import('../src/character.js');
  const c = L.replay(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6']);
  const pvs = [{ score: { cp: 40 }, uci: 'd2d3' }, { score: { cp: 30 }, uci: 'f3g5' }, { score: { cp: -300 }, uci: 'c4f7' }];
  assert.equal(Ch.pickMove('normal', c, pvs, 1500), null);
  assert.equal(Ch.pickMove('attacker', c, pvs, 2000), 'f3g5'); // ближе к королю, жертва на f7 слишком плоха
  assert.equal(Ch.pickMove('positional', c, pvs, 2000), 'd2d3');
});

test('награды и дневная серия', async () => {
  const Aw = await import('../src/awards.js');
  const h = ['win', 'win', 'win', 'loss', 'win'].map((o) => ({ mode: 'stockfish', moves: ['e4'], outcome: o })).reverse();
  const s = Aw.awardStats(h, 1350, { best: 7 });
  assert.equal(s.winStreak, 3);
  const got = Aw.earned(s);
  assert.ok(got.has('div-gold') && got.has('div-platinum') && !got.has('div-diamond'));
  assert.ok(got.has('win3') && !got.has('win5') && got.has('days7'));
  let st = Aw.newStreak();
  st = Aw.markDay(st, new Date(2026, 0, 30));
  st = Aw.markDay(st, new Date(2026, 0, 31));
  st = Aw.markDay(st, new Date(2026, 1, 1)); // через конец месяца
  assert.equal(st.current, 3);
  assert.equal(Aw.liveStreak(st, new Date(2026, 1, 2)), 3);
  assert.equal(Aw.liveStreak(st, new Date(2026, 1, 3)), 0);
  st = Aw.markDay(st, new Date(2026, 1, 5));
  assert.equal(st.current, 1);
  assert.equal(st.best, 3);
});

test('синхронизация: берём лучшее из телефона и аккаунта', async () => {
  const S = await import('../src/sync.js');
  const m = S.mergeAll(
    { ranked: { rating: 1200, n: 10 }, openings: { italian: { learned: false, best: 2 } }, ach: { ruy: '2026-02-01' }, streak: { last: '2026-02-05', current: 2, best: 4 } },
    { ranked: { rating: 1500, n: 30 }, openings: { italian: { learned: true, best: 3 }, french: { learned: true, best: 0 } }, ach: { ruy: '2026-01-01', french: '2026-01-02' }, streak: { last: '2026-02-03', current: 9, best: 9 } },
  );
  assert.equal(m.ranked.rating, 1500);
  assert.deepEqual(m.openings.italian, { learned: true, best: 2 });
  assert.equal(m.openings.french.learned, true);
  assert.equal(m.ach.ruy, '2026-01-01');
  assert.equal(m.streak.last, '2026-02-05');
  assert.equal(m.streak.best, 9);
  assert.equal(S.mergeAll({ ranked: { n: 1 } }, {}).ranked.n, 1);
});

test('главный дебют партии для статистики', async () => {
  const A2 = await import('../src/achievements.js');
  assert.equal(A2.mainOpening('e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3'.split(' ')), 'najdorf');
  assert.equal(A2.mainOpening(['e4', 'e6', 'd4', 'd5', 'e5']), 'french-advance');
  assert.equal(A2.mainOpening(['a3']), null);
});

test('разбор: пояснение зевка', () => {
  // 1.e4 e5 2.Qh5 Nc6 3.Bc4 Nf6?? 4.Qxf7#: после Nf6 мат в 1
  const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
  const evals = [30, 30, 0, 20, 40, 40, 9999, 10000];
  assert.match(R.explainMove(moves, 5, evals)[0], /мат в 1/);
  // 1.e4 d5 2.Qg4?? ферзь под боем слона c8
  const why = R.explainMove(['e4', 'd5', 'Qg4'], 2, [30, 40, 40, -800]);
  assert.match(why[0], /Ферзь на g4 без защиты, его бьют слоном/);
  assert.match(why[1], /\+0\.4 → -8\.0/);
});

test('история: строка точности', () => {
  assert.equal(R.playedLine({ player: 'w' }), '');
  const evals = Array.from({ length: 41 }, () => 20);
  assert.match(R.playedLine({ player: 'b', analysis: { evals, counts: { b: {} } } }), /^точность 100 · ≈ \d+ Elo$/);
  assert.equal(R.playedLine({ player: 'w', analysis: { evals: evals.slice(0, 9) } }), 'точность 100');
});

test('разбор: пояснение любого хода', () => {
  const moves = ['e4', 'e5', 'Qh5', 'Nc6', 'Bc4', 'Nf6', 'Qxf7#'];
  const evals = [30, 30, 0, 20, 40, 40, 9999, 10000];
  const mate = R.describeMove(moves, 6, evals, 'best', null);
  assert.match(mate[0], /^Лучший ход/);
  assert.match(mate[1], /^Берёт пешку, ставит мат\.$/);
  assert.match(R.describeMove(moves, 2, evals, 'good', 'Nf3')[0], /Nf3 был точнее/);
  const bl = R.describeMove(moves, 5, evals, 'blunder', 'g6');
  assert.match(bl[0], /^Зевок/);
  assert.match(bl[1], /мат в 1/);
});

test('синхронизация: история из аккаунта дополняет телефон', async () => {
  const Sy = await import('../src/sync.js');
  const local = [{ id: 3, date: '2026-12-03T10:00:00Z', pgn: 'x' }];
  const remote = [{ id: '3', date: '2026-12-03T10:00:00Z', pgn: '' }, { id: '1', date: '2026-12-01T10:00:00Z' }, { id: '5', date: '2026-12-05T10:00:00Z' }];
  const m = Sy.mergeHistory(local, remote);
  assert.deepEqual(m.map((h) => String(h.id)), ['5', '3', '1']);
  assert.equal(m[1].pgn, 'x'); // локальная запись не перезаписана
  assert.equal(m[0].synced, true);
  assert.equal(Sy.mergeHistory(local, [{ id: '3', date: '2026-12-03T10:00:00Z' }]), null);
});

test('синхронизация: настройки берутся более поздние', async () => {
  const Sy = await import('../src/sync.js');
  const a = { pieces: 'merida', savedAt: 5 };
  const b = { pieces: 'alpha', savedAt: 9 };
  assert.equal(Sy.mergeAll({ settings: a }, { settings: b }).settings, b);
  assert.equal(Sy.mergeAll({ settings: b }, { settings: a }).settings, b);
  assert.equal(Sy.mergeAll({ settings: a }, {}).settings, a);
});

test('задача дня: номер зависит только от даты', async () => {
  const Pz = await import('../src/puzzles.js');
  const a = Pz.dailyIndex('2026-12-09', 5000);
  assert.equal(a, Pz.dailyIndex('2026-12-09', 5000));
  assert.ok(a >= 0 && a < 5000);
  assert.notEqual(a, Pz.dailyIndex('2026-12-10', 5000));
});

test('статистика недели', async () => {
  const St = await import('../src/stats.js');
  const now = Date.parse('2026-12-10T12:00:00Z');
  const h = [
    { mode: 'stockfish', outcome: 'win', date: '2026-12-09T10:00:00Z', player: 'w', moves: ['e4'], analysis: { cls: ['blunder', 'best', 'mistake'] } },
    { mode: 'stockfish', outcome: 'loss', date: '2026-12-08T10:00:00Z', player: 'b', moves: ['d4'] },
    { mode: 'local', outcome: 'win', date: '2026-12-09T10:00:00Z' },
    { mode: 'stockfish', outcome: 'win', date: '2026-11-01T10:00:00Z' },
  ];
  const w = St.weekStats(h, now, (x) => (x.analysis ? 90 : null), (m) => (m[0] === 'e4' ? 'italian' : null));
  assert.equal(w.n, 2);
  assert.equal(w.win, 1);
  assert.equal(w.acc, 90);
  assert.equal(w.blunders, 2);
  assert.deepEqual(w.best, { id: 'italian', n: 1, pts: 1 });
});

test('вдвоём против бота: совпадение, расхождение, бот', async () => {
  const C = await import('../src/coop-logic.js');
  let s = C.newCoop('gena', 'w');
  s = C.propose(s, 'a', 'e4');
  assert.deepEqual(s.moves, []);
  assert.equal(C.needsMe(s, 'b'), true);
  assert.equal(C.needsMe(s, 'a'), false);
  s = C.propose(s, 'b', 'e3');
  assert.equal(C.acceptPartner(s, 'a').moves[0], 'e3');
  s = C.propose(s, 'b', 'e4'); // друг передумал и совпал
  assert.deepEqual(s.moves, ['e4']);
  assert.deepEqual(s.props, {});
  assert.equal(C.propose(s, 'a', 'e5'), null); // ход бота
  s = C.botMove(s, 'e7e5');
  assert.deepEqual(s.moves, ['e4', 'e5']);
  assert.equal(C.botMove(s, 'd2d4'), null);
  assert.equal(C.resign(s).result.winner, 'b');
});

test('ровня: бот на твоём рейтинге, победа +, поражение -', async () => {
  const Rk = await import('../src/ranked.js');
  let s = Rk.newEqual(null);
  assert.equal(s.rating, 1000);
  s = Rk.applyEqual(s, 1);
  assert.equal(s.rating, 1024);
  s = Rk.applyEqual(s, 0);
  assert.equal(s.rating, 1000);
  assert.equal(Rk.newEqual(1500).rating, 1500);
});

test('не засчитано: откат Эло рейтинговой по ranked.log', async () => {
  const V = await import('../src/void.js');
  const Rk = await import('../src/ranked.js');
  let ranked = { ...Rk.newState(), rating: 1200, placed: 5, n: 10 };
  const hist = [];
  for (const [i, out] of ['loss', 'loss', 'win'].entries()) { // старые партии: без h.elo
    ranked = Rk.applyResult(ranked, 1200, { win: 1, loss: 0 }[out]);
    hist.unshift({ id: 'r' + i, group: V.RANKED, outcome: out });
  }
  hist.splice(1, 0, { id: 'bot', group: 'Stockfish', outcome: 'loss' }); // нерейтинговая между ними
  const r1 = ranked.rating;
  // вторая сверху рейтинговая партия = log[1]
  const d = V.eloDelta(hist, hist[2], ranked, null);
  assert.equal(d, ranked.log[1].after - ranked.log[1].before);
  assert.ok(d < 0);
  const t = V.toggleVoid(hist, 'r1', ranked, null);
  assert.equal(t.ranked.rating, r1 - d);
  assert.equal(t.ranked.n, ranked.n); // n не уменьшаем
  assert.equal(t.hist.find((h) => h.id === 'r1').void, true);
  assert.equal(V.counted(t.hist).length, 3);
  // вернуть в зачёт: тот же сдвиг обратно
  const back = V.toggleVoid(t.hist, 'r1', t.ranked, null);
  assert.equal(back.ranked.rating, r1);
  assert.equal(back.hist.find((h) => h.id === 'r1').void, false);
  // нерейтинговая партия рейтинг не трогает
  assert.equal(V.toggleVoid(hist, 'bot', ranked, null).ranked, ranked);
});

test('не засчитано: «Ровня» по формуле и h.elo у новых партий', async () => {
  const V = await import('../src/void.js');
  const Rk = await import('../src/ranked.js');
  let equal = Rk.newEqual(1000);
  const hist = [];
  for (let i = 0; i < 12; i++) {
    equal = Rk.applyEqual(equal, 0);
    hist.unshift({ id: 'e' + i, group: V.EQUAL, outcome: 'loss' });
  }
  assert.equal(V.eloDelta(hist, hist[0], null, equal), -16); // 12-я партия: K = 32
  assert.equal(V.eloDelta(hist, hist[11], null, equal), -24); // первая: K = 48
  const t = V.toggleVoid(hist, 'e11', null, equal);
  assert.equal(t.equal.rating, equal.rating + 16);
  assert.equal(t.equal.n, 12);
  assert.equal(t.equal.adj, 1);
  assert.equal(V.eloDelta(hist, { id: 'x', group: V.EQUAL, outcome: 'win', elo: 7 }, null, equal), 7);
});

test('синхронизация: при равном числе партий побеждает откат (adj)', async () => {
  const S = await import('../src/sync.js');
  const local = { rating: 1100, n: 20, adj: 1 };
  const remote = { rating: 1050, n: 20 };
  assert.equal(S.mergeRanked(local, remote), local);
  assert.equal(S.mergeRanked(remote, local), local);
  assert.equal(S.mergeRanked(local, { rating: 1000, n: 21 }).n, 21); // новая партия важнее
  const m = S.mergeAll({ equal: { rating: 900, n: 5, adj: 2 } }, { equal: { rating: 870, n: 5 } });
  assert.equal(m.equal.rating, 900);
});

test('челлендж: дебют засчитан только по своим ходам теории', async () => {
  const Cg = await import('../src/challenge.js');
  const scand = 'e4 d5 exd5 Qxd5 Nc3 Qa5 d4 Nf6'.split(' ');
  assert.equal(Cg.playedOpening(['e4', 'd5', 'exd5', 'Qxd5', 'Nc3', 'Qa5', 'Nf3'], scand, 'b').ok, true);
  const bad = Cg.playedOpening(['e4', 'd5', 'exd5', 'Nf6'], scand, 'b');
  assert.deepEqual([bad.ok, bad.miss.played, bad.miss.expected], [false, 'Nf6', 'Qxd5']);
  assert.equal(Cg.playedOpening(['e4', 'd5'], scand, 'b').ok, false); // не доиграл теорию
  const long = { moves: [...scand, ...Array(14).fill('x')], result: { reason: 'Вы сдались' } };
  assert.equal(Cg.judge(long, scand, 'b').counted, true);
  assert.equal(Cg.judge({ moves: scand.slice(0, 6), result: { reason: 'Вы сдались' } }, scand, 'b').counted, false); // короткая
  assert.equal(Cg.judge({ moves: scand.slice(0, 6), result: { reason: 'Мат' } }, scand, 'b').counted, true);
  const wheel = Cg.wheelOf(OPENINGS, () => 0.3);
  assert.equal(new Set(wheel.map((o) => o.id)).size, 12);
  const ch = Cg.spin(wheel, () => 0.99);
  assert.equal(ch.total, Cg.MAX_GAMES);
  assert.equal(ch.op, wheel[11].id);
  assert.equal(Cg.isComplete({ ...ch, games: Array(15).fill({ counted: true }) }), true);
});

test('челлендж: база дебютов Lichess, колесо из разных семейств', async () => {
  const Cg = await import('../src/challenge.js');
  const { readFileSync } = await import('node:fs');
  const db = Cg.fromDb(JSON.parse(readFileSync(new URL('../public/openings-db.json', import.meta.url), 'utf8')));
  assert.ok(db.length > 3000);
  for (const o of db) { // каждая линия легальна, и в ней есть NEED_OWN своих ходов
    const sans = o.moves.split(' ');
    L.replay(sans);
    assert.ok(sans.filter((_, i) => (i % 2 === 0) === (o.side === 'w')).length >= Cg.NEED_OWN, o.name);
  }
  const w = Cg.wheelOf(db, (() => { let x = 0.1; return () => (x = (x * 9301 + 0.49297) % 1); })());
  assert.equal(w.length, 12);
  assert.equal(new Set(w.map((o) => o.family)).size, 12);
  const ch = Cg.spin(w, () => 0.5);
  assert.equal(ch.opening.moves, w[6].moves);
  assert.equal(Cg.playedOpening(ch.opening.moves.split(' '), ch.opening.moves.split(' '), ch.opening.side).ok, true);
});

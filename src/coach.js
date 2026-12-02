// Тренер дебюта и книжные ходы бота. Чистые функции: тесты в test/logic.test.mjs

// Где партия относительно варианта line (SAN). -> {inBook, next, deviation: {ply, mine, played, expected} | null, done}
export function bookState(moves, line, player) {
  const n = Math.min(moves.length, line.length);
  for (let i = 0; i < n; i++) {
    if (moves[i] !== line[i]) {
      const mine = (i % 2 === 0 ? 'w' : 'b') === player;
      return { inBook: false, next: null, deviation: { ply: i, mine, played: moves[i], expected: line[i] }, done: false };
    }
  }
  if (moves.length >= line.length) return { inBook: false, next: null, deviation: null, done: true };
  return { inBook: true, next: line[moves.length], deviation: null, done: false };
}

// Ход бота из выбранных вариантов: любой вариант, продолжающий партию; случайный среди подходящих
export function botBookMove(moves, lines, rnd = Math.random) {
  const cands = lines
    .filter((l) => l.length > moves.length && moves.every((m, i) => m === l[i]))
    .map((l) => l[moves.length]);
  return cands.length ? cands[Math.floor(rnd() * cands.length)] : null;
}

const RU = { p: 'пешку', n: 'коня', b: 'слона', r: 'ладью', q: 'ферзя', k: 'короля' };
const CENTER = ['d4', 'e4', 'd5', 'e5', 'c4', 'c5', 'f4', 'f5'];

// Короткое объяснение хода (verbose-ход chess.js). ply: номер полухода в партии.
export function explainMove(m, ply) {
  if (m.san.includes('#')) return 'Мат!';
  if (m.san.startsWith('O-O')) return 'Рокировка: король в безопасности, ладья включается в игру.';
  if (m.captured) return `Взятие: забираем ${RU[m.captured]}.`;
  if (m.san.includes('+')) return 'Шах: выигрываем темп или тянем короля под атаку.';
  const home = m.color === 'w' ? '1' : '8';
  if ((m.piece === 'n' || m.piece === 'b') && m.from[1] === home) return 'Развитие: выводи коней и слонов раньше ферзя и ладей.';
  if (m.piece === 'p' && CENTER.includes(m.to) && ply < 20) return 'Борьба за центр: пешки в центре дают фигурам простор.';
  if (m.piece === 'r') return 'Ладья включается в игру, лучше на открытую линию.';
  if (m.piece === 'q' && ply < 14) return 'Ферзь выходит, но следи, чтобы его не гоняли с темпом.';
  if (m.piece === 'k') return 'Король уходит в безопасное место.';
  return 'Лучший ход по оценке движка.';
}

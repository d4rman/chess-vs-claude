// Сборка public/openings-db.json из базы дебютов Lichess (github.com/lichess-org/chess-openings, CC0-1.0).
// Запуск: node scripts/build-openings-db.mjs <папка с a.tsv..e.tsv>
// Каждая строка: [eco, name, side, moves]. side: за кого играть, это сторона последнего хода линии
// (линия заканчивается ходом, который и даёт варианту имя: ...a6 в Найдорфе, Bb5 в испанской).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Chess } from 'chess.js';
import { NEED_OWN } from '../src/challenge.js';

const dir = process.argv[2];
if (!dir) { console.error('укажи папку с tsv'); process.exit(1); }
const out = [];
let bad = 0;
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  for (const line of readFileSync(join(dir, f + '.tsv'), 'utf8').split('\n').slice(1)) {
    const [eco, name, pgn] = line.trim().split('\t');
    if (!pgn) continue;
    const c = new Chess();
    const sans = [];
    try {
      for (const t of pgn.split(/\s+/)) if (!/^\d+\.+$/.test(t)) sans.push(c.move(t).san);
    } catch { bad++; continue; }
    const side = sans.length % 2 ? 'w' : 'b';
    const own = sans.filter((_, i) => (i % 2 === 0) === (side === 'w')).length;
    if (own < NEED_OWN) continue; // слишком короткая линия: челлендж засчитывает первые NEED_OWN своих ходов
    out.push([eco, name, side, sans.join(' ')]);
  }
}
writeFileSync(new URL('../public/openings-db.json', import.meta.url), JSON.stringify(out));
const fam = new Set(out.map((o) => o[1].split(':')[0]));
console.log(`дебютов ${out.length}, семейств ${fam.size}, белыми ${out.filter((o) => o[2] === 'w').length}, ошибок разбора ${bad}`);

// Выгрузка набора задач из базы Lichess (CC0) в public/puzzles.json.
// База: файл .duckdb от En Croissant (или своя из https://database.lichess.org/#puzzles).
// Запуск: npm i --no-save @duckdb/node-api && node scripts/export-puzzles.mjs "<путь к .duckdb>"
import { DuckDBInstance } from '@duckdb/node-api';
import { writeFileSync } from 'node:fs';

const PER_BUCKET = 230; // на каждые 100 пунктов рейтинга 400..2999
const db = await DuckDBInstance.create(process.argv[2], { access_mode: 'READ_ONLY' });
const c = await db.connect();
const rows = (await c.runAndReadAll(`
  with q as (
    select fen, moves, rating,
      row_number() over (partition by rating // 100 order by hash(id)) rn
    from puzzles
    where popularity >= 85 and nb_plays >= 300 and rating_deviation <= 90 and rating between 400 and 2999
  )
  select fen, moves, rating from q where rn <= ${PER_BUCKET} order by rating`)).getRows();
// [fen, ходы UCI через пробел, рейтинг]; первый ход делает соперник
writeFileSync('public/puzzles.json', JSON.stringify(rows.map(([f, m, r]) => [f, m, Number(r)])));
console.log('задач:', rows.length);

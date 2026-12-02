// Импорт партий с chess.com: вставленный PGN или публичный API по нику (CORS открыт, ключ не нужен)
import { Chess } from 'chess.js';

const START = new Chess().fen();

const TERM = [
  [/checkmate/i, 'Мат'],
  [/resignation/i, 'Сдача'],
  [/insufficient material/i, 'Недостаточно материала'],
  [/on time|timeout/i, 'Время'],
  [/abandon/i, 'Покинул партию'],
  [/stalemate/i, 'Пат'],
  [/repetition/i, 'Повторение'],
  [/agreement/i, 'Ничья по соглашению'],
  [/50[- ]move/i, 'Правило 50 ходов'],
];

// pgn -> {moves, player, white, black, whiteElo, blackElo, result:{winner, reason}, opening, link, date}
// me: ник на chess.com (необязательно), по нему определяется мой цвет; иначе player = null
export function parseImportedPgn(pgn, me = '') {
  const c = new Chess();
  try {
    c.loadPgn(pgn.trim());
  } catch (e) {
    throw new Error('Не получилось прочитать PGN: ' + e.message);
  }
  const h = Object.fromEntries(Object.entries(c.getHeaders()).filter(([, v]) => v && !/^\?/.test(v))); // chess.js ставит '?' вместо пустых
  if (h.FEN && h.FEN !== START) throw new Error('Партии не с начальной позиции (шахматы 960, задачи) не поддерживаются.');
  const moves = c.history();
  if (!moves.length) throw new Error('В PGN нет ходов.');
  const res = h.Result;
  const winner = res === '1-0' ? 'w' : res === '0-1' ? 'b' : null;
  const term = h.Termination || '';
  const reason = (TERM.find(([re]) => re.test(term)) || [null, winner ? 'Сдача' : res === '1/2-1/2' ? 'Ничья' : 'Не завершена'])[1];
  const lower = me.trim().toLowerCase();
  const player = !lower ? null : (h.White || '').toLowerCase() === lower ? 'w' : (h.Black || '').toLowerCase() === lower ? 'b' : null;
  const opening = h.ECOUrl ? decodeURIComponent(h.ECOUrl.split('/openings/')[1] || '').replace(/-/g, ' ') : h.Opening || '';
  return {
    moves, player, winner,
    white: h.White || 'Белые', black: h.Black || 'Чёрные',
    whiteElo: h.WhiteElo || '', blackElo: h.BlackElo || '',
    reason, opening, link: h.Link || '', date: (h.UTCDate || h.Date || '').replace(/\./g, '-'),
  };
}

// Последние партии игрока: текущий месяц, при нехватке ещё и прошлый. Новые сверху.
export async function fetchChesscomGames(user, want = 30) {
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(user.trim().toLowerCase())}`;
  const get = async (url) => {
    let r;
    try { r = await fetch(url); } catch { throw new Error('Нет связи с chess.com.'); }
    if (r.status === 404) throw new Error('Игрок не найден на chess.com.');
    if (!r.ok) throw new Error(`chess.com ответил ошибкой ${r.status}. Попробуй позже.`);
    return r.json();
  };
  const { archives } = await get(base + '/games/archives');
  const games = [];
  for (const url of archives.slice(-3).reverse()) {
    const { games: g } = await get(url);
    games.push(...g.filter((x) => x.rules === 'chess' && x.pgn).reverse());
    if (games.length >= want) break;
  }
  return games.slice(0, want);
}

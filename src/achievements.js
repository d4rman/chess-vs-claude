// Достижения за дебюты: дебют засчитан, если в партии против бота (Claude/Stockfish) возникла его позиция
// (с любым порядком ходов) и выбирала его сторона игрока. Тренировки, задачи и импорт не считаются.
import { Chess } from 'chess.js';

// side: чей выбор дебют ('any' = засчитывается любой стороне). lines: варианты ходов, ведущие к позиции дебюта.
export const ACHIEVEMENTS = [
  // ---------- белые: 1.e4 e5 ----------
  { id: 'italian', side: 'w', name: 'Итальянская партия', lines: ['e4 e5 Nf3 Nc6 Bc4'] },
  { id: 'ruy', side: 'w', name: 'Испанская партия', lines: ['e4 e5 Nf3 Nc6 Bb5'] },
  { id: 'scotch', side: 'w', name: 'Шотландская партия', lines: ['e4 e5 Nf3 Nc6 d4'] },
  { id: 'scotch-gambit', side: 'w', name: 'Шотландский гамбит', lines: ['e4 e5 Nf3 Nc6 d4 exd4 Bc4'] },
  { id: 'evans', side: 'w', name: 'Гамбит Эванса', lines: ['e4 e5 Nf3 Nc6 Bc4 Bc5 b4'] },
  { id: 'kings-gambit', side: 'w', name: 'Королевский гамбит', lines: ['e4 e5 f4'] },
  { id: 'vienna', side: 'w', name: 'Венская партия', lines: ['e4 e5 Nc3'] },
  { id: 'bishops', side: 'w', name: 'Дебют слона', lines: ['e4 e5 Bc4'] },
  { id: 'center-game', side: 'w', name: 'Центральный дебют', lines: ['e4 e5 d4 exd4 Qxd4'] },
  { id: 'danish', side: 'w', name: 'Датский гамбит', lines: ['e4 e5 d4 exd4 c3'] },
  { id: 'ponziani', side: 'w', name: 'Дебют Понциани', lines: ['e4 e5 Nf3 Nc6 c3'] },
  { id: 'fegatello', side: 'w', name: 'Атака Фегателло', lines: ['e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 d5 exd5 Nxd5 Nxf7'] },
  { id: 'four-knights', side: 'any', name: 'Партия четырёх коней', lines: ['e4 e5 Nf3 Nc6 Nc3 Nf6'] },
  { id: 'giuoco', side: 'any', name: 'Джуоко пиано', lines: ['e4 e5 Nf3 Nc6 Bc4 Bc5'] },
  // ---------- белые против других защит ----------
  { id: 'smith-morra', side: 'w', name: 'Гамбит Смит-Морра', lines: ['e4 c5 d4 cxd4 c3'] },
  { id: 'alapin', side: 'w', name: 'Сицилианская, вариант Алапина', lines: ['e4 c5 c3'] },
  { id: 'grand-prix', side: 'w', name: 'Атака Гран-при', lines: ['e4 c5 Nc3 Nc6 f4', 'e4 c5 f4'] },
  { id: 'french-advance', side: 'w', name: 'Французская, вариант наступления', lines: ['e4 e6 d4 d5 e5'] },
  { id: 'caro-advance', side: 'w', name: 'Каро-Канн, вариант наступления', lines: ['e4 c6 d4 d5 e5'] },
  // ---------- белые: 1.d4 и фланговые ----------
  { id: 'queens-gambit', side: 'w', name: 'Ферзевый гамбит', lines: ['d4 d5 c4'] },
  { id: 'london', side: 'w', name: 'Лондонская система', lines: ['d4 d5 Bf4', 'd4 Nf6 Bf4', 'd4 d5 Nf3 Nf6 Bf4', 'd4 Nf6 Nf3 d5 Bf4'] },
  { id: 'colle', side: 'w', name: 'Система Колле', lines: ['d4 d5 Nf3 Nf6 e3 e6 Bd3'] },
  { id: 'trompowsky', side: 'w', name: 'Атака Тромповского', lines: ['d4 Nf6 Bg5'] },
  { id: 'blackmar', side: 'w', name: 'Гамбит Блэкмара-Димера', lines: ['d4 d5 e4'] },
  { id: 'catalan', side: 'w', name: 'Каталонское начало', lines: ['d4 Nf6 c4 e6 g3'] },
  { id: 'english', side: 'w', name: 'Английское начало', lines: ['c4'] },
  { id: 'reti', side: 'w', name: 'Дебют Рети', lines: ['Nf3 d5 c4'] },
  { id: 'bird', side: 'w', name: 'Дебют Берда', lines: ['f4'] },
  { id: 'larsen', side: 'w', name: 'Дебют Ларсена', lines: ['b3'] },
  { id: 'sokolsky', side: 'w', name: 'Дебют Сокольского', lines: ['b4'] },

  // ---------- чёрные против 1.e4 ----------
  { id: 'sicilian', side: 'b', name: 'Сицилианская защита', lines: ['e4 c5'] },
  { id: 'najdorf', side: 'b', name: 'Сицилианская, Найдорф', lines: ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6'] },
  { id: 'dragon', side: 'b', name: 'Сицилианская, дракон', lines: ['e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 g6'] },
  { id: 'sveshnikov', side: 'b', name: 'Сицилианская, Свешников', lines: ['e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 Nf6 Nc3 e5'] },
  { id: 'french', side: 'b', name: 'Французская защита', lines: ['e4 e6'] },
  { id: 'caro', side: 'b', name: 'Защита Каро-Канн', lines: ['e4 c6'] },
  { id: 'scandi', side: 'b', name: 'Скандинавская защита', lines: ['e4 d5'] },
  { id: 'pirc', side: 'b', name: 'Защита Пирца', lines: ['e4 d6 d4 Nf6 Nc3 g6'] },
  { id: 'modern', side: 'b', name: 'Современная защита', lines: ['e4 g6'] },
  { id: 'alekhine', side: 'b', name: 'Защита Алехина', lines: ['e4 Nf6'] },
  { id: 'nimzo-e4', side: 'b', name: 'Защита Нимцовича 1...Кc6', lines: ['e4 Nc6'] },
  { id: 'petrov', side: 'b', name: 'Русская партия', lines: ['e4 e5 Nf3 Nf6'] },
  { id: 'philidor', side: 'b', name: 'Защита Филидора', lines: ['e4 e5 Nf3 d6'] },
  { id: 'two-knights', side: 'b', name: 'Защита двух коней', lines: ['e4 e5 Nf3 Nc6 Bc4 Nf6'] },
  { id: 'berlin', side: 'b', name: 'Берлинская защита', lines: ['e4 e5 Nf3 Nc6 Bb5 Nf6'] },
  { id: 'marshall', side: 'b', name: 'Атака Маршалла', lines: ['e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 O-O c3 d5'] },
  { id: 'latvian', side: 'b', name: 'Латышский гамбит', lines: ['e4 e5 Nf3 f5'] },
  // ---------- чёрные против 1.d4 ----------
  { id: 'kid', side: 'b', name: 'Староиндийская защита', lines: ['d4 Nf6 c4 g6 Nc3 Bg7 e4 d6'] },
  { id: 'grunfeld', side: 'b', name: 'Защита Грюнфельда', lines: ['d4 Nf6 c4 g6 Nc3 d5'] },
  { id: 'nimzo', side: 'b', name: 'Защита Нимцовича', lines: ['d4 Nf6 c4 e6 Nc3 Bb4'] },
  { id: 'qid', side: 'b', name: 'Новоиндийская защита', lines: ['d4 Nf6 c4 e6 Nf3 b6'] },
  { id: 'bogo', side: 'b', name: 'Защита Боголюбова', lines: ['d4 Nf6 c4 e6 Nf3 Bb4+'] },
  { id: 'qgd', side: 'b', name: 'Отказанный ферзевый гамбит', lines: ['d4 d5 c4 e6'] },
  { id: 'qga', side: 'b', name: 'Принятый ферзевый гамбит', lines: ['d4 d5 c4 dxc4'] },
  { id: 'slav', side: 'b', name: 'Славянская защита', lines: ['d4 d5 c4 c6'] },
  { id: 'semi-slav', side: 'b', name: 'Полуславянская защита', lines: ['d4 d5 c4 c6 Nf3 Nf6 Nc3 e6'] },
  { id: 'chigorin', side: 'b', name: 'Защита Чигорина', lines: ['d4 d5 c4 Nc6'] },
  { id: 'albin', side: 'b', name: 'Контргамбит Альбина', lines: ['d4 d5 c4 e5'] },
  { id: 'dutch', side: 'b', name: 'Голландская защита', lines: ['d4 f5'] },
  { id: 'benoni', side: 'b', name: 'Защита Бенони', lines: ['d4 Nf6 c4 c5 d5 e6'] },
  { id: 'benko', side: 'b', name: 'Гамбит Бенко', lines: ['d4 Nf6 c4 c5 d5 b5'] },
  { id: 'budapest', side: 'b', name: 'Будапештский гамбит', lines: ['d4 Nf6 c4 e5'] },
];

const SCAN_PLIES = 30; // дебют ищем в первых 15 ходах
const key = (fen) => fen.split(' ').slice(0, 3).join(' '); // расстановка, очередь, рокировки (без взятия на проходе)

// id -> Set ключей позиций; считается один раз
let targets = null;
function getTargets() {
  if (targets) return targets;
  targets = new Map();
  for (const a of ACHIEVEMENTS) {
    targets.set(a.id, new Set(a.lines.map((l) => {
      const c = new Chess();
      for (const m of l.split(' ')) c.move(m);
      return key(c.fen());
    })));
  }
  return targets;
}

// Партия (SAN) и цвет игрока -> id засчитанных дебютов
export function openingsIn(moves, player) {
  const seen = new Set();
  const c = new Chess();
  for (const m of moves.slice(0, SCAN_PLIES)) {
    try { c.move(m); } catch { break; }
    seen.add(key(c.fen()));
  }
  const t = getTargets();
  return ACHIEVEMENTS
    .filter((a) => (a.side === 'any' || a.side === player) && [...t.get(a.id)].some((k) => seen.has(k)))
    .map((a) => a.id);
}

// Самый конкретный дебют партии, чей бы ни был выбор (для статистики): id самого длинного совпавшего варианта
let depths = null;
export function mainOpening(moves) {
  if (!depths) {
    depths = ACHIEVEMENTS.flatMap((a) => a.lines.map((l) => {
      const c = new Chess();
      for (const m of l.split(' ')) c.move(m);
      return { id: a.id, key: key(c.fen()), plies: l.split(' ').length };
    }));
  }
  const seen = new Set();
  const c = new Chess();
  for (const m of moves.slice(0, SCAN_PLIES)) {
    try { c.move(m); } catch { break; }
    seen.add(key(c.fen()));
  }
  let best = null;
  for (const d of depths) if (seen.has(d.key) && (!best || d.plies > best.plies)) best = d;
  return best?.id || null;
}

// тренировка дебюта с подсказками не засчитывается
export const countsForAchievements = (h) => (h.mode === 'claude' || h.mode === 'stockfish') && !h.training && h.moves?.length && h.player;

// История -> Map id -> {count, date} (date = первая партия с этим дебютом)
export function unlocked(history) {
  const out = new Map();
  for (const h of history) {
    if (!countsForAchievements(h)) continue;
    for (const id of openingsIn(h.moves, h.player)) {
      const u = out.get(id) || { count: 0, date: h.date };
      u.count++;
      if (h.date < u.date) u.date = h.date;
      out.set(id, u);
    }
  }
  return out;
}

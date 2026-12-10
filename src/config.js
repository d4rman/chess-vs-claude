export const SF_LEVELS = {
  easy: { label: 'Лёгкий', skill: 2, movetime: 300 },
  medium: { label: 'Средний', skill: 8, movetime: 500 },
  strong: { label: 'Сильный', skill: 15, movetime: 1000 },
  max: { label: 'Максимум', skill: 20, movetime: 2000 },
  elo: { label: 'По Elo', skill: 20, movetime: 1000 },
};

export const ENGINE_URL = './engine/stockfish-19-lite-single.js';
export const EVAL_MOVETIME = 250;
export const ANALYSIS_MOVETIME = 400;

// Supabase (профили и друзья). Ключ publishable: он публичный по замыслу, данные защищают правила RLS.
// Пусто = приложение работает без аккаунтов.
export const SUPABASE_URL = 'https://esmglhgzixfndzhhsmnv.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_nAcfqET2mSPFYB4ZoDwAeg_Kq5C47pp';

// Боты против Stockfish. elo: примерный уровень для игрока (наш ориентир, не рейтинг FIDE).
// random: доля случайных ходов, чтобы слабые боты ошибались по-человечески и каждая партия шла по-своему.
// uciElo: сила через UCI_LimitStrength (Stockfish принимает от 1320), иначе Skill Level.
export const BOTS = {
  sema: { name: 'Leo Novak', elo: 400, about: 'Только научился ходить', skill: 0, movetime: 100, random: 0.45 },
  zina: { name: 'Martha Klein', elo: 700, about: 'Играет во дворе по субботам', skill: 0, movetime: 150, random: 0.25 },
  gena: { name: 'Victor Hale', elo: 1000, about: 'Любит размены и атаки ферзём', skill: 2, movetime: 200, random: 0.12 },
  artem: { name: 'Daniel Brooks', elo: 1300, about: 'Читал пару книжек по дебютам', skill: 5, movetime: 300, random: 0.05 },
  palych: { name: 'Arthur Reid', elo: 1600, about: 'Наказывает за зевки', uciElo: 1600, movetime: 500, random: 0 },
  olga: { name: 'Olivia Strand', elo: 1900, about: 'Крепкая позиционная игра', uciElo: 1900, movetime: 700, random: 0 },
  rustam: { name: 'IM Marcus Webb', elo: 2200, about: 'Тактика и точный расчёт', uciElo: 2200, movetime: 1000, random: 0 },
  vega: { name: 'GM Elena Vega', elo: 2500, about: 'Почти не ошибается', uciElo: 2500, movetime: 1200, random: 0 },
  zero: { name: 'Zero', elo: 3000, about: 'Полная сила движка', skill: 20, movetime: 2000, random: 0 },
  // Звёзды: бот в их стиле и примерно на их уровне; это не они сами
  levy: { name: 'Леви Розман', elo: 2350, about: 'GothamChess. Любит атаки и ловушки', uciElo: 2350, movetime: 1000, random: 0, style: 'attacker' },
  polgar: { name: 'Юдит Полгар', elo: 2730, about: 'Острая атакующая игра', uciElo: 2730, movetime: 1300, random: 0, style: 'attacker' },
  fischer: { name: 'Бобби Фишер', elo: 2785, about: 'Классика и ясные планы', uciElo: 2785, movetime: 1400, random: 0, style: 'positional' },
  naka: { name: 'Хикару Накамура', elo: 2800, about: 'Король блица, давит без остановки', uciElo: 2800, movetime: 1400, random: 0, style: 'attacker' },
  kasparov: { name: 'Гарри Каспаров', elo: 2850, about: 'Динамика и инициатива', uciElo: 2850, movetime: 1500, random: 0, style: 'attacker' },
  magnus: { name: 'Магнус Карлсен', elo: 2850, about: 'Дожимает малейший перевес', uciElo: 2850, movetime: 1600, random: 0, style: 'positional' },
};
export const DEFAULT_BOT = 'gena';

// Цвета клеток доски: светлые и тёмные
export const BOARD_THEMES = {
  green: { label: 'Зелёная', light: '#ebecd0', dark: '#739552' },
  brown: { label: 'Коричневая', light: '#f0d9b5', dark: '#b58863' },
  blue: { label: 'Синяя', light: '#dee3e6', dark: '#8ca2ad' },
  purple: { label: 'Фиолетовая', light: '#efefef', dark: '#8877b7' },
  wood: { label: 'Дерево', light: '#e8c99b', dark: '#a26e3b' },
  coral: { label: 'Коралл', light: '#f4e4d6', dark: '#d0806f' },
  night: { label: 'Ночная', light: '#9aa4b1', dark: '#4b5563' },
  custom: { label: 'Свои цвета' },
};

// Наборы фигур: cburnett встроен в chessground, остальные из lichess (public/pieces, авторы и лицензии в CREDITS.md)
export const PIECE_SETS = {
  cburnett: { label: 'Классика' },
  merida: { label: 'Merida' },
  alpha: { label: 'Alpha' },
  california: { label: 'California' },
  cardinal: { label: 'Cardinal' },
  staunty: { label: 'Staunty' },
  maestro: { label: 'Maestro' },
  fresca: { label: 'Fresca' },
  leipzig: { label: 'Leipzig' },
  companion: { label: 'Companion' },
  chessnut: { label: 'Chessnut' },
  fantasy: { label: 'Fantasy' },
  pixel: { label: 'Пиксели' },
};

// Публичный ключ VAPID для push. Парный секретный ключ лежит только в секретах Supabase (VAPID_PRIVATE_KEY).
export const VAPID_PUBLIC = 'BA5_apY-REH82GKV8jLWMR1-NigXogeUe34LeRx-5F_x5wf-Jq-40c8OQNI3qQvod_BFJm5wH-pznS1jIAglFyE';

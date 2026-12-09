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

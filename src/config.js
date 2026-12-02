// Цены в $ за 1 млн токенов (input / output). Поправь здесь, если Anthropic поменяет тарифы.
// Источник: прайс Anthropic на 2026-11. Haiku 5.5: цена для промптов до 100K токенов.
export const MODELS = {
  'claude-haiku-5-5': {
    label: 'Haiku 5.5',
    priceIn: 0.10,
    priceOut: 0.50,
    maxTokens: 200,
    commentTokens: 100,
    // thinking на Haiku 5.5 по умолчанию включён и съел бы весь max_tokens
    extra: { thinking: { type: 'disabled' } },
  },
  'claude-sonnet-5-5': {
    label: 'Sonnet 5.5',
    priceIn: 2,
    priceOut: 10,
    maxTokens: 200,
    commentTokens: 100,
    // на Sonnet 5.5 'disabled' даёт 400, выключение thinking только так
    extra: { thinking: { type: 'between_tools' } },
  },
  'claude-opus-5-5': {
    label: 'Opus 5.5',
    priceIn: 4,
    priceOut: 20,
    // shortcut: на Opus 5.5 thinking не выключается, 200 токенов он целиком потратит на размышления.
    // Даём 1024 и effort low; если дорого, ставь Haiku/Sonnet.
    maxTokens: 1024,
    commentTokens: 1024,
    extra: { output_config: { effort: 'low' } },
  },
};

export const DEFAULT_MODEL = 'claude-haiku-5-5';

export const CLAUDE_LEVELS = {
  easy: {
    label: 'Лёгкий',
    prompt: 'Уровень: лёгкий. Играй как слабый любитель: часто выбирай не самый сильный ход, иногда зевай фигуры. Ход всё равно строго из списка легальных.',
  },
  normal: {
    label: 'Нормальный',
    prompt: 'Уровень: нормальный. Играй как уверенный клубный шахматист.',
  },
  max: {
    label: 'Максимум',
    prompt: 'Уровень: максимум. Играй в полную силу: проверяй угрозы соперника, считай все взятия и шахи, выбирай лучший ход.',
  },
};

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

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

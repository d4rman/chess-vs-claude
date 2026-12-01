import { MODELS } from './config.js';

export class ApiError extends Error {}

function errorText(status, msg) {
  if (status === 401) return 'Неверный API-ключ. Проверь его в настройках.';
  if (status === 402 || (status === 400 && /credit|balance|billing/i.test(msg))) return 'Кончились деньги на балансе Anthropic. Пополни баланс в консоли.';
  if (status === 403) return 'Ключу запрещён доступ к этой модели или API (403).';
  if (status === 404) return 'Модель не найдена (404). Попробуй другую в настройках.';
  if (status === 429) return 'Слишком много запросов или лимит ключа. Подожди минуту.';
  if (status === 529 || status === 503) return 'Anthropic перегружен. Попробуй чуть позже.';
  if (status >= 500) return `Ошибка на стороне Anthropic (${status}). Попробуй ещё раз.`;
  return `Ошибка API ${status}: ${msg || 'без описания'}`;
}

// Прямой запрос из браузера. Возвращает {text, usage}.
export async function callClaude({ apiKey, model, system, messages, maxTokens }) {
  const cfg = MODELS[model];
  let res;
  try {
    res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model, max_tokens: maxTokens ?? cfg.maxTokens, system, messages, ...cfg.extra }),
    });
  } catch {
    throw new ApiError(navigator.onLine === false ? 'Нет интернета. Claude недоступен офлайн.' : 'Не удалось достучаться до api.anthropic.com. Проверь сеть.');
  }
  let data = null;
  try { data = await res.json(); } catch { /* тело не JSON */ }
  if (!res.ok) throw new ApiError(errorText(res.status, data?.error?.message || ''));
  if (data?.stop_reason === 'refusal') {
    return { text: '', usage: data.usage || {}, refusal: true };
  }
  const text = (data?.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
  return { text, usage: data?.usage || {} };
}

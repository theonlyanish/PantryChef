/**
 * AI provider abstraction.
 *
 * Two backends:
 *   - ollama    : local model via the Ollama HTTP API (default, no API cost)
 *   - anthropic : Claude via @anthropic-ai/sdk
 *
 * Text and vision can be pointed at different providers independently:
 *   AI_TEXT_PROVIDER   (falls back to AI_PROVIDER, then "ollama")
 *   AI_VISION_PROVIDER (falls back to AI_PROVIDER, then "anthropic")
 *
 * Ollama settings:
 *   OLLAMA_URL          default http://127.0.0.1:11434
 *   OLLAMA_TEXT_MODEL   default qwen3:4b
 *   OLLAMA_VISION_MODEL default qwen2.5vl:3b
 *   OLLAMA_TIMEOUT_MS   default 180000 (CPU inference is slow)
 *
 * Anthropic settings:
 *   ANTHROPIC_API_KEY
 *   ANTHROPIC_TEXT_MODEL / ANTHROPIC_VISION_MODEL default claude-haiku-4-5-20251001
 */
import { parseModelJson } from './vision_parse.js';

const PARSE_FAILED = Symbol('ai-json-parse-failed');

function env(name, fallback) {
  const v = process.env[name];
  return v === undefined || v === '' ? fallback : v;
}

export function getTextProvider() {
  return env('AI_TEXT_PROVIDER', env('AI_PROVIDER', 'ollama')).toLowerCase();
}

export function getVisionProvider() {
  return env('AI_VISION_PROVIDER', env('AI_PROVIDER', 'anthropic')).toLowerCase();
}

function providerError(message, statusCode = 503) {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
}

// --- Ollama -------------------------------------------------------------------

async function ollamaChat({ model, system, userContent, images, schema, maxTokens }) {
  const baseUrl = env('OLLAMA_URL', 'http://127.0.0.1:11434').replace(/\/$/, '');
  const timeoutMs = Number(env('OLLAMA_TIMEOUT_MS', 180000));

  const messages = [];
  if (system) messages.push({ role: 'system', content: system });
  const userMsg = { role: 'user', content: userContent };
  if (images?.length) userMsg.images = images;
  messages.push(userMsg);

  const body = {
    model,
    messages,
    stream: false,
    // Qwen3 emits <think> blocks by default; disable so the reply is pure JSON.
    think: false,
    // A JSON schema constrains decoding; plain "json" still forces valid JSON.
    format: schema || 'json',
    options: { temperature: 0.4, num_predict: maxTokens || 4096 }
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal
    });
  } catch (e) {
    if (e.name === 'AbortError') {
      throw providerError(`Ollama timed out after ${timeoutMs}ms (model ${model}). Try a smaller model or raise OLLAMA_TIMEOUT_MS.`, 504);
    }
    throw providerError(`Cannot reach Ollama at ${baseUrl}. Is it running? (${e.message})`);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    if (res.status === 404 && /not found/i.test(text)) {
      throw providerError(`Ollama model "${model}" is not installed. Run: ollama pull ${model}`);
    }
    throw providerError(`Ollama error ${res.status}: ${text.slice(0, 300)}`, 502);
  }

  const data = await res.json();
  return data?.message?.content || '';
}

// --- Anthropic ----------------------------------------------------------------

let anthropicClient = null;
async function getAnthropic() {
  const apiKey = env('ANTHROPIC_API_KEY', '');
  if (!apiKey) {
    throw providerError('Anthropic provider selected but ANTHROPIC_API_KEY is not set in .env');
  }
  if (!anthropicClient) {
    const { default: Anthropic } = await import('@anthropic-ai/sdk');
    anthropicClient = new Anthropic({ apiKey });
  }
  return anthropicClient;
}

async function anthropicChat({ model, system, userContent, image, mediaType, maxTokens }) {
  const client = await getAnthropic();
  const content = [];
  if (image) {
    content.push({ type: 'image', source: { type: 'base64', media_type: mediaType, data: image } });
  }
  content.push({ type: 'text', text: userContent });

  const message = await client.messages.create({
    model,
    max_tokens: maxTokens || 4096,
    ...(system ? { system } : {}),
    messages: [{ role: 'user', content }]
  });
  return message.content?.[0]?.text || '';
}

// --- Public API ---------------------------------------------------------------

/** Describe which backend/model is active, for /health and error messages. */
export function describeProviders() {
  return {
    text: {
      provider: getTextProvider(),
      model: getTextProvider() === 'anthropic'
        ? env('ANTHROPIC_TEXT_MODEL', 'claude-haiku-4-5-20251001')
        : env('OLLAMA_TEXT_MODEL', 'qwen3:4b')
    },
    vision: {
      provider: getVisionProvider(),
      model: getVisionProvider() === 'anthropic'
        ? env('ANTHROPIC_VISION_MODEL', 'claude-haiku-4-5-20251001')
        : env('OLLAMA_VISION_MODEL', 'qwen2.5vl:3b')
    }
  };
}

/**
 * Text completion that must return JSON.
 * @returns {{ raw: string, json: any|PARSE_FAILED }}
 */
export async function completeJson({ system, user, schema, maxTokens }) {
  const provider = getTextProvider();
  let raw;
  if (provider === 'anthropic') {
    raw = await anthropicChat({
      model: env('ANTHROPIC_TEXT_MODEL', 'claude-haiku-4-5-20251001'),
      system,
      userContent: user,
      maxTokens
    });
  } else if (provider === 'ollama') {
    raw = await ollamaChat({
      model: env('OLLAMA_TEXT_MODEL', 'qwen3:4b'),
      system,
      userContent: user,
      schema,
      maxTokens
    });
  } else {
    throw providerError(`Unknown AI_TEXT_PROVIDER "${provider}". Use "ollama" or "anthropic".`, 500);
  }
  return { raw, json: parseModelJson(raw, PARSE_FAILED) };
}

/**
 * Vision completion that must return JSON.
 * @param image base64 image data (no data: prefix)
 */
export async function describeImageJson({ image, mediaType, prompt, schema, maxTokens }) {
  const provider = getVisionProvider();
  let raw;
  if (provider === 'anthropic') {
    raw = await anthropicChat({
      model: env('ANTHROPIC_VISION_MODEL', 'claude-haiku-4-5-20251001'),
      userContent: prompt,
      image,
      mediaType,
      maxTokens
    });
  } else if (provider === 'ollama') {
    raw = await ollamaChat({
      model: env('OLLAMA_VISION_MODEL', 'qwen2.5vl:3b'),
      userContent: prompt,
      images: [image],
      schema,
      maxTokens
    });
  } else {
    throw providerError(`Unknown AI_VISION_PROVIDER "${provider}". Use "ollama" or "anthropic".`, 500);
  }
  return { raw, json: parseModelJson(raw, PARSE_FAILED) };
}

export { PARSE_FAILED };

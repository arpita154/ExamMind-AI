import { GoogleGenerativeAI } from '@google/generative-ai';
import { optionalEnv } from './env';

/**
 * Provider-agnostic AI client.
 *
 * Default behaviour (no env vars set) uses a local Ollama server through its
 * OpenAI-compatible endpoint — no API key required. Gemini remains available
 * for deployments that already have a key, and any OpenAI-compatible endpoint
 * (Ollama, OpenRouter, Groq, vLLM, ...) can be selected explicitly.
 *
 * Never log or return `apiKey`.
 */

export type AiProviderId = 'ollama' | 'openai' | 'gemini' | 'pollinations';

export interface AiConfig {
  id: AiProviderId;
  label: string;
  model: string;
  baseUrl: string | null;
  apiKey: string | null;
  /** True when the provider runs on this machine (no third-party data transfer). */
  local: boolean;
}

export interface AiConfigSummary {
  provider: AiProviderId;
  label: string;
  model: string;
  local: boolean;
  keyRequired: boolean;
  baseHost: string | null;
}

export class AiProviderError extends Error {
  readonly hint: string | null;

  constructor(message: string, hint: string | null = null) {
    super(message);
    this.name = 'AiProviderError';
    this.hint = hint;
  }
}

const OLLAMA_DEFAULT_URL = 'http://127.0.0.1:11434/v1';
const OLLAMA_DEFAULT_MODEL = 'qwen2.5-coder:7b';
const POLLINATIONS_URL = 'https://text.pollinations.ai/openai';
const POLLINATIONS_MODEL = 'openai';

function envInt(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(optionalEnv(name, String(fallback)));
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

const REQUEST_TIMEOUT_MS = envInt('AI_TIMEOUT_MS', 120_000, 5_000, 600_000);
const MAX_OUTPUT_TOKENS = envInt('AI_MAX_TOKENS', 4096, 128, 32_768);

/**
 * Ollama's OpenAI-compatible endpoint caps the prompt at the model's context
 * window (2,048 tokens by default) and ignores `num_ctx`. The native
 * `/api/chat` endpoint accepts it, so local requests go through that instead.
 */
const OLLAMA_NUM_CTX = envInt('OLLAMA_NUM_CTX', 8192, 2048, 131_072);

function normalizeProvider(value: string): AiProviderId | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  if (v === 'ollama' || v === 'local') return 'ollama';
  if (v === 'openai' || v === 'openai-compatible' || v === 'compatible') return 'openai';
  if (v === 'gemini' || v === 'google') return 'gemini';
  if (v === 'pollinations') return 'pollinations';
  return null;
}

/**
 * Resolution order:
 * 1. explicit AI_PROVIDER
 * 2. GEMINI_API_KEY present  -> gemini (keeps existing deployments working)
 * 3. AI_BASE_URL present     -> any OpenAI-compatible endpoint
 * 4. otherwise               -> local Ollama (keyless default)
 */
export function getAiConfig(): AiConfig {
  const explicit = normalizeProvider(optionalEnv('AI_PROVIDER', ''));
  const geminiKey = optionalEnv('GEMINI_API_KEY', '');
  const baseUrl = optionalEnv('AI_BASE_URL', '');
  const apiKey = optionalEnv('AI_API_KEY', '');
  const model = optionalEnv('AI_MODEL', '');

  let id: AiProviderId;
  if (explicit) id = explicit;
  else if (geminiKey) id = 'gemini';
  else if (baseUrl) id = 'openai';
  else id = 'ollama';

  if (id === 'gemini') {
    return {
      id,
      label: 'Google Gemini',
      model: model || optionalEnv('GEMINI_MODEL', 'gemini-2.0-flash'),
      baseUrl: null,
      apiKey: geminiKey || null,
      local: false,
    };
  }

  if (id === 'pollinations') {
    return {
      id,
      label: 'Pollinations (keyless, remote)',
      model: model || POLLINATIONS_MODEL,
      baseUrl: POLLINATIONS_URL,
      apiKey: null,
      local: false,
    };
  }

  if (id === 'openai') {
    return {
      id,
      label: 'OpenAI-compatible endpoint',
      model: model || 'gpt-4o-mini',
      baseUrl: baseUrl || null,
      apiKey: apiKey || null,
      local: /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])/i.test(baseUrl),
    };
  }

  return {
    id: 'ollama',
    label: 'Ollama (local, keyless)',
    model: model || OLLAMA_DEFAULT_MODEL,
    baseUrl: baseUrl || OLLAMA_DEFAULT_URL,
    apiKey: apiKey || null,
    local: true,
  };
}

function hostOf(url: string | null): string | null {
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}

export function getAiConfigSummary(): AiConfigSummary {
  const config = getAiConfig();
  return {
    provider: config.id,
    label: config.label,
    model: config.model,
    local: config.local,
    keyRequired: config.id === 'gemini' || config.id === 'openai',
    baseHost: hostOf(config.baseUrl),
  };
}

function requireApiKey(config: AiConfig): string {
  if (!config.apiKey) {
    const envName = config.id === 'gemini' ? 'GEMINI_API_KEY' : 'AI_API_KEY';
    throw new AiProviderError(
      `${config.label} requires an API key, but ${envName} is not configured.`,
      'Set the key on the server, or use the keyless local default (AI_PROVIDER=ollama).'
    );
  }
  return config.apiKey;
}

async function postJson(config: AiConfig, url: string, body: unknown): Promise<unknown> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(body),
    });
  } catch (err) {
    const aborted = err instanceof Error && err.name === 'AbortError';
    if (aborted) {
      throw new AiProviderError(
        `The AI provider did not respond within ${Math.round(REQUEST_TIMEOUT_MS / 1000)}s.`,
        'Try a shorter request, a smaller model, or raise AI_TIMEOUT_MS.'
      );
    }
    if (config.local) {
      throw new AiProviderError(
        `Local AI is not reachable at ${hostOf(config.baseUrl) ?? config.baseUrl}.`,
        'Start Ollama (`ollama serve`) and make sure the model is pulled (`ollama pull ' +
          config.model +
          '`), or configure a different AI_PROVIDER.'
      );
    }
    throw new AiProviderError(
      `Could not reach the AI provider at ${hostOf(config.baseUrl) ?? config.baseUrl}.`,
      'Check AI_BASE_URL, network access, and provider status.'
    );
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    const bodyText = await response.text().catch(() => '');
    const detail = bodyText.slice(0, 300);
    const status = response.status;
    if (status === 401 || status === 403) {
      throw new AiProviderError(
        'The AI provider rejected the server credentials.',
        'Check the server-side API key. Never expose it with NEXT_PUBLIC_.'
      );
    }
    if (status === 404) {
      throw new AiProviderError(
        `The provider does not expose model "${config.model}" (HTTP 404).`,
        config.local
          ? `Pull the model first: ollama pull ${config.model}`
          : 'Check AI_MODEL and AI_BASE_URL.'
      );
    }
    if (status === 429) {
      throw new AiProviderError(
        'The AI provider rate limit was reached.',
        'Wait a moment and retry, or use a local provider.'
      );
    }
    throw new AiProviderError(
      `AI provider request failed (HTTP ${status}).${detail ? ` ${detail}` : ''}`,
      null
    );
  }

  try {
    return await response.json();
  } catch {
    throw new AiProviderError('The AI provider returned a non-JSON response.', null);
  }
}

async function openAiChat(
  config: AiConfig,
  prompt: string,
  json: boolean,
  temperature: number,
  maxTokens?: number
): Promise<string> {
  if (!config.baseUrl) {
    throw new AiProviderError(
      'No AI base URL configured.',
      'Set AI_BASE_URL to an OpenAI-compatible endpoint (for example http://127.0.0.1:11434/v1).'
    );
  }

  const payload = await postJson(
    config,
    `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`,
    {
      model: config.model,
      messages: [{ role: 'user', content: prompt }],
      temperature,
      max_tokens: maxTokens ?? MAX_OUTPUT_TOKENS,
      stream: false,
      ...(json ? { response_format: { type: 'json_object' } } : {}),
    }
  );

  const content = (payload as { choices?: { message?: { content?: unknown } }[] })?.choices?.[0]
    ?.message?.content;

  if (typeof content !== 'string' || !content.trim()) {
    throw new AiProviderError('The AI provider returned an empty response.', null);
  }
  return content;
}

/** Ollama's native chat endpoint: unlike `/v1`, it honours `num_ctx`. */
function nativeOllamaChatUrl(baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  return /\/v1$/i.test(base) ? `${base.slice(0, -3)}/api/chat` : `${base}/api/chat`;
}

async function ollamaChat(
  config: AiConfig,
  prompt: string,
  json: boolean,
  temperature: number,
  maxTokens?: number
): Promise<string> {
  if (!config.baseUrl) {
    throw new AiProviderError(
      'No local AI base URL configured.',
      'Set AI_BASE_URL (for example http://127.0.0.1:11434/v1) or start Ollama on its default port.'
    );
  }

  const baseUrl = config.baseUrl;
  const baseOptions = {
    temperature,
    num_ctx: OLLAMA_NUM_CTX,
    num_predict: maxTokens ?? MAX_OUTPUT_TOKENS,
    repeat_penalty: 1.1,
    repeat_last_n: 512,
  };

  const request = (options: Record<string, number>) =>
    postJson(config, nativeOllamaChatUrl(baseUrl), {
      model: config.model,
      messages: [{ role: 'user', content: prompt }],
      stream: false,
      // Keep the model resident between requests: avoids a cold-load delay
      // of several seconds on the first answer after an idle period.
      keep_alive: '30m',
      ...(json ? { format: 'json' } : {}),
      options,
    });

  let payload: unknown;
  try {
    payload = await request(baseOptions);
  } catch (err) {
    // Small local models occasionally fall into a token loop and Ollama aborts
    // the prediction. Retry once with stronger repetition control.
    const retryable =
      err instanceof AiProviderError &&
      /token repeat limit|prediction aborted|HTTP 500/i.test(err.message);
    if (!retryable) throw err;
    payload = await request({
      ...baseOptions,
      temperature: Math.min(0.8, temperature + 0.1),
      repeat_penalty: 1.2,
      num_predict: Math.min(MAX_OUTPUT_TOKENS, 1536),
    });
  }

  const content = (payload as { message?: { content?: unknown } })?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new AiProviderError('The AI provider returned an empty response.', null);
  }
  return content;
}

/** Context window used for local Ollama requests, or null for cloud providers. */
export function getOllamaContextWindow(): number | null {
  return getAiConfig().id === 'ollama' ? OLLAMA_NUM_CTX : null;
}

async function geminiGenerate(
  config: AiConfig,
  prompt: string,
  json: boolean,
  temperature: number,
  maxTokens?: number
): Promise<string> {
  const key = requireApiKey(config);
  const genAI = new GoogleGenerativeAI(key);
  const model = genAI.getGenerativeModel({
    model: config.model,
    generationConfig: {
      temperature,
      maxOutputTokens: maxTokens ?? MAX_OUTPUT_TOKENS,
      ...(json ? { responseMimeType: 'application/json' } : {}),
    },
  });
  const result = await model.generateContent(prompt, { timeout: REQUEST_TIMEOUT_MS });
  const text = result.response.text();
  if (!text.trim()) throw new AiProviderError('The AI provider returned an empty response.', null);
  return text;
}

async function callModel(
  prompt: string,
  json: boolean,
  temperature: number,
  maxTokens?: number
): Promise<string> {
  const config = getAiConfig();

  if (config.id === 'gemini') {
    return geminiGenerate(config, prompt, json, temperature, maxTokens);
  }
  if (config.id === 'openai' && !config.baseUrl) {
    throw new AiProviderError(
      'AI_PROVIDER is set to an OpenAI-compatible endpoint but AI_BASE_URL is missing.',
      'Set AI_BASE_URL (for example https://openrouter.ai/api/v1).'
    );
  }
  if (config.id === 'ollama') {
    return ollamaChat(config, prompt, json, temperature, maxTokens);
  }
  return openAiChat(config, prompt, json, temperature, maxTokens);
}

/**
 * Extracts the first complete JSON object/array from a model response that may
 * contain prose or markdown fences. Scans string-aware bracket depth so braces
 * inside string values do not break extraction.
 */
export function extractJson<T>(raw: string): T {
  let text = raw.replace(/^\uFEFF/, '').trim();

  // Only unwrap a fence that wraps the whole response. A JSON answer can itself
  // contain fenced code blocks (for example a Mermaid diagram), so an
  // unanchored ``` search would cut into the JSON string and break parsing.
  const wholeFence = text.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i);
  if (wholeFence?.[1]) text = wholeFence[1].trim();

  try {
    return JSON.parse(text) as T;
  } catch {
    // fall through to bracket scan
  }

  const start = text.search(/[\[{]/);
  if (start === -1) {
    throw new AiProviderError('The AI response did not contain JSON.', null);
  }

  const open = text[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;

  for (let i = start; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === open) depth += 1;
    else if (ch === close) {
      depth -= 1;
      if (depth === 0) {
        const slice = text.slice(start, i + 1);
        try {
          return JSON.parse(slice) as T;
        } catch {
          // Some small models emit literal newlines/tabs inside JSON strings.
          const repaired = escapeControlCharsInStrings(slice);
          try {
            return JSON.parse(repaired) as T;
          } catch {
            throw new AiProviderError('The AI response contained malformed JSON.', null);
          }
        }
      }
    }
  }

  throw new AiProviderError('The AI response contained incomplete JSON.', null);
}

/** Escapes raw newlines, tabs and carriage returns inside JSON string literals. */
function escapeControlCharsInStrings(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inString) {
      if (escaped) {
        escaped = false;
        out += ch;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        out += ch;
        continue;
      }
      if (ch === '"') {
        inString = false;
        out += ch;
        continue;
      }
      if (ch === '\n') {
        out += '\\n';
        continue;
      }
      if (ch === '\r') {
        out += '\\r';
        continue;
      }
      if (ch === '\t') {
        out += '\\t';
        continue;
      }
      out += ch;
      continue;
    }
    if (ch === '"') inString = true;
    out += ch;
  }
  return out;
}

/** Generate a JSON payload. Retries once with a strict repair instruction. */
export async function generateJson<T>(
  prompt: string,
  options?: { maxTokens?: number }
): Promise<T> {
  const first = await callModel(prompt, true, 0.3, options?.maxTokens);
  try {
    return extractJson<T>(first);
  } catch (firstError) {
    if (firstError instanceof AiProviderError && firstError.message.includes('did not respond')) {
      throw firstError;
    }
    const repairPrompt = `${prompt}

IMPORTANT: Your previous reply was not valid JSON. Return ONLY one valid JSON value.
No markdown fences, no commentary before or after it.`;
    const second = await callModel(repairPrompt, true, 0.1, options?.maxTokens);
    try {
      return extractJson<T>(second);
    } catch {
      throw new AiProviderError(
        'The AI provider returned JSON that could not be parsed.',
        'Retry the request. If it persists, switch to a model with stronger JSON support.'
      );
    }
  }
}

/** Generate plain text (markdown allowed). */
export async function generateText(
  prompt: string,
  options?: { maxTokens?: number; temperature?: number }
): Promise<string> {
  return callModel(prompt, false, options?.temperature ?? 0.4, options?.maxTokens);
}

/**
 * Streams plain-text generation token by token and returns the full text.
 * Used for chat answers so the first words reach the student in about a
 * second instead of after the whole (multi-second) generation finishes.
 */
export async function generateTextStream(
  prompt: string,
  onToken: (delta: string) => void,
  options?: { maxTokens?: number; temperature?: number }
): Promise<string> {
  const config = getAiConfig();
  const temperature = options?.temperature ?? 0.4;
  const maxTokens = options?.maxTokens ?? MAX_OUTPUT_TOKENS;

  if (config.id === 'gemini') {
    const key = requireApiKey(config);
    const genAI = new GoogleGenerativeAI(key);
    const model = genAI.getGenerativeModel({
      model: config.model,
      generationConfig: { temperature, maxOutputTokens: maxTokens },
    });
    const streamed = await model.generateContentStream(prompt, { timeout: REQUEST_TIMEOUT_MS });
    let full = '';
    for await (const chunk of streamed.stream) {
      const text = chunk.text();
      if (text) {
        full += text;
        onToken(text);
      }
    }
    if (!full.trim()) throw new AiProviderError('The AI provider returned an empty response.', null);
    return full;
  }

  const isOllama = config.id === 'ollama';
  if (!config.baseUrl) {
    throw new AiProviderError(
      'No AI base URL configured.',
      'Set AI_BASE_URL to an OpenAI-compatible endpoint (for example http://127.0.0.1:11434/v1).'
    );
  }

  const url = isOllama
    ? nativeOllamaChatUrl(config.baseUrl)
    : `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const body = isOllama
    ? {
        model: config.model,
        messages: [{ role: 'user', content: prompt }],
        stream: true,
        keep_alive: '30m',
        options: {
          temperature,
          num_ctx: OLLAMA_NUM_CTX,
          num_predict: maxTokens,
          repeat_penalty: 1.1,
          repeat_last_n: 512,
        },
      }
    : {
        model: config.model,
        messages: [{ role: 'user', content: prompt }],
        temperature,
        max_tokens: maxTokens,
        stream: true,
      };

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify(body),
    });
  } catch (err) {
    clearTimeout(timer);
    const aborted = err instanceof Error && err.name === 'AbortError';
    if (aborted) {
      throw new AiProviderError(
        `The AI provider did not respond within ${Math.round(REQUEST_TIMEOUT_MS / 1000)}s.`,
        'Try a shorter request, a smaller model, or raise AI_TIMEOUT_MS.'
      );
    }
    throw new AiProviderError(
      config.local
        ? 'Local AI is not reachable. Start Ollama and pull the model, or configure a different AI_PROVIDER.'
        : 'Could not reach the AI provider. Check AI_BASE_URL and network access.',
      null
    );
  }

  if (!response.ok || !response.body) {
    clearTimeout(timer);
    const detail = (await response.text().catch(() => '')).slice(0, 300);
    throw new AiProviderError(
      `AI provider request failed (HTTP ${response.status}).${detail ? ` ${detail}` : ''}`,
      null
    );
  }

  let full = '';
  try {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        let delta = '';
        try {
          if (isOllama) {
            const parsed = JSON.parse(trimmed) as { message?: { content?: unknown } };
            if (typeof parsed.message?.content === 'string') delta = parsed.message.content;
          } else {
            const dataLine = trimmed.startsWith('data:') ? trimmed.slice(5).trim() : trimmed;
            if (dataLine === '[DONE]') continue;
            const parsed = JSON.parse(dataLine) as {
              choices?: Array<{ delta?: { content?: unknown } }>;
            };
            const content = parsed.choices?.[0]?.delta?.content;
            if (typeof content === 'string') delta = content;
          }
        } catch {
          // Ignore keep-alive / partial lines.
        }
        if (delta) {
          full += delta;
          onToken(delta);
        }
      }
    }
  } finally {
    clearTimeout(timer);
  }

  if (!full.trim()) throw new AiProviderError('The AI provider returned an empty response.', null);
  return full;
}

export interface AiAvailability {
  provider: AiProviderId;
  label: string;
  model: string;
  local: boolean;
  reachable: boolean;
  detail: string | null;
}

/**
 * Lightweight, secret-free availability probe used by the health endpoint.
 * Checks that the endpoint answers and, for local OpenAI-compatible servers,
 * that the configured model is present.
 */
export async function checkAiAvailability(): Promise<AiAvailability> {
  const config = getAiConfig();
  const base = {
    provider: config.id,
    label: config.label,
    model: config.model,
    local: config.local,
  };

  if (config.id === 'gemini') {
    return config.apiKey
      ? { ...base, reachable: true, detail: 'Server key configured' }
      : { ...base, reachable: false, detail: 'GEMINI_API_KEY is not configured' };
  }

  if (!config.baseUrl) {
    return { ...base, reachable: false, detail: 'AI_BASE_URL is not configured' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const headers: Record<string, string> = {};
    if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
    const res = await fetch(`${config.baseUrl.replace(/\/+$/, '')}/models`, {
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        ...base,
        reachable: false,
        detail: `Endpoint responded with HTTP ${res.status}`,
      };
    }
    const payload = (await res.json().catch(() => null)) as
      | { data?: { id?: string }[]; models?: { name?: string }[] }
      | null;
    const ids = [
      ...(payload?.data ?? []).map((m) => m.id ?? ''),
      ...(payload?.models ?? []).map((m) => m.name ?? ''),
    ].filter(Boolean);
    const hasModel = ids.some(
      (id) => id === config.model || id.endsWith(`/${config.model}`)
    );
    if (config.local && ids.length > 0 && !hasModel) {
      return {
        ...base,
        reachable: false,
        detail: `Endpoint is running but model "${config.model}" is not installed`,
      };
    }
    return { ...base, reachable: true, detail: null };
  } catch {
    return {
      ...base,
      reachable: false,
      detail: config.local ? 'Local AI server is not running' : 'Endpoint is unreachable',
    };
  } finally {
    clearTimeout(timer);
  }
}

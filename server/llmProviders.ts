import dns from 'dns/promises';
import net from 'net';
import { GoogleGenAI } from '@google/genai';
import type { LlmProviderId, LlmProviderInfo } from '../src/types/ime';

const geminiClient = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const MODEL_NAME_REGEX = /^[A-Za-z0-9._:/-]{1,120}$/;

const VALID_PROVIDER_IDS = new Set<LlmProviderId>([
  'gemini',
  'teleai',
  'deepseek',
  'openai',
  'qwen',
  'zhipu',
  'custom',
]);

interface ResolvedProviderConfig {
  id: LlmProviderId;
  name: string;
  protocol: 'gemini' | 'openai-compatible';
  baseUrl: string;
  apiKey: string;
  model: string;
  envKeys: string[];
  temperature?: number;
  topP?: number;
}

export function isValidProviderId(value: unknown): value is LlmProviderId {
  return typeof value === 'string' && VALID_PROVIDER_IDS.has(value as LlmProviderId);
}

export function sanitizeModelName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (!trimmed || !MODEL_NAME_REGEX.test(trimmed)) return fallback;
  return trimmed;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.replace(/^::ffff:/i, '');

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (net.isIPv6(normalized)) {
    const lower = normalized.toLowerCase();
    if (lower === '::1' || lower === '::') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // ULA
    if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
      return true; // Link-local
    }
    return false;
  }

  return true;
}

async function assertSafeOutboundHttpsUrl(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('自定义模型 Base URL 格式无效，请填写完整的 https:// 地址。');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('出于安全限制，自定义模型端点仅支持 https:// 协议。');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('不允许访问本机或内网保留地址。');
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new Error('不允许访问私有或保留 IP 地址。');
    }
  } else {
    try {
      const addresses = await dns.lookup(host, { all: true });
      if (!addresses.length || addresses.some((entry) => isPrivateOrReservedIp(entry.address))) {
        throw new Error('目标域名解析到了受限的内网或回环地址，已阻止请求。');
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.message.includes('受限')) {
        throw err;
      }
      throw new Error(`无法解析目标模型服务域名：${host}`);
    }
  }

  return parsed.toString().replace(/\/+$/, '');
}

export function listLlmProviders(): LlmProviderInfo[] {
  const teleaiBase = (process.env.TELEAI_BASE_URL || 'https://api-maas.teleai.com.cn/v1').trim();
  const teleaiDefaultModel = (process.env.TELEAI_MODEL || 'Xing4.1-Preview').trim();
  const customBase = (process.env.CUSTOM_LLM_BASE_URL || '').trim();
  const customModel = (process.env.CUSTOM_LLM_MODEL || '').trim();
  const customName = (process.env.CUSTOM_LLM_NAME || '自定义 OpenAI 兼容模型').trim();

  return [
    {
      id: 'gemini',
      name: '内置默认引擎（Gemini）',
      vendor: 'Google',
      protocol: 'gemini',
      baseUrlDisplay: '内置托管通道',
      defaultModel: 'gemini-helium',
      presetModels: ['gemini-helium', 'gemini-3.5-flash-lite'],
      configured: Boolean(process.env.GEMINI_API_KEY),
      envKeys: ['GEMINI_API_KEY'],
      notes: '开箱即用，低延迟且原生支持严格 JSON 结构化输出。',
    },
    {
      id: 'teleai',
      name: '中国电信星辰（TeleAI）',
      vendor: 'TeleAI 天翼 AI 开放平台',
      protocol: 'openai-compatible',
      baseUrlDisplay: teleaiBase,
      defaultModel: teleaiDefaultModel,
      presetModels: ['Xing4.1-Preview', 'Xing4.0-29B-A4B', 'TeleChat3-438B-A24B'],
      configured: Boolean(process.env.TELEAI_API_KEY),
      envKeys: ['TELEAI_API_KEY', 'TELEAI_APP_KEY'],
      docUrl: 'https://www.teleai.com.cn/',
      notes: '原生兼容 OpenAI chat/completions 协议，采用 Bearer API Key 鉴权。',
    },
    {
      id: 'deepseek',
      name: 'DeepSeek',
      vendor: '深度求索',
      protocol: 'openai-compatible',
      baseUrlDisplay: 'https://api.deepseek.com/v1',
      defaultModel: 'deepseek-chat',
      presetModels: ['deepseek-chat', 'deepseek-reasoner'],
      configured: Boolean(process.env.DEEPSEEK_API_KEY),
      envKeys: ['DEEPSEEK_API_KEY'],
      notes: '中英文语义理解扎实，适合地道翻译与中式英语纠错。',
    },
    {
      id: 'openai',
      name: 'OpenAI',
      vendor: 'OpenAI',
      protocol: 'openai-compatible',
      baseUrlDisplay: 'https://api.openai.com/v1',
      defaultModel: 'gpt-4o-mini',
      presetModels: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4o'],
      configured: Boolean(process.env.OPENAI_API_KEY),
      envKeys: ['OPENAI_API_KEY'],
      notes: '英文母语语感自然，支持标准 JSON 输出模式。',
    },
    {
      id: 'qwen',
      name: '通义千问（Qwen）',
      vendor: '阿里云 DashScope',
      protocol: 'openai-compatible',
      baseUrlDisplay: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
      defaultModel: 'qwen-plus',
      presetModels: ['qwen-plus', 'qwen-turbo', 'qwen-max'],
      configured: Boolean(process.env.QWEN_API_KEY),
      envKeys: ['QWEN_API_KEY'],
      notes: '国内网络响应稳定，中英互译兼顾职场与日常语境。',
    },
    {
      id: 'zhipu',
      name: '智谱清言（GLM）',
      vendor: '智谱 AI',
      protocol: 'openai-compatible',
      baseUrlDisplay: 'https://open.bigmodel.cn/api/paas/v4',
      defaultModel: 'glm-4-flash',
      presetModels: ['glm-4-flash', 'glm-4-plus'],
      configured: Boolean(process.env.ZHIPU_API_KEY),
      envKeys: ['ZHIPU_API_KEY'],
      notes: '高并发低延迟，适合实时输入法候选联想。',
    },
    {
      id: 'custom',
      name: customName,
      vendor: '任意 OpenAI 兼容网关',
      protocol: 'openai-compatible',
      baseUrlDisplay: customBase || '需在 Secrets 配置 CUSTOM_LLM_BASE_URL',
      defaultModel: customModel || 'custom-model',
      presetModels: customModel ? [customModel] : [],
      configured: Boolean(process.env.CUSTOM_LLM_API_KEY && process.env.CUSTOM_LLM_BASE_URL),
      envKeys: ['CUSTOM_LLM_BASE_URL', 'CUSTOM_LLM_API_KEY', 'CUSTOM_LLM_MODEL'],
      notes: '支持 SiliconFlow、Kimi、OpenRouter、OneAPI 或企业私有 OpenAI 兼容服务。',
    },
  ];
}

function resolveProviderConfig(providerId: LlmProviderId, requestedModel?: string): ResolvedProviderConfig {
  switch (providerId) {
    case 'gemini':
      return {
        id: 'gemini',
        name: '内置默认引擎（Gemini）',
        protocol: 'gemini',
        baseUrl: '',
        apiKey: process.env.GEMINI_API_KEY || '',
        model: sanitizeModelName(requestedModel, 'gemini-helium'),
        envKeys: ['GEMINI_API_KEY'],
      };
    case 'teleai':
      return {
        id: 'teleai',
        name: '中国电信星辰（TeleAI）',
        protocol: 'openai-compatible',
        baseUrl: (process.env.TELEAI_BASE_URL || 'https://api-maas.teleai.com.cn/v1').trim(),
        apiKey: (process.env.TELEAI_API_KEY || '').trim(),
        model: sanitizeModelName(requestedModel, (process.env.TELEAI_MODEL || 'Xing4.1-Preview').trim()),
        envKeys: ['TELEAI_API_KEY'],
        temperature: 0.6,
        topP: 0.9,
      };
    case 'deepseek':
      return {
        id: 'deepseek',
        name: 'DeepSeek',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: (process.env.DEEPSEEK_API_KEY || '').trim(),
        model: sanitizeModelName(requestedModel, 'deepseek-chat'),
        envKeys: ['DEEPSEEK_API_KEY'],
        temperature: 0.5,
      };
    case 'openai':
      return {
        id: 'openai',
        name: 'OpenAI',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: (process.env.OPENAI_API_KEY || '').trim(),
        model: sanitizeModelName(requestedModel, 'gpt-4o-mini'),
        envKeys: ['OPENAI_API_KEY'],
        temperature: 0.5,
      };
    case 'qwen':
      return {
        id: 'qwen',
        name: '通义千问（Qwen）',
        protocol: 'openai-compatible',
        baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
        apiKey: (process.env.QWEN_API_KEY || '').trim(),
        model: sanitizeModelName(requestedModel, 'qwen-plus'),
        envKeys: ['QWEN_API_KEY'],
        temperature: 0.5,
      };
    case 'zhipu':
      return {
        id: 'zhipu',
        name: '智谱清言（GLM）',
        protocol: 'openai-compatible',
        baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
        apiKey: (process.env.ZHIPU_API_KEY || '').trim(),
        model: sanitizeModelName(requestedModel, 'glm-4-flash'),
        envKeys: ['ZHIPU_API_KEY'],
        temperature: 0.5,
      };
    case 'custom':
      return {
        id: 'custom',
        name: (process.env.CUSTOM_LLM_NAME || '自定义模型').trim(),
        protocol: 'openai-compatible',
        baseUrl: (process.env.CUSTOM_LLM_BASE_URL || '').trim(),
        apiKey: (process.env.CUSTOM_LLM_API_KEY || '').trim(),
        model: sanitizeModelName(requestedModel, (process.env.CUSTOM_LLM_MODEL || '').trim() || 'custom-model'),
        envKeys: ['CUSTOM_LLM_BASE_URL', 'CUSTOM_LLM_API_KEY'],
        temperature: 0.6,
      };
  }
}

export function extractJsonFromLlmOutput<T>(rawText: string | undefined): T {
  const withoutThink = (rawText ?? '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const withoutFence = withoutThink
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!withoutFence) {
    throw new Error('模型返回了空内容');
  }

  try {
    return JSON.parse(withoutFence) as T;
  } catch {
    const firstBrace = withoutFence.indexOf('{');
    const lastBrace = withoutFence.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(withoutFence.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('模型未返回合法的 JSON 结构，请重试或切换模型。');
  }
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      const status =
        typeof err === 'object' && err !== null && 'status' in err
          ? Number((err as { status?: number }).status)
          : 0;
      const retryable = status === 429 || status === 502 || status === 503 || status === 504;
      if (!retryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
  }
  throw lastError;
}

class LlmHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function invokeOpenAiCompatibleJson(
  config: ResolvedProviderConfig,
  systemInstruction: string,
  userPrompt: string,
  schemaHint: string,
): Promise<string> {
  if (!config.apiKey) {
    throw new LlmHttpError(
      503,
      `尚未在服务端配置 ${config.name} 的密钥，请在 Settings > Secrets 中添加 ${config.envKeys.join('、')}。`,
    );
  }
  if (!config.baseUrl) {
    throw new LlmHttpError(
      503,
      `尚未配置 ${config.name} 的接口地址，请在 Settings > Secrets 中添加 CUSTOM_LLM_BASE_URL。`,
    );
  }

  const safeBaseUrl = await assertSafeOutboundHttpsUrl(config.baseUrl);
  const endpoint = safeBaseUrl.endsWith('/chat/completions')
    ? safeBaseUrl
    : `${safeBaseUrl}/chat/completions`;

  const fullSystemPrompt = `${systemInstruction}\n\nIMPORTANT OUTPUT FORMAT: You MUST respond with a single valid JSON object ONLY (no markdown fences, no commentary outside JSON) matching this exact schema:\n${schemaHint}`;

  const doFetch = async (useResponseFormat: boolean) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const body: Record<string, unknown> = {
        model: config.model,
        messages: [
          { role: 'system', content: fullSystemPrompt },
          { role: 'user', content: userPrompt },
        ],
        stream: false,
      };
      if (typeof config.temperature === 'number') body.temperature = config.temperature;
      if (typeof config.topP === 'number') body.top_p = config.topP;
      if (useResponseFormat) {
        body.response_format = { type: 'json_object' };
      }

      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const rawBody = await resp.text();
      if (!resp.ok) {
        throw new LlmHttpError(resp.status, rawBody.slice(0, 300) || `HTTP ${resp.status}`);
      }

      const parsed = JSON.parse(rawBody) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = parsed.choices?.[0]?.message?.content;
      if (!content) {
        throw new LlmHttpError(502, `${config.name} 返回了空响应内容。`);
      }
      return content;
    } finally {
      clearTimeout(timeout);
    }
  };

  try {
    return await callWithRetry(() => doFetch(true));
  } catch (err: unknown) {
    // Some OpenAI-compatible gateways reject response_format: json_object with HTTP 400; retry cleanly without it
    if (
      err instanceof LlmHttpError &&
      err.status === 400 &&
      /response_format|json_object/i.test(err.message)
    ) {
      return await callWithRetry(() => doFetch(false));
    }
    throw err;
  }
}

export async function generateStructuredJson<T>({
  providerId,
  modelId,
  systemInstruction,
  userPrompt,
  geminiSchema,
  openAiSchemaHint,
}: {
  providerId: LlmProviderId;
  modelId?: string;
  systemInstruction: string;
  userPrompt: string;
  geminiSchema: Record<string, unknown>;
  openAiSchemaHint: string;
}): Promise<{ data: T; usedProvider: LlmProviderId; usedModel: string }> {
  const config = resolveProviderConfig(providerId, modelId);

  if (config.protocol === 'gemini') {
    if (!config.apiKey) {
      throw new LlmHttpError(
        503,
        '未检测到内置 Gemini 引擎密钥，请在 Settings > Secrets 面板中检查 GEMINI_API_KEY。',
      );
    }
    const allowedGeminiModels = new Set(['gemini-helium', 'gemini-3.5-flash-lite']);
    const safeGeminiModel = allowedGeminiModels.has(config.model) ? config.model : 'gemini-helium';

    const interaction = await callWithRetry(() =>
      geminiClient.interactions.create({
        model: safeGeminiModel,
        input: userPrompt,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: geminiSchema,
        },
      }),
    );

    const parsed = extractJsonFromLlmOutput<T>(interaction.output_text);
    return { data: parsed, usedProvider: 'gemini', usedModel: safeGeminiModel };
  }

  const rawText = await invokeOpenAiCompatibleJson(
    config,
    systemInstruction,
    userPrompt,
    openAiSchemaHint,
  );
  const parsed = extractJsonFromLlmOutput<T>(rawText);
  return { data: parsed, usedProvider: config.id, usedModel: config.model };
}

export async function testLlmProviderConnection(
  providerId: LlmProviderId,
  modelId?: string,
): Promise<{ ok: true; provider: LlmProviderId; model: string; latencyMs: number; sample: string }> {
  const start = Date.now();
  const { data, usedProvider, usedModel } = await generateStructuredJson<{ status: string; sample: string }>({
    providerId,
    modelId,
    systemInstruction: 'Reply with a tiny JSON object confirming connectivity.',
    userPrompt: 'Return {"status":"ok","sample":"Ready to help you write natural English."}',
    geminiSchema: {
      type: 'object',
      properties: {
        status: { type: 'string' },
        sample: { type: 'string' },
      },
      required: ['status', 'sample'],
    },
    openAiSchemaHint: '{"status": "ok", "sample": "Ready to help you write natural English."}',
  });

  return {
    ok: true,
    provider: usedProvider,
    model: usedModel,
    latencyMs: Date.now() - start,
    sample: data.sample || '连接成功',
  };
}

export function formatLlmError(err: unknown, providerId: LlmProviderId): { status: number; message: string } {
  const rawMessage = err instanceof Error ? err.message : String(err);
  const status =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: number }).status) || 500
      : 500;

  if (err instanceof LlmHttpError) {
    if (err.status === 401 || err.status === 403) {
      return {
        status: err.status,
        message: '目标大模型鉴权失败（401/403），请检查 Settings > Secrets 中的 API Key 是否有效。',
      };
    }
    if (err.status === 404) {
      return {
        status: 404,
        message: '目标模型名称或接口路径不存在（404），请核对模型名称（如 Xing4.1-Preview）与 Base URL。',
      };
    }
    if (err.status === 429) {
      return {
        status: 429,
        message: '大模型接口触发限流或配额不足（429），请稍后重试或切换其他引擎。',
      };
    }
    return { status: err.status >= 400 && err.status < 600 ? err.status : 502, message: err.message };
  }

  if (providerId === 'gemini' && (status === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID'))) {
    return {
      status: 403,
      message: '内置 Gemini 引擎密钥无效或权限不足，请检查 Settings > Secrets 面板。',
    };
  }

  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: '当前请求过于频繁或配额已达上限，请稍后再试或切换其他大模型引擎。',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: `模型引擎调用失败：${rawMessage}`,
  };
}

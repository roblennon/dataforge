/**
 * Generic OpenAI-compatible adapter.
 *
 * Several providers speak the chat-completions API but publish their own model
 * catalogue, so the OpenAI adapter's gpt-/o-series filter would hide everything.
 * This factory serves those providers unchanged: every model the catalogue
 * returns is offered, minus obvious non-chat entries.
 *
 * `defaultBaseUrl` must include the version segment (…/v1); paths are appended
 * to it exactly as the OpenRouter adapter does.
 */
import type {
  ChatRequest,
  ChatResult,
  ProviderConfig,
  ProviderId,
  ProviderModel,
} from '@/engine/types';
import type { ConnectionTestResult, ProviderAdapter } from './index';
import {
  asArray,
  asRecord,
  chatCompletions,
  numberOrUndefined,
  requestJson,
  resolveBaseUrl,
  runConnectionTest,
} from './openai';

/** Ids that are plainly not chat models, whatever the provider. */
const DEFAULT_NON_CHAT = /embed|whisper|tts|audio|rerank|moderation|transcribe/i;

export interface OpenAiCompatibleOptions {
  id: ProviderId;
  label: string;
  /** API root including /v1, e.g. https://api.example.com/v1 */
  defaultBaseUrl: string;
  /** Overrides the default non-chat filter. */
  nonChat?: RegExp;
  /** False for local endpoints that ignore the Authorization header. */
  needsKey?: boolean;
}

export function createOpenAiCompatibleAdapter({
  id,
  label,
  defaultBaseUrl,
  nonChat = DEFAULT_NON_CHAT,
  needsKey = true,
}: OpenAiCompatibleOptions): ProviderAdapter {
  const authHeaders = (config: ProviderConfig) => ({
    Authorization: `Bearer ${config.apiKey}`,
  });

  async function chat(config: ProviderConfig, req: ChatRequest): Promise<ChatResult> {
    const base = resolveBaseUrl(config, defaultBaseUrl);
    return chatCompletions(label, `${base}/chat/completions`, authHeaders(config), req);
  }

  async function listModels(config: ProviderConfig): Promise<ProviderModel[]> {
    const base = resolveBaseUrl(config, defaultBaseUrl);
    const data = await requestJson(label, `${base}/models`, { headers: authHeaders(config) });
    const rows = asArray(asRecord(data)?.['data']) ?? [];
    const models: ProviderModel[] = [];
    for (const raw of rows) {
      const record = asRecord(raw);
      if (!record) continue;
      const modelId = record['id'];
      if (typeof modelId !== 'string' || modelId.length === 0) continue;
      if (nonChat.test(modelId)) continue;
      const name = record['name'];
      const contextLength = numberOrUndefined(record['context_length']);
      models.push({
        id: modelId,
        name: typeof name === 'string' && name.length > 0 ? name : modelId,
        ...(contextLength !== undefined && { contextLength }),
      });
    }
    return models.sort((a, b) => a.id.localeCompare(b.id));
  }

  function testConnection(config: ProviderConfig): Promise<ConnectionTestResult> {
    return runConnectionTest(async () => {
      const models = await listModels(config);
      return `Connected — ${models.length} chat models available`;
    });
  }

  return { id, label, needsKey, defaultBaseUrl, chat, listModels, testConnection };
}

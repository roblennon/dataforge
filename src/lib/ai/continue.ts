/**
 * Ask a provider for the next assistant turn of an existing example.
 *
 * The chat cache is deliberately bypassed: regenerating a reply to try again is
 * the normal use here, and a cached hit would make the button appear broken.
 */
import type { ChatMessage, ChatResult, Message, ProviderConfig } from '@/engine/types';
import { adapterChatFn } from './runner';

export interface ContinueOptions {
  config: ProviderConfig;
  model: string;
  messages: Message[];
  /** Prepended as a system turn; used to steer tone (e.g. drop caveats). */
  systemInstruction?: string;
  maxTokens?: number;
  temperature?: number;
}

export interface ContinuedTurn {
  content: string;
  reasoning?: string;
}

/**
 * Conversation up to the first empty turn, in provider shape.
 * Tool and developer turns have no chat-completions equivalent here, so they
 * are dropped rather than sent as an invalid role.
 */
export function toChatMessages(messages: Message[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const message of messages) {
    const content = message.content.trim();
    if (content.length === 0) continue;
    if (message.role === 'tool') continue;
    const role: ChatMessage['role'] =
      message.role === 'system' || message.role === 'developer' ? 'system' : message.role;
    out.push({ role, content: message.content });
  }
  return out;
}

export async function generateAssistantTurn(opts: ContinueOptions): Promise<ContinuedTurn> {
  const instruction = opts.systemInstruction?.trim();
  const messages: ChatMessage[] = [
    ...(instruction !== undefined && instruction.length > 0
      ? [{ role: 'system' as const, content: instruction }]
      : []),
    ...toChatMessages(opts.messages),
  ];
  const result: ChatResult = await adapterChatFn(opts.config, {
    model: opts.model,
    messages,
    ...(opts.temperature !== undefined && { temperature: opts.temperature }),
    maxTokens: opts.maxTokens ?? 3072,
  });
  return {
    content: result.content ?? '',
    ...(result.reasoning !== undefined && result.reasoning.length > 0
      ? { reasoning: result.reasoning }
      : {}),
  };
}

/**
 * Append the generated turn, filling a blank trailing assistant message rather
 * than leaving an empty turn above the reply.
 */
export function appendAssistantTurn(messages: Message[], turn: ContinuedTurn): Message[] {
  const next = [...messages];
  const assistant: Message = {
    role: 'assistant',
    content: turn.content,
    ...(turn.reasoning !== undefined && { reasoning: turn.reasoning }),
  };
  const last = next[next.length - 1];
  if (last?.role === 'assistant' && last.content.trim().length === 0) {
    next[next.length - 1] = assistant;
  } else {
    next.push(assistant);
  }
  return next;
}

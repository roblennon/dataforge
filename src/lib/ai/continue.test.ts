import { describe, expect, it } from 'vitest';
import { appendAssistantTurn, toChatMessages } from '@/lib/ai/continue';
import type { Message } from '@/engine/types';

describe('toChatMessages', () => {
  it('keeps the conversation and maps developer turns to system', () => {
    const messages: Message[] = [
      { role: 'system', content: 'Be terse.' },
      { role: 'developer', content: 'No preamble.' },
      { role: 'user', content: 'Walk me through it.' },
    ];
    expect(toChatMessages(messages)).toEqual([
      { role: 'system', content: 'Be terse.' },
      { role: 'system', content: 'No preamble.' },
      { role: 'user', content: 'Walk me through it.' },
    ]);
  });

  it('drops empty turns and tool messages', () => {
    const messages: Message[] = [
      { role: 'user', content: 'Question' },
      { role: 'assistant', content: '   ' },
      { role: 'tool', content: '{"ok":true}', toolCallId: 'call_1' },
    ];
    expect(toChatMessages(messages)).toEqual([{ role: 'user', content: 'Question' }]);
  });
});

describe('appendAssistantTurn', () => {
  it('appends after the last user turn', () => {
    const messages: Message[] = [{ role: 'user', content: 'Q' }];
    const next = appendAssistantTurn(messages, { content: 'A' });
    expect(next).toEqual([
      { role: 'user', content: 'Q' },
      { role: 'assistant', content: 'A' },
    ]);
    expect(messages).toHaveLength(1); // input untouched
  });

  it('fills a blank trailing assistant turn instead of stacking one', () => {
    const messages: Message[] = [
      { role: 'user', content: 'Q' },
      { role: 'assistant', content: '' },
    ];
    const next = appendAssistantTurn(messages, { content: 'A' });
    expect(next).toHaveLength(2);
    expect(next[1]).toEqual({ role: 'assistant', content: 'A' });
  });

  it('carries a reasoning trace onto the turn', () => {
    const next = appendAssistantTurn([{ role: 'user', content: 'Q' }], {
      content: 'A',
      reasoning: 'because',
    });
    expect(next[1]).toEqual({ role: 'assistant', content: 'A', reasoning: 'because' });
  });
});

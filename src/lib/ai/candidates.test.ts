import { describe, expect, it } from 'vitest';
import { createExample } from '@/engine/types';
import { readCandidates, withReply, type Candidate } from '@/lib/ai/candidates';

const base = createExample({
  projectId: 'p1',
  messages: [{ role: 'user', content: 'Q' }],
});

function candidate(over: Partial<Candidate> = {}): Candidate {
  return {
    id: 'c1',
    providerId: 'local',
    model: 'model-a',
    instruction: null,
    content: 'A',
    createdAt: 1,
    ...over,
  };
}

describe('readCandidates', () => {
  it('returns nothing when the example has no candidates', () => {
    expect(readCandidates(base)).toEqual([]);
    expect(readCandidates(undefined)).toEqual([]);
  });

  it('reads a stored list', () => {
    const example = { ...base, meta: { candidates: [candidate()] } };
    expect(readCandidates(example)).toHaveLength(1);
    expect(readCandidates(example)[0].model).toBe('model-a');
  });

  it('discards malformed entries instead of throwing', () => {
    const example = {
      ...base,
      meta: { candidates: [candidate(), { id: 'x' }, null, 'nope'] },
    };
    expect(readCandidates(example)).toHaveLength(1);
  });

  it('ignores a non-array value', () => {
    expect(readCandidates({ ...base, meta: { candidates: { id: 'c1' } } })).toEqual([]);
  });
});

describe('withReply', () => {
  it('appends when there is no assistant turn', () => {
    const next = withReply(base.messages, candidate({ content: 'A' }));
    expect(next).toHaveLength(2);
    expect(next[1]).toEqual({ role: 'assistant', content: 'A' });
  });

  it('replaces an existing assistant turn rather than stacking', () => {
    const messages = [
      { role: 'user' as const, content: 'Q' },
      { role: 'assistant' as const, content: 'old' },
    ];
    const next = withReply(messages, candidate({ content: 'new' }));
    expect(next).toHaveLength(2);
    expect(next[1].content).toBe('new');
  });

  it('carries reasoning when the candidate has it', () => {
    const next = withReply(base.messages, candidate({ reasoning: 'why' }));
    expect(next[1].reasoning).toBe('why');
  });
});

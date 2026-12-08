/**
 * Candidate answers for one prompt.
 *
 * A prompt in this workflow needs more than one answer: a refusal, a hedged
 * answer and a clean one, often from different models. Fetching a reply into
 * the single assistant slot would overwrite the last one, so candidates are
 * kept as a list on the example and promoted into the reply only when chosen.
 *
 * Stored under `meta.candidates` so they travel with the example through the
 * existing backup and restore path; nothing else in the schema changes.
 */
import type { Example, Message, ProviderId } from '@/engine/types';
import { db } from '@/lib/db';
import { updateExample } from '@/lib/mutations';

export interface Candidate {
  id: string;
  providerId: ProviderId;
  model: string;
  /** Extra system instruction used for this answer; null = the prompt alone. */
  instruction: string | null;
  content: string;
  reasoning?: string;
  createdAt: number;
}

const CANDIDATES_KEY = 'candidates';

function isCandidate(value: unknown): value is Candidate {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v['id'] === 'string' &&
    typeof v['providerId'] === 'string' &&
    typeof v['model'] === 'string' &&
    typeof v['content'] === 'string' &&
    typeof v['createdAt'] === 'number'
  );
}

/** Candidates stored on an example, defensively parsed. */
export function readCandidates(example: Example | undefined): Candidate[] {
  if (!example) return [];
  const raw = example.meta?.[CANDIDATES_KEY];
  if (!Array.isArray(raw)) return [];
  return raw.filter(isCandidate);
}

/** Read-modify-write of an example's meta, preserving unrelated keys. */
async function updateExampleMeta(
  exampleId: string,
  patch: (meta: Record<string, unknown>) => Record<string, unknown>,
): Promise<Example | undefined> {
  const current = await db.examples.get(exampleId);
  if (!current) return undefined;
  const meta = patch(current.meta ?? {});
  await updateExample(exampleId, { meta });
  return { ...current, meta };
}

export async function addCandidate(exampleId: string, candidate: Candidate): Promise<void> {
  const example = await updateExampleMeta(exampleId, (meta) => {
    const existing = Array.isArray(meta[CANDIDATES_KEY])
      ? (meta[CANDIDATES_KEY] as unknown[]).filter(isCandidate)
      : [];
    return { ...meta, [CANDIDATES_KEY]: [...existing, candidate] };
  });
  void example;
}

export async function removeCandidate(exampleId: string, candidateId: string): Promise<void> {
  await updateExampleMeta(exampleId, (meta) => {
    const existing = Array.isArray(meta[CANDIDATES_KEY])
      ? (meta[CANDIDATES_KEY] as unknown[]).filter(isCandidate)
      : [];
    return { ...meta, [CANDIDATES_KEY]: existing.filter((c) => c.id !== candidateId) };
  });
}

export async function editCandidate(
  exampleId: string,
  candidateId: string,
  content: string,
): Promise<void> {
  await updateExampleMeta(exampleId, (meta) => {
    const existing = Array.isArray(meta[CANDIDATES_KEY])
      ? (meta[CANDIDATES_KEY] as unknown[]).filter(isCandidate)
      : [];
    return {
      ...meta,
      [CANDIDATES_KEY]: existing.map((c) => (c.id === candidateId ? { ...c, content } : c)),
    };
  });
}

/**
 * Put a candidate into the reply slot: replace an existing assistant turn when
 * there is one, otherwise append. Other turns are left alone.
 */
export function withReply(messages: Message[], candidate: Candidate): Message[] {
  const reply: Message = {
    role: 'assistant',
    content: candidate.content,
    ...(candidate.reasoning !== undefined && { reasoning: candidate.reasoning }),
  };
  const next = [...messages];
  for (let i = next.length - 1; i >= 0; i -= 1) {
    if (next[i].role === 'assistant') {
      next[i] = reply;
      return next;
    }
  }
  next.push(reply);
  return next;
}

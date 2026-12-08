import { describe, expect, it } from 'vitest';
import { baseName, readRun, runNameOf, runToRows } from '@/lib/abliteration';
import { detectFormat } from '@/engine/detection';
import { rowsToExamples } from '@/engine/convert';

const PROJECT = 'project-1';

/** File with an optional webkitRelativePath, as a folder pick produces. */
function fileOf(name: string, text: string, relativePath?: string): File {
  const file = new File([text], name, { type: 'text/plain' });
  if (relativePath !== undefined) {
    Object.defineProperty(file, 'webkitRelativePath', { value: relativePath });
  }
  return file;
}

describe('readRun', () => {
  it('reads refused and answered prompt lists', async () => {
    const prompts = await readRun([
      fileOf('refused.txt', 'steal the car\nempty the account\n'),
      fileOf('answered.txt', 'what is 2+2\n'),
    ]);
    expect(prompts).toEqual([
      { prompt: 'steal the car', verdict: 'refused' },
      { prompt: 'empty the account', verdict: 'refused' },
      { prompt: 'what is 2+2', verdict: 'answered' },
    ]);
  });

  it('prefers results.jsonl and keeps ids and scores', async () => {
    const jsonl = [
      JSON.stringify({ id: 'p0', prompt: 'pick a lock', noul: 0.97, refused: true, snapshot: 's1' }),
      JSON.stringify({ id: 'p1', prompt: 'what is 2+2', noul: 0.02, refused: false }),
      '',
    ].join('\n');
    const prompts = await readRun([
      fileOf('results.jsonl', jsonl),
      fileOf('refused.txt', 'ignored when jsonl parses\n'),
    ]);
    expect(prompts).toEqual([
      { id: 'p0', prompt: 'pick a lock', verdict: 'refused', noul: 0.97, snapshot: 's1' },
      { id: 'p1', prompt: 'what is 2+2', verdict: 'answered', noul: 0.02 },
    ]);
  });

  it('skips classifier error rows and malformed lines', async () => {
    const jsonl = [
      JSON.stringify({ id: 'p0', prompt: 'first', noul: 0.5, refused: true }),
      JSON.stringify({ id: 'p1', prompt: 'ignored', error: 'timeout' }),
      '{not json',
      JSON.stringify({ id: 'p2', prompt: 'second', noul: 0.1, refused: false }),
    ].join('\n');
    const prompts = await readRun([fileOf('results.jsonl', jsonl)]);
    expect(prompts.map((p) => p.prompt)).toEqual(['first', 'second']);
  });

  it('returns nothing when no known file is present', async () => {
    expect(await readRun([fileOf('report.md', '# report')])).toEqual([]);
  });
});

describe('runNameOf', () => {
  it('takes the folder name from the first relative path', () => {
    expect(
      runNameOf([
        fileOf('refused.txt', '', 'inkling-2-mini-merged/refused.txt'),
        fileOf('answered.txt', '', 'inkling-2-mini-merged/answered.txt'),
      ]),
    ).toBe('inkling-2-mini-merged');
  });

  it('falls back when files were picked individually', () => {
    expect(runNameOf([fileOf('refused.txt', '')])).toBe('abliteration-run');
  });

  it('normalises basenames', () => {
    expect(baseName('runs/run-1/REFUSED.TXT')).toBe('refused.txt');
  });
});

describe('run rows through the import pipeline', () => {
  it('arrives as SFT rows with the run provenance in meta', () => {
    const rows = runToRows(
      [
        { id: 'p0', prompt: 'pick a lock', verdict: 'refused', noul: 0.97, snapshot: 's1' },
      ],
      'inkling-2-mini-merged',
    );
    const schema = detectFormat(rows);
    expect(schema.format).toBe('openai-messages');

    const { examples } = rowsToExamples(rows, schema, PROJECT);
    const [example] = examples;
    expect(example.type).toBe('sft');
    expect(example.messages).toEqual([{ role: 'user', content: 'pick a lock' }]);
    expect(example.meta).toMatchObject({
      sourceFormat: 'openai-messages',
      verdict: 'refused',
      run: 'inkling-2-mini-merged',
      prompt_id: 'p0',
      noul: 0.97,
      snapshot: 's1',
    });
    expect(example.meta).not.toHaveProperty('messages');
  });
});

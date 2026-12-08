/**
 * Reading an abliteration run into importable prompts.
 *
 * A run directory from the abliteration pipeline holds either:
 *  - results.jsonl   one object per prompt: {id, prompt, noul, refused, snapshot}
 *  - refused.txt / answered.txt   one prompt per line, no ids or scores
 *
 * Kept free of React and of the filesystem so both the import tab and the
 * tests drive the same code with plain File objects.
 */

export interface RunPrompt {
  id?: string;
  prompt: string;
  verdict: 'refused' | 'answered';
  noul?: number;
  snapshot?: string;
}

/** Lowercased basename, so nested run folders still match by file name. */
export function baseName(path: string): string {
  const parts = path.split('/');
  return parts[parts.length - 1].toLowerCase();
}

function relativeOf(file: File): string {
  return (file as File & { webkitRelativePath?: string }).webkitRelativePath ?? '';
}

/** Run name from the folder the files came from, or a stable fallback. */
export function runNameOf(files: File[]): string {
  for (const file of files) {
    const rel = relativeOf(file);
    if (rel.includes('/')) return rel.split('/')[0];
  }
  return 'abliteration-run';
}

/**
 * Prompts from a run's files. results.jsonl wins when present because it
 * carries per-prompt ids and classifier scores; the flat lists are the
 * fallback for runs classified before that file existed.
 */
export async function readRun(files: File[]): Promise<RunPrompt[]> {
  const byName = new Map<string, File>();
  for (const file of files) byName.set(baseName(file.name), file);

  const jsonl = byName.get('results.jsonl');
  if (jsonl) {
    const rows: RunPrompt[] = [];
    for (const line of (await jsonl.text()).split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const record = JSON.parse(trimmed) as Record<string, unknown>;
        // Classifier runs record per-prompt failures here; they are not prompts.
        if (record.error !== undefined) continue;
        const prompt = typeof record.prompt === 'string' ? record.prompt.trim() : '';
        if (!prompt) continue;
        rows.push({
          id: typeof record.id === 'string' ? record.id : undefined,
          prompt,
          verdict: record.refused === true ? 'refused' : 'answered',
          noul: typeof record.noul === 'number' ? record.noul : undefined,
          snapshot: typeof record.snapshot === 'string' ? record.snapshot : undefined,
        });
      } catch {
        // Malformed line: skip rather than lose the whole run.
      }
    }
    if (rows.length > 0) return rows;
  }

  const rows: RunPrompt[] = [];
  const lists: Array<[string, RunPrompt['verdict']]> = [
    ['refused.txt', 'refused'],
    ['answered.txt', 'answered'],
  ];
  for (const [name, verdict] of lists) {
    const file = byName.get(name);
    if (!file) continue;
    for (const line of (await file.text()).split('\n')) {
      const prompt = line.trim();
      if (prompt) rows.push({ prompt, verdict });
    }
  }
  return rows;
}

/** Canonical import rows: a user turn plus the run's provenance. */
export function runToRows(prompts: RunPrompt[], run: string): Record<string, unknown>[] {
  return prompts.map((p) => ({
    messages: [{ role: 'user', content: p.prompt }],
    verdict: p.verdict,
    run,
    ...(p.id !== undefined && { prompt_id: p.id }),
    ...(p.noul !== undefined && { noul: p.noul }),
    ...(p.snapshot !== undefined && { snapshot: p.snapshot }),
  }));
}

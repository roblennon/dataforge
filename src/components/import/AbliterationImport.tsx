/**
 * Abliteration run tab — import a refusal-classification run as SFT prompts.
 *
 * The parsing lives in lib/abliteration so it can be tested without React.
 * Rows are emitted in the canonical messages shape, so the standard detect +
 * convert pipeline handles them and every extra field (verdict, noul,
 * prompt_id, run) survives into `meta` via provenanceMeta.
 */
import { useRef, useState } from 'react';
import { toast } from 'sonner';
import { Files, FolderOpen } from 'lucide-react';
import type { ImportResult } from '@/engine/types';
import { readRun, runNameOf, runToRows, type RunPrompt } from '@/lib/abliteration';
import { getEngineWorker } from '@/lib/workerClient';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Controls';
import { ImportPreview } from './ImportPreview';

export function AbliterationImport({ projectId }: { projectId: string }) {
  const folderRef = useRef<HTMLInputElement>(null);
  const filesRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<{ run: string; prompts: RunPrompt[] } | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);

  async function handleFiles(fileList: FileList | null) {
    if (!fileList || fileList.length === 0) return;
    setBusy(true);
    setResult(null);
    try {
      const files = Array.from(fileList);
      const prompts = await readRun(files);
      if (prompts.length === 0) {
        setPicked(null);
        toast.error('No prompts found. Expected results.jsonl, refused.txt or answered.txt.');
        return;
      }
      setPicked({ run: runNameOf(files), prompts });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    if (!picked || busy) return;
    setBusy(true);
    try {
      const rows = runToRows(picked.prompts, picked.run);
      const api = getEngineWorker();
      const schema = await api.detect(rows);
      setResult(await api.convert(rows, schema, projectId));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  const refused = picked?.prompts.filter((p) => p.verdict === 'refused').length ?? 0;
  const answered = (picked?.prompts.length ?? 0) - refused;

  return (
    <div className="flex flex-col gap-3">
      <p className="max-w-2xl text-sm text-ink-dim">
        Point at an abliteration run folder. Prompts are imported as SFT rows with a user turn
        only, tagged <code className="text-ink">refused</code> or{' '}
        <code className="text-ink">answered</code> in the row metadata, ready to generate
        answers for.
      </p>

      <input
        ref={folderRef}
        type="file"
        multiple
        aria-label="Abliteration run folder"
        className="hidden"
        {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={filesRef}
        type="file"
        multiple
        aria-label="Abliteration run files"
        className="hidden"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="solid"
          size="sm"
          disabled={busy}
          onClick={() => folderRef.current?.click()}
        >
          {busy ? <Spinner className="border-accent-ink/30 border-t-accent-ink" /> : <FolderOpen />}
          Choose run folder
        </Button>
        <Button variant="outline" size="sm" disabled={busy} onClick={() => filesRef.current?.click()}>
          <Files />
          Choose files
        </Button>
        {picked && (
          <>
            <span className="font-mono text-xs text-ink-dim">
              {picked.run} · {refused} refused · {answered} answered
            </span>
            <Button variant="solid" size="sm" disabled={busy} onClick={handlePreview}>
              Parse and preview
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                setPicked(null);
                setResult(null);
              }}
            >
              Clear
            </Button>
          </>
        )}
      </div>

      {result && <ImportPreview result={result} onDiscard={() => setResult(null)} />}
    </div>
  );
}

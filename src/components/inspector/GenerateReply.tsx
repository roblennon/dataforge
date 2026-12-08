/**
 * Generate the next assistant turn of the open example with a chosen model.
 *
 * The target (provider + model) is remembered in settings so bulk authoring is
 * pick-once, then Generate per row. The result lands in the draft, so the usual
 * Save step still applies and an unwanted reply can be reverted.
 */
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Sparkles } from 'lucide-react';
import type { Message, ProviderId } from '@/engine/types';
import { db } from '@/lib/db';
import { useProviderConfigs } from '@/lib/hooks';
import { generateAssistantTurn, appendAssistantTurn } from '@/lib/ai/continue';
import {
  ProviderModelPicker,
  type ProviderSelection,
} from '@/components/shared/ProviderModelPicker';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Controls';

const TARGET_KEY = 'reply-target';

interface SavedTarget {
  providerId: ProviderId;
  model: string;
  /**
   * The provider's default model when this was saved. If the default has since
   * changed and the saved choice was that default, follow the new one instead
   * of pinning a model id the provider may have retired.
   */
  defaultModelAtSave?: string;
}

export function GenerateReply({
  messages,
  onChange,
}: {
  messages: Message[];
  onChange: (messages: Message[]) => void;
}) {
  const configs = useProviderConfigs();
  const [selection, setSelection] = useState<ProviderSelection | null>(null);
  const [busy, setBusy] = useState(false);
  const hydrated = useRef(false);

  // Restore the last-used target once, after the provider configs load.
  useEffect(() => {
    if (hydrated.current || !configs) return;
    hydrated.current = true;
    void (async () => {
      const row = await db.settings.get(TARGET_KEY);
      const saved = row?.value as SavedTarget | undefined;
      if (!saved) return;
      const config = configs.find((c) => c.id === saved.providerId);
      if (!config) return;
      const defaultNow = config.defaultModel ?? '';
      // No marker means the record predates this tracking; treat it as "was on
      // the default" so a retired id is replaced rather than retried.
      const wasOnDefault =
        saved.defaultModelAtSave === undefined || saved.model === saved.defaultModelAtSave;
      const model = wasOnDefault && defaultNow.length > 0 ? defaultNow : saved.model;
      setSelection({ providerId: saved.providerId, model, config });
    })();
  }, [configs]);

  function rememberTarget(next: ProviderSelection | null) {
    setSelection(next);
    if (next) {
      void db.settings.put({
        key: TARGET_KEY,
        value: {
          providerId: next.providerId,
          model: next.model,
          defaultModelAtSave: next.config.defaultModel ?? '',
        } satisfies SavedTarget,
      });
    }
  }

  async function generate() {
    if (busy) return;
    if (!selection) {
      toast.error('Choose a provider and model first.');
      return;
    }
    if (!messages.some((m) => m.role === 'user' && m.content.trim().length > 0)) {
      toast.error('Add a user turn before generating a reply.');
      return;
    }
    setBusy(true);
    try {
      const turn = await generateAssistantTurn({
        config: selection.config,
        model: selection.model,
        messages,
      });
      if (turn.content.trim().length === 0) {
        toast.warning('The model returned an empty reply.');
        return;
      }
      onChange(appendAssistantTurn(messages, turn));
      toast.success(`Reply generated with ${selection.model}.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-3 border-t border-hairline pt-3">
      <div className="tech-label mb-2">Generate next reply</div>
      <ProviderModelPicker value={selection} onChange={rememberTarget} />
      <div className="mt-2 flex items-center gap-2">
        <Button size="sm" variant="solid" disabled={busy || !selection} onClick={() => void generate()}>
          {busy ? <Spinner className="border-accent-ink/30 border-t-accent-ink" /> : <Sparkles />}
          {busy ? 'Generating…' : 'Generate reply'}
        </Button>
        <span className="text-[11px] text-ink-faint">
          Appends an assistant turn; review, then Save.
        </span>
      </div>
    </section>
  );
}

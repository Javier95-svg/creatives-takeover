import { useEffect, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { loadPmfLab } from '@/lib/pmfLab';
import type { HandoverInput } from '@/lib/pmfHandover';
import { listPrebuildContexts } from '@/lib/prebuildContext';

/**
 * The interviews behind an idea, for other tools: one evidence case when it is
 * known, otherwise the newest tested case of the project. Null until there are
 * conversations, so nothing is shown to founders who have not started.
 */
export function usePmfHandover({ contextId, projectId, enabled = true }: { contextId?: string | null; projectId?: string | null; enabled?: boolean }) {
  const { user } = useAuth();
  const userId = user?.id;
  const [data, setData] = useState<(HandoverInput & { contextId: string }) | null>(null);
  useEffect(() => {
    setData(null);
    if (!userId || !enabled) return;
    let active = true;
    void (async () => {
      const ids = contextId ? [contextId] : (await listPrebuildContexts(userId, projectId)).slice(0, 5).map((context) => context.id);
      for (const id of ids) {
        const lab = await loadPmfLab(userId, id);
        if (!active) return;
        if (lab.setup && lab.conversations.length) { setData({ contextId: id, setup: lab.setup, conversations: lab.conversations, items: lab.items }); return; }
      }
    })().catch((error) => console.warn('PMF Lab evidence could not load:', error));
    return () => { active = false; };
  }, [contextId, enabled, projectId, userId]);
  return data;
}

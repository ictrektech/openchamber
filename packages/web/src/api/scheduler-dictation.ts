import { z } from 'zod';
import type { SchedulerDictation } from '@openchamber/ui/lib/api/types';
import { runtimeFetch } from '@openchamber/ui/lib/runtime-fetch';
import { getSafeStorage } from '@openchamber/ui/stores/utils/safeStorage';

const selectionKey = 'vos.dictation.schedulerSelection';
const modelPrefix = 'model:';

export const schedulerDictation: SchedulerDictation = {
  readSelection() {
    const stored = getSafeStorage().getItem(selectionKey);
    if (stored === 'configured') return null;
    return stored?.startsWith(modelPrefix) ? { model: stored.slice(modelPrefix.length) } : {};
  },
  saveSelection(choice) {
    if (choice === null) getSafeStorage().setItem(selectionKey, 'configured');
    else if (choice.model) getSafeStorage().setItem(selectionKey, modelPrefix + choice.model);
    else getSafeStorage().removeItem(selectionKey);
  },
  async listModels(signal) {
    const response = await runtimeFetch('/api/dictation/status', { query: { provider: 'v-scheduler' }, signal });
    if (!response.ok) throw new Error('V-Scheduler ASR discovery failed');
    const payload = z.object({ models: z.array(z.object({ id: z.string(), name: z.string() })) })
      .parse(await response.json());
    return payload.models;
  },
};

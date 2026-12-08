import { z } from 'zod';
import { getRuntimeUrlResolver } from '@openchamber/ui/lib/runtime-url';
import type { ConversationOperationsAccess, DirectoryPermissionRequest, PermissionsAPI, StartAccessingResult } from '@openchamber/ui/lib/api/types';

export const createWebPermissionsAPI = (): PermissionsAPI => ({
  async requestDirectoryAccess(request: DirectoryPermissionRequest) {
    return { success: true, path: request.path };
  },
  async startAccessingDirectory(path: string): Promise<StartAccessingResult> {
    void path;
    return { success: true };
  },
  async stopAccessingDirectory(path: string): Promise<StartAccessingResult> {
    void path;
    return { success: true };
  },
});

const requestVosAccess = async (sessionId: string, enabled?: boolean) => {
  const path = getRuntimeUrlResolver().api('/vos-ops/host-mode', { sessionId });
  const url = new URL(path, window.location.origin);
  if (!window.__OPENCHAMBER_VOS_BASE__ || url.origin !== window.location.origin ||
    !url.pathname.startsWith(window.__OPENCHAMBER_VOS_BASE__ + 'runtime/')) {
    throw new Error('Invalid VOS operations URL');
  }
  const headers = new Headers({ 'x-vh-ops': '1' });
  if (enabled !== undefined) headers.set('content-type', 'application/json');
  const response = await fetch(url, {
    method: enabled === undefined ? 'GET' : 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
    body: enabled === undefined ? undefined : JSON.stringify({ enabled }),
  });
  if (enabled === undefined && (response.status === 401 || response.status === 403)) {
    return { available: false } as const;
  }
  if (!response.ok) throw new Error('VOS operations access request failed');
  return z.object({ available: z.literal(true), enabled: z.boolean() }).parse(await response.json());
};

export const vosConversationOperations: ConversationOperationsAccess = {
  read: requestVosAccess,
  async setEnabled(sessionId, enabled) {
    const mode = await requestVosAccess(sessionId, enabled);
    if (!mode.available) throw new Error('VOS operations access denied');
    return mode.enabled;
  },
};

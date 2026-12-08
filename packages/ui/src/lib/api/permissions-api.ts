export interface DirectoryPermissionRequest {
  path: string;
}

interface DirectoryPermissionResult {
  success: boolean;
  path?: string;
  error?: string;
}

export interface StartAccessingResult {
  success: boolean;
  error?: string;
}

export interface ConversationOperationsAccess {
  read(sessionId: string): Promise<{ available: false } | { available: true; enabled: boolean }>;
  setEnabled(sessionId: string, enabled: boolean): Promise<boolean>;
}

export interface PermissionsAPI {
  conversationOperations?: ConversationOperationsAccess;
  requestDirectoryAccess(request: DirectoryPermissionRequest): Promise<DirectoryPermissionResult>;
  startAccessingDirectory(path: string): Promise<StartAccessingResult>;
  stopAccessingDirectory(path: string): Promise<StartAccessingResult>;
}

export interface SchedulerDictation {
  readSelection(): { model?: string } | null;
  saveSelection(selection: { model?: string } | null): void;
  listModels(signal: AbortSignal): Promise<Array<{ id: string; name: string }>>;
}

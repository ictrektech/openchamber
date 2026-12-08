import { VosOpsConfirmation, vosOpsEn, vosOpsZh } from '../../../ictrek.app/frontend/VosOpsSection';
import { useSessionUIStore } from '@openchamber/ui/sync/session-ui-store';
import { useI18nStore } from '@openchamber/ui/lib/i18n/store';

export function ConversationOperations() {
  const sessionId = useSessionUIStore(state => state.currentSessionId);
  const locale = useI18nStore(state => state.locale);
  const messages = locale.startsWith('zh') ? vosOpsZh : vosOpsEn;
  return <VosOpsConfirmation t={key => messages[key]} sessionId={sessionId ?? null} />;
}

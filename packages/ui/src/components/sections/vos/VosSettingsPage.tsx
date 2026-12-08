import { SettingsPageLayout } from '@/components/sections/shared/SettingsPageLayout';
import { useOptionalThemeSystem } from '@/contexts/useThemeSystem';
import { useI18n } from '@/lib/i18n';
import { settingsPageTitleKey } from '@/lib/settings/pageTitle';

const paths = {
  'im-bot': 'bots',
  'vos-guide': 'help',
  'vos-api-operations': 'api-operations',
  'vos-diagnostics': 'diagnostics',
} as const;

export function VosSettingsPage({ page }: { page: keyof typeof paths }) {
  const { t, locale } = useI18n();
  const title = t(settingsPageTitleKey(page));
  const theme = useOptionalThemeSystem()?.currentTheme.metadata.variant ?? 'light';
  const language = locale.startsWith('zh') ? 'zh-CN' : 'en';
  const base = window.__OPENCHAMBER_VOS_BASE__;
  if (!base) return null;

  return (
    <SettingsPageLayout title={title} fillHeight className="min-h-0">
      <iframe
        key={page}
        title={title}
        src={`${base}_vos/${paths[page]}?embedded=1&lang=${language}&theme=${theme}`}
        className="min-h-0 w-full flex-1 border-0"
      />
    </SettingsPageLayout>
  );
}

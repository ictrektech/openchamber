import { SettingsStackedField, SETTINGS_SELECT_ROW_TRIGGER_CLASS } from '@/components/sections/shared/SettingsSection';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { useSchedulerDictationSettings } from '@/hooks/useSchedulerDictationSettings';
import { useI18n } from '@/lib/i18n';
import { VOICE_TEXT_INPUT_CLASS } from './CompatibleVoiceField';

export function DictationLanguageField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
    const { t } = useI18n();
    return <SettingsStackedField
        label={t('settings.voice.page.field.language')}
        info={t('settings.voice.page.field.sttLanguageHint')}
        controlClassName="max-w-[8rem]"
    >
        <input type="text" value={value} onChange={(event) => onChange(event.target.value)}
            placeholder="auto" className={VOICE_TEXT_INPUT_CLASS} />
    </SettingsStackedField>;
}

export function SchedulerDictationField({ settings }: {
    settings: NonNullable<ReturnType<typeof useSchedulerDictationSettings>>;
}) {
    const { t } = useI18n();
    const { choice, models, catalog, save } = settings;
    const selected = choice === null ? 'configured' : choice.model ? `model:${choice.model}` : 'auto';
    const description = catalog === 'error' ? t('settings.voice.scheduler.loadFailed')
        : catalog === 'ready' && !models.length ? t('settings.voice.scheduler.empty') : undefined;
    return <SettingsStackedField label="V-Scheduler ASR" description={description}>
        <Select value={selected} onValueChange={(value) => {
            const next = value === 'configured' ? null : value === 'auto' ? {} : { model: value.slice('model:'.length) };
            save(next);
        }}>
            <SelectTrigger className={SETTINGS_SELECT_ROW_TRIGGER_CLASS} aria-label="V-Scheduler ASR">
                <SelectValue />
            </SelectTrigger>
            <SelectContent>
                <SelectItem value="auto">{t('settings.voice.scheduler.auto')}</SelectItem>
                {models.map(({ id, name }) => <SelectItem key={id} value={`model:${id}`}>{name}</SelectItem>)}
                {choice?.model && !models.some(({ id }) => id === choice.model) &&
                    <SelectItem value={`model:${choice.model}`}>{choice.model}</SelectItem>}
                <SelectItem value="configured">{t('settings.voice.scheduler.configured')}</SelectItem>
            </SelectContent>
        </Select>
    </SettingsStackedField>;
}

import { useState } from 'react';
import { useI18n } from '@/lib/i18n';
import { readVosLocale, writeVosLocale } from '@/lib/i18n/runtime';
import { useI18nStore } from '@/lib/i18n/store';
import { saveAppearanceLocale } from '@/lib/settings/appearanceLocale';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SETTINGS_SELECT_TRIGGER_CLASS } from '@/components/sections/shared/SettingsSection';

export function AppearanceLanguageField() {
    const { locale, locales, label, t } = useI18n();
    const [vosLocale, setVosLocale] = useState(readVosLocale);
    const followVosLabel = locale.startsWith('zh') ? '跟随 VOS' : 'Follow VOS';
    const handleLocaleChange = (value: string) => {
        if (vosLocale && value === 'follow-vos') {
            writeVosLocale('follow-vos');
            setVosLocale('follow-vos');
            useI18nStore.getState().restoreLocale();
            return;
        }
        const next = locales.find(candidate => candidate === value);
        if (!next) return;
        if (vosLocale) {
            writeVosLocale(next);
            setVosLocale(next);
        }
        void saveAppearanceLocale(next);
    };
    return (
        <Select value={vosLocale ?? locale} onValueChange={handleLocaleChange}>
            <SelectTrigger aria-label={t('settings.appearance.language.select')} className={SETTINGS_SELECT_TRIGGER_CLASS}>
                <SelectValue>{vosLocale === 'follow-vos' ? followVosLabel : label(locale)}</SelectValue>
            </SelectTrigger>
            <SelectContent>
                {vosLocale && <SelectItem value="follow-vos">{followVosLabel}</SelectItem>}
                {locales.map(availableLocale => (
                    <SelectItem key={availableLocale} value={availableLocale}>{label(availableLocale)}</SelectItem>
                ))}
            </SelectContent>
        </Select>
    );
}

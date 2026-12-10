import React from 'react';

import { Icon } from '@/components/icon/Icon';
import type { IconName } from '@/components/icon/icons';
import { useConfirmDialog } from '@/components/ui/confirm-dialog';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui';
import { useRuntimeAPIs } from '@/hooks/useRuntimeAPIs';
import type { ConversationOperationsAccess } from '@/lib/api/types';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { PermissionMode } from '@/stores/utils/permissionAutoAccept';
import { TooltipLabelWithShortcut } from '@/components/ui/action-toolbar';
import { formatShortcutForDisplay, getEffectiveShortcutCombo } from '@/lib/shortcuts';
import { useSessionUIStore } from '@/sync/session-ui-store';
import { useUIStore } from '@/stores/useUIStore';
import { permissionModesLockLabelKey, type PermissionModesLock } from '@/stores/usePermissionHookStore';

type PermissionAutoAcceptButtonProps = {
    sessionId: string | null;
    footerIconButtonClass: string;
    iconSizeClass: string;
    isInteractive: boolean;
    permissionMode: PermissionMode;
    modesLock?: PermissionModesLock | null;
    handlePermissionModeCycle: () => void;
    withTooltip?: boolean;
};

const MODE_ICON = {
    ask: { icon: 'shield-user', color: undefined },
    safety: { icon: 'shield-star', color: 'var(--status-success)' },
    auto: { icon: 'shield-check', color: 'var(--status-info)' },
} satisfies Record<PermissionMode, { icon: IconName; color: string | undefined }>;

export const PermissionAutoAcceptButton = React.memo(function PermissionAutoAcceptButton(props: PermissionAutoAcceptButtonProps) {
    const operations = useRuntimeAPIs().permissions?.conversationOperations;
    const activeSessionId = useSessionUIStore((state) => state.currentSessionId);
    if (props.sessionId && props.sessionId === activeSessionId && operations) {
        return <ConversationPermissionMenu key={props.sessionId} {...props}
            sessionId={props.sessionId} operations={operations} />;
    }
    return <PermissionModeButton {...props} />;
});

function PermissionModeButton(props: PermissionAutoAcceptButtonProps) {
    const { t } = useI18n();
    const shortcutOverrides = useUIStore((state) => state.shortcutOverrides);
    const {
        footerIconButtonClass,
        iconSizeClass,
        isInteractive,
        permissionMode,
        modesLock = null,
        handlePermissionModeCycle,
        withTooltip = false,
    } = props;

    const label = modesLock
        ? t(permissionModesLockLabelKey(modesLock))
        : permissionMode === 'safety'
        ? t('chat.chatInput.permissionMode.safety')
        : permissionMode === 'auto'
            ? t('chat.chatInput.permissionMode.auto')
            : t('chat.chatInput.permissionMode.ask');
    const { icon, color } = MODE_ICON[permissionMode];

    const button = (
        <button
            type="button"
            onClick={handlePermissionModeCycle}
            className={cn(
                footerIconButtonClass,
                'rounded-md hover:bg-transparent',
                (!isInteractive || Boolean(modesLock)) && 'opacity-30',
            )}
            onMouseDown={(event) => {
                event.preventDefault();
            }}
            onPointerDownCapture={(event) => {
                if (event.pointerType === 'touch') {
                    event.preventDefault();
                    event.stopPropagation();
                }
            }}
            aria-label={label}
            {...(withTooltip ? {} : { title: label })}
        >
            <Icon name={icon} className={cn(iconSizeClass)} style={color ? { color } : undefined} />
        </button>
    );

    if (!withTooltip) {
        return button;
    }

    return (
        <Tooltip>
            <TooltipTrigger asChild>
                {button}
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={8}>
                <TooltipLabelWithShortcut label={label} shortcut={formatShortcutForDisplay(getEffectiveShortcutCombo('toggle_permission_auto_accept', shortcutOverrides), '')} />
            </TooltipContent>
        </Tooltip>
    );
}

function ConversationPermissionMenu({
    sessionId, operations, ...props
}: Omit<PermissionAutoAcceptButtonProps, 'sessionId'> & {
    sessionId: string;
    operations: ConversationOperationsAccess;
}) {
    const { t } = useI18n();
    const { confirm, dialog } = useConfirmDialog();
    const [enabled, setEnabled] = React.useState<boolean>();
    const [saving, setSaving] = React.useState(false);

    const refreshAccess = async () => {
        try {
            const access = await operations.read(sessionId);
            setEnabled(access.available ? access.enabled : undefined);
        } catch {
            setEnabled(undefined);
        }
    };

    const toggleOperations = async (next: boolean) => {
        if (next && !await confirm({
            title: t('chat.chatInput.vosOperations.label'),
            message: t('chat.chatInput.vosOperations.description'),
            action: t('chat.chatInput.vosOperations.enable'),
        })) return;
        setSaving(true);
        try {
            setEnabled(await operations.setEnabled(sessionId, next));
        } catch {
            toast.error(t('chat.chatInput.vosOperations.failed'));
        } finally {
            setSaving(false);
        }
    };

    const mode = MODE_ICON[props.permissionMode];
    const icon = enabled ? 'shield-check' : mode.icon;
    const color = enabled ? 'var(--status-success)' : mode.color;
    return <>
        <DropdownMenu onOpenChange={(open) => { if (open && !saving) void refreshAccess(); }}>
            <DropdownMenuTrigger className={cn(props.footerIconButtonClass, 'rounded-md hover:bg-transparent')}
                aria-label={t(enabled ? 'chat.chatInput.vosOperations.active' : 'chat.chatInput.vosOperations.menu')}
                title={t(enabled ? 'chat.chatInput.vosOperations.active' : 'chat.chatInput.vosOperations.menu')}>
                <Icon name={icon} className={props.iconSizeClass} style={color ? { color } : undefined} />
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" align="start">
                <DropdownMenuItem disabled={!props.isInteractive} onSelect={props.handlePermissionModeCycle}>
                    <Icon name={mode.icon} />
                    {t(`chat.chatInput.permissionMode.${props.permissionMode}`)}
                </DropdownMenuItem>
                {enabled !== undefined && <DropdownMenuCheckboxItem checked={enabled} closeOnClick disabled={saving}
                    onCheckedChange={(checked) => void toggleOperations(checked)}>
                    {t('chat.chatInput.vosOperations.label')}
                </DropdownMenuCheckboxItem>}
            </DropdownMenuContent>
        </DropdownMenu>
        {dialog}
    </>;
}

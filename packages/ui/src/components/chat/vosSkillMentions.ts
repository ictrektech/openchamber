import type { useI18n } from '@/lib/i18n';
import { reimbursementLabels } from '@/lib/i18n/messages/reimbursement.i18n';
import { matchesRankQuery } from '@/lib/search/fuzzySearch';

export type SkillMention = {
  name: string;
  label: string;
  icon: 'file' | 'book-open' | 'apps';
  aliases?: string[];
  service?: string;
};

const vosServiceMentions = [
  ['V-Office', 'VOFFICE', '文档', '文件', '辦公'],
  ['MCPHub', 'MCP'],
  ['V-Scheduler', 'scheduler', '模型', '语音', '語音'],
  ['V-Lens', 'OCR', '票据', '票據'],
  ['Image Studio', 'image-studio', '生图', '生圖'],
  ['PhotoCraft', '图片', '圖片'],
  ['Gitea', 'repository', '仓库', '倉庫'],
  ['GARM', 'runner'],
];

export function matchingVosSkillMentions(
  { locale, t }: Pick<ReturnType<typeof useI18n>, 'locale' | 't'>,
  normalizedSearchQuery: string,
): SkillMention[] {
  const mentions: SkillMention[] = [
    { name: 'reimbursement', label: reimbursementLabels[locale], icon: 'file', aliases: ['expense report', '报销', '報銷'] },
    { name: 'hybrag', label: t('chat.fileMentionAutocomplete.hybRAG'), icon: 'book-open', aliases: ['知识库', '知識庫', 'knowledge', 'weknora'] },
    { name: 'vos-platform', label: t('chat.fileMentionAutocomplete.vosApps'), icon: 'apps', aliases: ['vos', '平台'] },
    ...vosServiceMentions.map(([service, ...aliases]): SkillMention => ({
      name: 'vos-platform', label: service, icon: 'apps', aliases, service,
    })),
    { name: 'vos-platform', label: t('chat.fileMentionAutocomplete.aiAlbum'), icon: 'apps', aliases: ['album', '相册', '相簿', '相冊'], service: 'AI Album' },
  ];

  return mentions.filter(({ name, label, aliases, service }) =>
    matchesRankQuery([label, service ?? name, ...(aliases ?? [])], normalizedSearchQuery),
  );
}

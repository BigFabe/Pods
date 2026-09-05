import { useI18n } from '../../contexts/I18nContext';
import type { TranslationKey } from '../../i18n/translations';

const stageLabels: Record<string, TranslationKey> = {
    queued: 'settings.aiStageQueued', download: 'settings.aiStageDownload',
    transcribe: 'settings.aiStageTranscribe', detect: 'settings.aiStageDetect', cut: 'settings.aiStageCut',
    published: 'settings.aiStagePublished', done: 'settings.aiStageDone', failed: 'settings.aiStageFailed',
};

export default function AiJobStage({ stage }: { stage: string }) {
    const { t } = useI18n();
    const [name, progress] = stage.split(':');
    return <span>{t(stageLabels[name] || 'settings.aiStageQueued')}{progress ? ` · ${progress}` : ''}</span>;
}

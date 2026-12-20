import { useEffect, useRef, useState } from 'react';
import { ChevronRight, CircleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '../../contexts/I18nContext';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { aiAdSkippingSettingsApi } from '../../services/api';

export default function FailedEpisodeNotice() {
    const { t } = useI18n();
    const [failures, setFailures] = useState(0);
    const request = useRef<AbortController | null>(null);
    const refresh = () => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        aiAdSkippingSettingsApi.jobs(controller.signal).then(jobs => {
            if (!controller.signal.aborted) {
                setFailures(jobs.filter(job => job.kind === 'publish' && job.status === 'failed').length);
            }
        }).catch(() => { /* Keep the last known state while offline. */ });
    };
    useEffect(() => {
        refresh();
        return () => request.current?.abort();
    }, []);
    useRefreshOnFocus(refresh, { enableLiveSync: false });

    if (!failures) return null;
    return (
        <aside role="status">
            <Link className="failed-episode-notice" to="/settings#ai-jobs">
                <CircleAlert size={18} aria-hidden="true" />
                <span>{t(failures === 1 ? 'home.failed.one' : 'home.failed.many')}</span>
                <ChevronRight size={16} aria-hidden="true" />
            </Link>
        </aside>
    );
}

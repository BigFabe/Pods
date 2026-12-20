import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { aiAdSkippingSettingsApi, type AiAdJob } from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import { extractApiErrorMessage } from '../../utils/errors';
import AiJobStage from './AiJobStage';
import AiAdSkippingDebugModal from './AiAdSkippingDebugModal';
import './AiAdJobs.css';

export default function AiAdJobs() {
    const { t } = useI18n();
    const [jobs, setJobs] = useState<AiAdJob[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(true);
    const [retrying, setRetrying] = useState<number | null>(null);
    const [viewJob, setViewJob] = useState<number | null>(null);
    const { hash } = useLocation();
    const section = useRef<HTMLDivElement>(null);
    const [isOpen, setIsOpen] = useState(hash === '#ai-jobs');

    useEffect(() => {
        if (hash === '#ai-jobs' && !loading) {
            setIsOpen(true);
            section.current?.scrollIntoView({ block: 'start' });
        }
    }, [hash, loading]);

    useEffect(() => {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        const poll = async () => {
            try {
                const result = await aiAdSkippingSettingsApi.jobs(controller.signal);
                if (controller.signal.aborted) return;
                setJobs(result);
                setError(null);
            } catch (err) {
                if (controller.signal.aborted) return;
                setError(extractApiErrorMessage(err, t('settings.aiJobsLoadError')));
            }
            setLoading(false);
            timer = setTimeout(poll, 5000);
        };
        void poll();
        return () => { controller.abort(); clearTimeout(timer); };
    }, [t]);

    const retry = async (id: number) => {
        setRetrying(id);
        try {
            await aiAdSkippingSettingsApi.retryJob(id);
            setJobs(current => current.map(job => job.id === id ? { ...job, status: 'queued', stage: 'queued', error: null } : job));
            setError(null);
        } catch (err) { setError(extractApiErrorMessage(err, t('settings.aiJobsLoadError'))); }
        finally { setRetrying(null); }
    };

    return (
        <div ref={section} id="ai-jobs" className="ai-jobs-collapsible">
            <button
                type="button"
                className="ai-jobs-toggle-btn"
                onClick={() => setIsOpen(open => !open)}
                aria-expanded={isOpen}
            >
                <div className="ai-jobs-toggle-label">
                    {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    <h4>{t('settings.aiJobsTitle')}</h4>
                    {jobs.length > 0 && (
                        <span className="ai-jobs-count-badge">{jobs.length}</span>
                    )}
                </div>
            </button>

            {isOpen && (
                <div className="ai-jobs-body">
                    {error && <p className="error-message" role="alert">{error}</p>}
                    {loading ? (
                        <p className="settings-device-hint">{t('common.loading')}</p>
                    ) : !jobs.length ? (
                        <p className="settings-device-hint">{t('settings.aiJobsEmpty')}</p>
                    ) : (
                        <ul className="ai-jobs-list">
                            {jobs.map(job => (
                                <li key={job.id} className={`ai-jobs-item ai-jobs-${job.status}`}>
                                    <div className="ai-jobs-info">
                                        <small>{job.podcast_title}{job.kind === 'debug' ? ` · ${t('settings.aiDebugTitle')}` : ''}</small>
                                        <strong>{job.title}</strong>
                                        <span className="ai-jobs-stage"><AiJobStage stage={job.stage} /></span>
                                        {job.error && <p className="error-message">{job.error}</p>}
                                    </div>
                                    <div className="ai-jobs-actions">
                                        <button
                                            type="button"
                                            className="btn btn-ghost"
                                            onClick={() => setViewJob(job.id)}
                                        >
                                            {t('settings.aiJobsDetails')}
                                        </button>
                                        {job.status === 'failed' && (
                                            <button
                                                type="button"
                                                className="btn btn-secondary"
                                                disabled={retrying !== null}
                                                onClick={() => void retry(job.id)}
                                            >
                                                {t('settings.aiJobsRetry')}
                                            </button>
                                        )}
                                    </div>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>
            )}

            {viewJob && (
                <AiAdSkippingDebugModal
                    key={viewJob}
                    initialJobId={viewJob}
                    onClose={() => setViewJob(null)}
                />
            )}
        </div>
    );
}

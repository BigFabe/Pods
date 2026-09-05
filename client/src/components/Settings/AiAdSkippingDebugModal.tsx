import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
    X,
    Play,
    Loader2,
    Copy,
    Check,
    Search,
    AlertCircle,
    CheckCircle2,
    Volume2,
    Download,
    Sparkles,
    ChevronRight,
    Clock
} from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import {
    aiAdSkippingSettingsApi,
    podcastsApi,
    type AiAdSkippingDebugResult
} from '../../services/api';
import type { Episode } from '../../types/episode';
import type { PodcastSummary } from '../../types/podcast';
import {
    formatSecondsToTimestamp,
    formatExactDuration
} from '../../utils/formatting';
import { extractApiErrorMessage } from '../../utils/errors';
import { lockBodyScroll } from '../../utils/scrollLock';
import './AiAdSkippingDebugModal.css';
import AiJobStage from './AiJobStage';

export interface AiAdSkippingDebugModalProps {
    onClose: () => void;
    initialPodcastId?: number | null;
    initialEpisodeId?: number | null;
    initialEpisode?: Episode | null;
    initialJobId?: number;
}

export default function AiAdSkippingDebugModal({
    onClose,
    initialPodcastId,
    initialEpisodeId,
    initialEpisode,
    initialJobId
}: AiAdSkippingDebugModalProps) {
    const { t } = useI18n();

    const [podcasts, setPodcasts] = useState<PodcastSummary[]>([]);
    const [isLoadingPodcasts, setIsLoadingPodcasts] = useState(true);

    const [selectedPodcastId, setSelectedPodcastId] = useState<number | null>(
        initialEpisode?.podcast_id ?? initialPodcastId ?? null
    );
    const [episodes, setEpisodes] = useState<Episode[]>(
        initialEpisode ? [initialEpisode] : []
    );
    const [isLoadingEpisodes, setIsLoadingEpisodes] = useState(false);
    const [selectedEpisodeId, setSelectedEpisodeId] = useState<number | null>(
        initialEpisode?.id ?? initialEpisodeId ?? null
    );

    const [isRunningDebug, setIsRunningDebug] = useState(Boolean(initialJobId));
    const [jobId, setJobId] = useState<number | null>(initialJobId || null);
    const [jobStage, setJobStage] = useState('queued');
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [debugResult, setDebugResult] = useState<AiAdSkippingDebugResult | null>(null);
    const [debugError, setDebugError] = useState<string | null>(null);

    const [activeTranscriptTab, setActiveTranscriptTab] = useState<'timestamps' | 'plain'>('timestamps');
    const [transcriptSearch, setTranscriptSearch] = useState('');
    const [copied, setCopied] = useState(false);
    const [selectedAdIndex, setSelectedAdIndex] = useState<number | null>(null);
    const [highlightedSegmentId, setHighlightedSegmentId] = useState<number | null>(null);
    const [scrollTrigger, setScrollTrigger] = useState(0);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const transcriptScrollRef = useRef<HTMLDivElement | null>(null);

    // Track elapsed time while job is running
    useEffect(() => {
        if (!isRunningDebug) {
            setElapsedSeconds(0);
            return;
        }
        const startTime = Date.now();
        const interval = setInterval(() => {
            setElapsedSeconds(Math.floor((Date.now() - startTime) / 1000));
        }, 1000);
        return () => clearInterval(interval);
    }, [isRunningDebug]);

    const formatTimer = (totalSeconds: number): string => {
        const mins = Math.floor(totalSeconds / 60);
        const secs = totalSeconds % 60;
        return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    };

    // Prevent background scrolling while modal is open (with ref-counted unlock)
    useEffect(() => {
        return lockBodyScroll();
    }, []);

    // Only short status requests cross the proxy; closing the modal does not cancel server work.
    useEffect(() => {
        if (!jobId) {
            return;
        }
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        const poll = async () => {
            try {
                const job = await aiAdSkippingSettingsApi.job(jobId, controller.signal);
                if (controller.signal.aborted) return;
                setJobStage(job.stage);
                setDebugError(job.error);
                if (job.audio?.audioUrl) setAudioUrl(job.audio.audioUrl);
                if (job.result) setDebugResult(job.result);
                if (['failed', 'done', 'published'].includes(job.status)) {
                    setIsRunningDebug(false);
                    return;
                }
            } catch (error) {
                if (controller.signal.aborted) return;
                setDebugError(extractApiErrorMessage(error, t('settings.aiJobsLoadError')));
            }
            timer = setTimeout(poll, 2000);
        };
        void poll();
        return () => { controller.abort(); clearTimeout(timer); };
    }, [jobId, t]);

    // Close on Escape key
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);

    // Load subscribed podcasts
    useEffect(() => {
        if (initialJobId) return;
        let isMounted = true;
        const loadPodcasts = async () => {
            try {
                const response = await podcastsApi.getAll();
                if (!isMounted) return;
                setPodcasts(response.data);

                // If no initial podcast, select first available
                if (!selectedPodcastId && response.data.length > 0) {
                    setSelectedPodcastId(response.data[0].id);
                }
            } catch (err) {
                console.error('Failed to load podcasts for AI debug:', err);
            } finally {
                if (isMounted) setIsLoadingPodcasts(false);
            }
        };

        void loadPodcasts();
        return () => {
            isMounted = false;
        };
    }, []);

    // Load episodes when selected podcast changes
    useEffect(() => {
        if (!selectedPodcastId) return;

        let isMounted = true;
        const loadEpisodes = async () => {
            setIsLoadingEpisodes(true);
            try {
                const response = await podcastsApi.getEpisodes(selectedPodcastId);
                if (!isMounted) return;
                setEpisodes(response.data);

                // If currently selected episode is not in this podcast, select the latest episode
                if (!response.data.some((ep: Episode) => ep.id === selectedEpisodeId)) {
                    if (response.data.length > 0) {
                        setSelectedEpisodeId(response.data[0].id);
                    } else {
                        setSelectedEpisodeId(null);
                    }
                    setDebugResult(null);
                    setAudioUrl(null);
                    setDebugError(null);
                }
            } catch (err) {
                console.error('Failed to load episodes for AI debug:', err);
                if (isMounted) setDebugError(t('settings.aiDebugLoadEpisodesError'));
            } finally {
                if (isMounted) setIsLoadingEpisodes(false);
            }
        };

        void loadEpisodes();
        return () => {
            isMounted = false;
        };
    }, [selectedPodcastId, t]);

    // When selected episode changes, automatically check if it was already processed (or is currently running)
    useEffect(() => {
        if (!selectedEpisodeId || initialJobId) return;

        let isMounted = true;
        const controller = new AbortController();

        const checkExistingJob = async () => {
            try {
                const job = await aiAdSkippingSettingsApi.jobByEpisode(selectedEpisodeId, controller.signal);
                if (!isMounted) return;

                if (job && (job.status === 'done' || job.status === 'published') && job.result) {
                    // Pre-existing successful job found: show it immediately!
                    setJobId(job.id);
                    setJobStage(job.stage);
                    setDebugResult(job.result);
                    setAudioUrl(job.audio?.audioUrl || null);
                    setDebugError(null);
                    setIsRunningDebug(false);
                } else if (job && (job.status === 'running' || job.status === 'queued')) {
                    // Job is currently running on the server: hook into it
                    setJobId(job.id);
                    setJobStage(job.stage);
                    setDebugResult(job.result ?? null);
                    setAudioUrl(job.audio?.audioUrl || null);
                    setDebugError(null);
                    setIsRunningDebug(true);
                } else {
                    // No job, or job had an error (failed):
                    // Do not show results or error automatically; keep clean for manual run
                    setJobId(null);
                    setDebugResult(null);
                    setAudioUrl(null);
                    setJobStage('queued');
                    setIsRunningDebug(false);
                    setDebugError(null);
                }
            } catch (err: unknown) {
                if (!isMounted || controller.signal.aborted) return;
                setJobId(null);
                setDebugResult(null);
                setAudioUrl(null);
                setIsRunningDebug(false);
            }
        };

        void checkExistingJob();

        return () => {
            isMounted = false;
            controller.abort();
        };
    }, [selectedEpisodeId, initialJobId]);

    const handleRunDebug = async () => {
        if (!selectedEpisodeId) return;

        setIsRunningDebug(true);
        setDebugError(null);
        setDebugResult(null);
        setAudioUrl(null);
        setJobId(null);
        setJobStage('queued');
        try {
            const job = await aiAdSkippingSettingsApi.debugEpisode(selectedEpisodeId);
            setJobId(job.jobId);
        } catch (err: unknown) {
            setDebugError(extractApiErrorMessage(err, t('settings.aiDebugRunError')));
            setIsRunningDebug(false);
        }
    };

    const handleCopyTranscript = async () => {
        if (!debugResult) return;

        let textToCopy = debugResult.transcript;
        if (activeTranscriptTab === 'timestamps' && debugResult.transcriptSegments && debugResult.transcriptSegments.length > 0) {
            textToCopy = debugResult.transcriptSegments
                .map(seg => `[${formatSecondsToTimestamp(seg.start)} - ${formatSecondsToTimestamp(seg.end)}] ${seg.text}`)
                .join('\n');
        }

        try {
            await navigator.clipboard.writeText(textToCopy);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch (err) {
            console.error('Failed to copy transcript to clipboard:', err);
        }
    };

    // Calculate total removed duration
    const totalRemovedSeconds = useMemo(() => {
        if (!debugResult?.removedAdSegments) return 0;
        return debugResult.removedAdSegments.reduce(
            (sum, seg) => sum + Math.max(0, seg.end - seg.start),
            0
        );
    }, [debugResult]);

    // Check if a segment overlaps with any removed ad segment
    const isAdSegment = (start: number, end: number): boolean => {
        if (!debugResult?.removedAdSegments) return false;
        return debugResult.removedAdSegments.some(
            ad => start < ad.end && end > ad.start
        );
    };

    // Filtered transcript segments
    const filteredSegments = useMemo(() => {
        if (!debugResult?.transcriptSegments) return [];
        if (!transcriptSearch.trim()) return debugResult.transcriptSegments;

        const term = transcriptSearch.toLowerCase();
        return debugResult.transcriptSegments.filter(seg =>
            seg.text.toLowerCase().includes(term)
        );
    }, [debugResult, transcriptSearch]);

    const handleAdClick = (ad: { start: number; end: number; text: string }, index: number) => {
        setSelectedAdIndex(index);
        setActiveTranscriptTab('timestamps');

        if (transcriptSearch.trim()) {
            setTranscriptSearch('');
        }

        if (!debugResult?.transcriptSegments || debugResult.transcriptSegments.length === 0) return;

        // Match the first segment that overlaps with the ad (matching isAdSegment condition)
        const targetSegment = debugResult.transcriptSegments.find(
            seg => seg.start < ad.end && seg.end > ad.start
        ) || debugResult.transcriptSegments.find(
            seg => seg.start >= ad.start
        ) || debugResult.transcriptSegments[0];

        if (targetSegment) {
            setHighlightedSegmentId(targetSegment.id);
            setScrollTrigger(prev => prev + 1);
        }
    };

    // Scroll transcript container directly to the targeted segment
    useEffect(() => {
        if (highlightedSegmentId === null) return;
        const container = transcriptScrollRef.current;
        if (!container) return;

        let timeoutId: ReturnType<typeof setTimeout>;

        const doScroll = (attempts = 0) => {
            const el = document.getElementById(`transcript-seg-${highlightedSegmentId}`);
            if (el && container) {
                // Scroll target segment cleanly to the top of the transcript viewport
                const containerRect = container.getBoundingClientRect();
                const elRect = el.getBoundingClientRect();
                const targetScrollTop = container.scrollTop + (elRect.top - containerRect.top) - 16;
                container.scrollTo({
                    top: Math.max(0, targetScrollTop),
                    behavior: 'smooth'
                });
            } else if (attempts < 8) {
                timeoutId = setTimeout(() => doScroll(attempts + 1), 30);
            }
        };

        const rafId = requestAnimationFrame(() => doScroll(0));

        return () => {
            cancelAnimationFrame(rafId);
            clearTimeout(timeoutId);
        };
    }, [highlightedSegmentId, scrollTrigger, activeTranscriptTab]);

    // Selected episode details
    const currentEpisode = useMemo(() => {
        return episodes.find(ep => ep.id === selectedEpisodeId) || initialEpisode || null;
    }, [episodes, selectedEpisodeId, initialEpisode]);

    return createPortal(
        <div className="ai-debug-modal-overlay" onClick={onClose} role="presentation">
            <div
                className="ai-debug-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="aiDebugModalTitle"
                onClick={e => e.stopPropagation()}
            >
                {/* Header: Clean typography, context info & inline metrics */}
                <header className="ai-debug-header">
                    <div className="ai-debug-header-main">
                        <div className="ai-debug-title-row">
                            <h3 id="aiDebugModalTitle">{t('settings.aiDebugTitle')}</h3>
                            {debugResult && (
                                <div className="ai-debug-header-stats">
                                    <span className="ai-debug-header-stat count">
                                        <strong>{debugResult.removedAdSegments.length}</strong> {debugResult.removedAdSegments.length === 1 ? 'Werbeblock' : 'Werbeblöcke'}
                                    </span>
                                    {totalRemovedSeconds > 0 && (
                                        <>
                                            <span className="ai-debug-header-stat-sep">/</span>
                                            <span className="ai-debug-header-stat duration">
                                                <strong>{formatExactDuration(totalRemovedSeconds)}</strong> entfernt
                                            </span>
                                        </>
                                    )}
                                </div>
                            )}
                        </div>
                        <p className="ai-debug-subtitle">
                            {currentEpisode?.title
                                ? currentEpisode.title
                                : t('settings.aiDebugSubtitle')}
                        </p>
                    </div>

                    <button
                        type="button"
                        className="ai-debug-close-btn"
                        onClick={onClose}
                        aria-label={t('common.close')}
                    >
                        <X size={18} />
                    </button>
                </header>

                {/* Audio Toolbar: Sleek, compact audio player directly below header */}
                {debugResult && audioUrl && (
                    <div className="ai-debug-audio-bar">
                        <div className="ai-debug-audio-label" title={t('settings.aiDebugAudioNotice')}>
                            <Volume2 size={15} />
                            <span>{t('settings.aiDebugAudio')}</span>
                        </div>
                        <audio
                            key={audioUrl}
                            controls
                            preload="metadata"
                            src={audioUrl}
                            className="ai-debug-audio-player"
                        />
                        <a
                            href={audioUrl}
                            download
                            className="ai-debug-download-btn"
                            title={t('settings.aiDebugDownload')}
                        >
                            <Download size={14} />
                            <span>{t('settings.aiDebugDownload')}</span>
                        </a>
                    </div>
                )}

                {/* Podcast & Episode Selection Bar (if launched without initialJobId) */}
                {!initialJobId && (
                    <div className="ai-debug-selection-bar">
                        <div className="ai-debug-select-group">
                            <label htmlFor="aiDebugPodcastSelect">{t('settings.aiDebugChoosePodcast')}</label>
                            <select
                                id="aiDebugPodcastSelect"
                                className="ai-debug-select"
                                value={selectedPodcastId ?? ''}
                                onChange={e => {
                                    const id = Number(e.target.value);
                                    setSelectedPodcastId(Number.isInteger(id) ? id : null);
                                }}
                                disabled={isLoadingPodcasts || isRunningDebug}
                            >
                                {podcasts.map(podcast => (
                                    <option key={podcast.id} value={podcast.id}>
                                        {podcast.title}
                                    </option>
                                ))}
                            </select>
                        </div>

                        <div className="ai-debug-select-group">
                            <label htmlFor="aiDebugEpisodeSelect">{t('settings.aiDebugChooseEpisode')}</label>
                            <select
                                id="aiDebugEpisodeSelect"
                                className="ai-debug-select"
                                value={selectedEpisodeId ?? ''}
                                onChange={e => {
                                    const id = Number(e.target.value);
                                    setSelectedEpisodeId(Number.isInteger(id) ? id : null);
                                    setDebugResult(null);
                                    setAudioUrl(null);
                                    setDebugError(null);
                                }}
                                disabled={isLoadingEpisodes || episodes.length === 0 || isRunningDebug}
                            >
                                {isLoadingEpisodes ? (
                                    <option>{t('common.loading')}</option>
                                ) : episodes.length === 0 ? (
                                    <option>{t('settings.aiDebugNoEpisodes')}</option>
                                ) : (
                                    episodes.map(episode => (
                                        <option key={episode.id} value={episode.id}>
                                            {episode.title}
                                        </option>
                                    ))
                                )}
                            </select>
                        </div>

                        <button
                            type="button"
                            className="btn btn-primary ai-debug-start-btn"
                            onClick={handleRunDebug}
                            disabled={!selectedEpisodeId || isLoadingEpisodes || isRunningDebug}
                        >
                            {isRunningDebug ? (
                                <>
                                    <Loader2 size={15} className="ai-debug-spinner" />
                                    <span>{t('settings.aiDebugRunning')}</span>
                                </>
                            ) : (
                                <>
                                    <Play size={15} />
                                    <span>{t('settings.aiDebugRun')}</span>
                                </>
                            )}
                        </button>
                    </div>
                )}

                {/* Error Banner */}
                {debugError && (
                    <div className="ai-debug-error-banner" role="alert">
                        <AlertCircle size={16} />
                        <span>{debugError}</span>
                    </div>
                )}

                {/* Main Workspace: Fills remaining height, zero nested boxes */}
                <div className="ai-debug-workspace">
                    {/* Running State */}
                    {isRunningDebug && (
                        <div className="ai-debug-state-container">
                            <div className="ai-debug-running-card">
                                <Loader2 size={24} className="ai-debug-spinner" />
                                <div className="ai-debug-running-details">
                                    <h4><AiJobStage stage={jobStage} /></h4>
                                    <div className="ai-debug-running-timer">
                                        <Clock size={13} />
                                        <span>{formatTimer(elapsedSeconds)}</span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Empty Prompt State */}
                    {!initialJobId && !isRunningDebug && !debugResult && (
                        <div className="ai-debug-state-container">
                            <div className="ai-debug-empty-prompt">
                                <Sparkles size={36} className="ai-debug-prompt-icon" />
                                <p>{t('settings.aiDebugPickEpisode')}</p>
                            </div>
                        </div>
                    )}

                    {/* Results: Studio Two-Column Split View */}
                    {debugResult && (
                        <div className="ai-debug-split-view">
                            {/* Left Pane: Detected Ad Segments */}
                            <section className="ai-debug-pane skip-blocks-pane">
                                <div className="ai-debug-pane-header">
                                    <div className="ai-debug-pane-title">
                                        <h4>{t('settings.aiDebugRemovedAds')}</h4>
                                        <span className="ai-debug-count-pill">
                                            {debugResult.removedAdSegments.length}
                                        </span>
                                    </div>
                                </div>

                                <div className="ai-debug-pane-scroll">
                                    {debugResult.removedAdSegments.length === 0 ? (
                                        <div className="skip-blocks-empty">
                                            <CheckCircle2 size={28} className="ai-debug-success-icon" />
                                            <p>{t('settings.aiDebugNoAdsRemoved')}</p>
                                        </div>
                                    ) : (
                                        <div className="skip-blocks-list">
                                            {debugResult.removedAdSegments.map((segment, idx) => (
                                                <article
                                                    role="button"
                                                    tabIndex={0}
                                                    className={`skip-block-entry ${selectedAdIndex === idx ? 'selected' : ''}`}
                                                    key={idx}
                                                    onClick={() => handleAdClick(segment, idx)}
                                                    onKeyDown={e => {
                                                        if (e.key === 'Enter' || e.key === ' ') {
                                                            e.preventDefault();
                                                            handleAdClick(segment, idx);
                                                        }
                                                    }}
                                                    title={t('settings.aiDebugTranscript')}
                                                >
                                                    <div className="skip-block-meta">
                                                        <span className="skip-block-time">
                                                            {formatSecondsToTimestamp(segment.start)} – {formatSecondsToTimestamp(segment.end)}
                                                        </span>
                                                        <div className="skip-block-meta-right">
                                                            <span className="skip-block-duration">
                                                                {formatExactDuration(segment.end - segment.start)}
                                                            </span>
                                                            <ChevronRight size={13} className="skip-block-chevron" />
                                                        </div>
                                                    </div>
                                                    {segment.text && (
                                                        <p className="skip-block-quote">
                                                            „{segment.text}“
                                                        </p>
                                                    )}
                                                </article>
                                            ))}
                                        </div>
                                    )}

                                    {debugResult.removedAdStrings && debugResult.removedAdStrings.length > 0 && (
                                        <div className="ai-debug-keywords-box">
                                            <span className="ai-debug-keywords-label">{t('settings.aiDebugKeywords')}</span>
                                            <div className="ai-debug-keywords-chips">
                                                {debugResult.removedAdStrings.map((str, idx) => (
                                                    <span className="ai-debug-chip" key={idx}>{str}</span>
                                                ))}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </section>

                            {/* Right Pane: Transcript & Highlighting */}
                            <section className="ai-debug-pane ai-debug-transcript-pane">
                                <div className="ai-debug-pane-header">
                                    <div className="ai-debug-pane-title">
                                        <h4>{t('settings.aiDebugTranscript')}</h4>
                                    </div>

                                    <div className="ai-debug-transcript-toolbar">
                                        {/* Inline Search Bar inside header to align both panes perfectly */}
                                        <div className="ai-debug-search-inline">
                                            <Search size={13} className="ai-debug-search-icon" />
                                            <input
                                                type="text"
                                                className="ai-debug-search-input"
                                                placeholder={t('settings.aiDebugSearchPlaceholder')}
                                                value={transcriptSearch}
                                                onChange={e => setTranscriptSearch(e.target.value)}
                                            />
                                            {transcriptSearch && (
                                                <button
                                                    type="button"
                                                    className="ai-debug-search-clear"
                                                    onClick={() => setTranscriptSearch('')}
                                                    aria-label="Suche leeren"
                                                >
                                                    <X size={12} />
                                                </button>
                                            )}
                                        </div>

                                        {debugResult.transcriptSegments && debugResult.transcriptSegments.length > 0 && (
                                            <div className="ai-debug-seg-control" role="tablist">
                                                <button
                                                    type="button"
                                                    className={`ai-debug-seg-btn ${activeTranscriptTab === 'timestamps' ? 'active' : ''}`}
                                                    onClick={() => setActiveTranscriptTab('timestamps')}
                                                >
                                                    {t('settings.aiDebugTimestampsMode')}
                                                </button>
                                                <button
                                                    type="button"
                                                    className={`ai-debug-seg-btn ${activeTranscriptTab === 'plain' ? 'active' : ''}`}
                                                    onClick={() => setActiveTranscriptTab('plain')}
                                                >
                                                    {t('settings.aiDebugPlainMode')}
                                                </button>
                                            </div>
                                        )}

                                        <button
                                            type="button"
                                            className="ai-debug-icon-action-btn"
                                            onClick={handleCopyTranscript}
                                            title={t('settings.aiDebugCopyTranscript')}
                                        >
                                            {copied ? <Check size={13} /> : <Copy size={13} />}
                                            <span>{copied ? t('settings.aiDebugCopied') : t('settings.aiDebugCopyTranscript')}</span>
                                        </button>
                                    </div>
                                </div>

                                {/* Transcript Content Stream */}
                                <div className="ai-debug-pane-scroll transcript-scroll" ref={transcriptScrollRef}>
                                    {activeTranscriptTab === 'timestamps' && debugResult.transcriptSegments && debugResult.transcriptSegments.length > 0 ? (
                                        <div className="ai-debug-transcript-stream">
                                            {filteredSegments.length === 0 ? (
                                                <p className="ai-debug-no-results">{t('common.noResults')}</p>
                                            ) : (
                                                filteredSegments.map(segment => {
                                                    const isAd = isAdSegment(segment.start, segment.end);
                                                    const isTarget = highlightedSegmentId === segment.id;
                                                    return (
                                                        <div
                                                            key={segment.id}
                                                            id={`transcript-seg-${segment.id}`}
                                                            className={`ai-debug-transcript-row ${isAd ? 'row-skip-marker' : ''} ${isTarget ? 'is-target' : ''}`}
                                                        >
                                                            <span className="ai-debug-transcript-ts">
                                                                {formatSecondsToTimestamp(segment.start)}
                                                            </span>
                                                            {isAd && (
                                                                <span className="transcript-skip-pill">
                                                                    {t('settings.aiDebugAdBadge')}
                                                                </span>
                                                            )}
                                                            <span className="ai-debug-transcript-text">
                                                                {segment.text}
                                                            </span>
                                                        </div>
                                                    );
                                                })
                                            )}
                                        </div>
                                    ) : (
                                        <pre className="ai-debug-transcript-plain">
                                            {debugResult.transcript}
                                        </pre>
                                    )}
                                </div>
                            </section>
                        </div>
                    )}
                </div>
            </div>
        </div>,
        document.body
    );
}

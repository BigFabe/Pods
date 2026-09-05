import { useState, useEffect, useMemo } from 'react';
import {
    X,
    Bug,
    Play,
    Loader2,
    Copy,
    Check,
    Search,
    Scissors,
    Sparkles,
    FileText,
    AlertCircle,
    CheckCircle2
} from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import {
    aiAdSkippingSettingsApi,
    podcastsApi,
    type AiAdSkippingDebugResult,
    type AiAdSkippingProcessResult
} from '../../services/api';
import type { Episode } from '../../types/episode';
import type { PodcastSummary } from '../../types/podcast';
import {
    formatSecondsToTimestamp,
    formatExactDuration
} from '../../utils/formatting';
import { extractApiErrorMessage } from '../../utils/errors';
import './AiAdSkippingDebugModal.css';

export interface AiAdSkippingDebugModalProps {
    onClose: () => void;
    initialPodcastId?: number | null;
    initialEpisodeId?: number | null;
    initialEpisode?: Episode | null;
}

export default function AiAdSkippingDebugModal({
    onClose,
    initialPodcastId,
    initialEpisodeId,
    initialEpisode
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

    const [isRunningDebug, setIsRunningDebug] = useState(false);
    const [isProcessingAudio, setIsProcessingAudio] = useState(false);
    const [debugResult, setDebugResult] = useState<AiAdSkippingDebugResult | AiAdSkippingProcessResult | null>(null);
    const [debugError, setDebugError] = useState<string | null>(null);

    const [activeTranscriptTab, setActiveTranscriptTab] = useState<'timestamps' | 'plain'>('timestamps');
    const [transcriptSearch, setTranscriptSearch] = useState('');
    const [copied, setCopied] = useState(false);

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

    const handleRunDebug = async () => {
        if (!selectedEpisodeId) return;

        setIsRunningDebug(true);
        setDebugError(null);

        try {
            const result = await aiAdSkippingSettingsApi.debugEpisode(selectedEpisodeId);
            setDebugResult(result);
        } catch (err: unknown) {
            console.error('Failed to run AI ad skipping debug:', err);
            setDebugError(extractApiErrorMessage(err, t('settings.aiDebugRunError')));
        } finally {
            setIsRunningDebug(false);
        }
    };

    const handleProcessAudio = async () => {
        if (!selectedEpisodeId) return;

        setIsProcessingAudio(true);
        setDebugError(null);

        try {
            const result = await aiAdSkippingSettingsApi.processEpisode(selectedEpisodeId);
            setDebugResult(result);
        } catch (err: unknown) {
            console.error('Failed to process audio with AI ad skipping:', err);
            setDebugError(extractApiErrorMessage(err, t('settings.aiProcessRunError')));
        } finally {
            setIsProcessingAudio(false);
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

    // Selected episode details
    const currentEpisode = useMemo(() => {
        return episodes.find(ep => ep.id === selectedEpisodeId) || initialEpisode || null;
    }, [episodes, selectedEpisodeId, initialEpisode]);

    const isReplaced = debugResult && 'replaced' in debugResult && debugResult.replaced;

    return (
        <div className="ai-debug-modal-overlay" onClick={onClose} role="presentation">
            <div
                className="ai-debug-modal card"
                role="dialog"
                aria-modal="true"
                aria-labelledby="aiDebugModalTitle"
                onClick={e => e.stopPropagation()}
            >
                {/* Header */}
                <div className="ai-debug-header">
                    <div className="ai-debug-title-area">
                        <div className="ai-debug-icon-wrap">
                            <Scissors size={22} />
                        </div>
                        <div>
                            <h3 id="aiDebugModalTitle">{t('settings.aiDebugTitle')}</h3>
                            <p className="ai-debug-subtitle">
                                {currentEpisode?.title
                                    ? currentEpisode.title
                                    : t('settings.aiDebugSubtitle')}
                            </p>
                        </div>
                    </div>
                    <button
                        type="button"
                        className="ai-debug-close-btn"
                        onClick={onClose}
                        aria-label={t('common.close')}
                    >
                        <X size={22} />
                    </button>
                </div>

                {/* Podcast & Episode Selection Bar */}
                <div className="ai-debug-selection-bar">
                    <div className="ai-debug-select-group">
                        <label htmlFor="aiDebugPodcastSelect">{t('settings.aiDebugChoosePodcast')}</label>
                        <select
                            id="aiDebugPodcastSelect"
                            className="input ai-debug-select"
                            value={selectedPodcastId ?? ''}
                            onChange={e => {
                                const id = Number(e.target.value);
                                setSelectedPodcastId(Number.isInteger(id) ? id : null);
                            }}
                            disabled={isLoadingPodcasts || isRunningDebug || isProcessingAudio}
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
                            className="input ai-debug-select"
                            value={selectedEpisodeId ?? ''}
                            onChange={e => {
                                const id = Number(e.target.value);
                                setSelectedEpisodeId(Number.isInteger(id) ? id : null);
                                setDebugResult(null);
                                setDebugError(null);
                            }}
                            disabled={isLoadingEpisodes || episodes.length === 0 || isRunningDebug || isProcessingAudio}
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

                    <div className="ai-debug-actions-row">
                        <button
                            type="button"
                            className="btn btn-primary ai-debug-start-btn"
                            onClick={handleRunDebug}
                            disabled={!selectedEpisodeId || isRunningDebug || isProcessingAudio}
                        >
                            {isRunningDebug ? (
                                <>
                                    <Loader2 size={16} className="ai-debug-spinner" />
                                    <span>{t('settings.aiDebugRunning')}</span>
                                </>
                            ) : (
                                <>
                                    <Play size={16} />
                                    <span>{t('settings.aiDebugRun')}</span>
                                </>
                            )}
                        </button>
                    </div>
                </div>

                {/* Modal Body */}
                <div className="ai-debug-body">
                    {/* Error Notice */}
                    {debugError && (
                        <div className="ai-debug-error-banner" role="alert">
                            <AlertCircle size={18} style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: '8px' }} />
                            <span>{debugError}</span>
                        </div>
                    )}

                    {/* Running Banner */}
                    {isRunningDebug && (
                        <div className="ai-debug-running-banner">
                            <Loader2 size={24} className="ai-debug-spinner" />
                            <div className="ai-debug-running-text">
                                <h4>{t('settings.aiDebugRunning')}</h4>
                                <p>{t('settings.aiDebugRunningNotice')}</p>
                            </div>
                        </div>
                    )}

                    {/* Empty Prompt State */}
                    {!isRunningDebug && !debugResult && (
                        <div className="ai-debug-prompt-state">
                            <Bug size={48} className="ai-debug-prompt-icon" />
                            <p>{t('settings.aiDebugPickEpisode')}</p>
                        </div>
                    )}

                    {/* Results View */}
                    {debugResult && (
                        <>
                            {/* Summary Card */}
                            <div className="ai-debug-summary-card">
                                <div className="ai-debug-summary-stats">
                                    <span className={`ai-debug-stat-pill ${debugResult.removedAdSegments.length > 0 ? 'has-ads' : 'success'}`}>
                                        <Scissors size={14} />
                                        {t('settings.aiDebugRemovedCount', { count: debugResult.removedAdSegments.length })}
                                    </span>

                                    {totalRemovedSeconds > 0 && (
                                        <span className="ai-debug-stat-pill has-ads">
                                            {t('settings.aiDebugRemovedDuration', {
                                                duration: formatExactDuration(totalRemovedSeconds)
                                            })}
                                        </span>
                                    )}

                                    {isReplaced && (
                                        <span className="ai-debug-stat-pill success">
                                            <CheckCircle2 size={14} />
                                            {t('settings.aiProcessReplaced')}
                                        </span>
                                    )}
                                </div>

                                {debugResult.removedAdSegments.length > 0 && !isReplaced && (
                                    <button
                                        type="button"
                                        className="btn btn-secondary"
                                        onClick={handleProcessAudio}
                                        disabled={isProcessingAudio}
                                    >
                                        {isProcessingAudio ? (
                                            <>
                                                <Loader2 size={16} className="ai-debug-spinner" />
                                                <span>{t('settings.aiProcessRunning')}</span>
                                            </>
                                        ) : (
                                            <>
                                                <Sparkles size={16} />
                                                <span>{t('settings.aiProcessReplaceAudio')}</span>
                                            </>
                                        )}
                                    </button>
                                )}
                            </div>

                            {/* Dual Panel Grid: Removed Ads + Full Transcript */}
                            <div className="ai-debug-results-grid">
                                {/* Panel 1: Was entfernt wurde */}
                                <div className="ai-debug-section-panel">
                                    <div className="ai-debug-section-header">
                                        <h4>
                                            <Scissors size={16} />
                                            <span>{t('settings.aiDebugRemovedAds')}</span>
                                        </h4>
                                        <span className="ai-debug-stat-pill">
                                            {debugResult.removedAdSegments.length}
                                        </span>
                                    </div>

                                    <div className="ai-debug-panel-content">
                                        {debugResult.removedAdSegments.length === 0 ? (
                                            <div className="ai-debug-no-ads">
                                                <CheckCircle2 size={32} style={{ color: 'var(--color-success)', marginBottom: '8px' }} />
                                                <p>{t('settings.aiDebugNoAdsRemoved')}</p>
                                            </div>
                                        ) : (
                                            debugResult.removedAdSegments.map((segment, idx) => (
                                                <div className="ai-debug-ad-card" key={idx}>
                                                    <div className="ai-debug-ad-card-header">
                                                        <span className="ai-debug-ad-time">
                                                            [{formatSecondsToTimestamp(segment.start)} - {formatSecondsToTimestamp(segment.end)}]
                                                        </span>
                                                        <span className="ai-debug-ad-duration">
                                                            {formatExactDuration(segment.end - segment.start)}
                                                        </span>
                                                    </div>
                                                    {segment.text && (
                                                        <blockquote className="ai-debug-ad-text">
                                                            „{segment.text}“
                                                        </blockquote>
                                                    )}
                                                </div>
                                            ))
                                        )}

                                        {debugResult.removedAdStrings && debugResult.removedAdStrings.length > 0 && (
                                            <div className="ai-debug-strings-box">
                                                <h5>{t('settings.aiDebugKeywords')}</h5>
                                                <div>
                                                    {debugResult.removedAdStrings.map((str, idx) => (
                                                        <span className="ai-debug-string-tag" key={idx}>
                                                            {str}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                </div>

                                {/* Panel 2: Das Transkript */}
                                <div className="ai-debug-section-panel">
                                    <div className="ai-debug-section-header">
                                        <h4>
                                            <FileText size={16} />
                                            <span>{t('settings.aiDebugTranscript')}</span>
                                        </h4>
                                        <div className="ai-debug-header-actions">
                                            {debugResult.transcriptSegments && debugResult.transcriptSegments.length > 0 && (
                                                <div className="ai-debug-tab-group" role="tablist">
                                                    <button
                                                        type="button"
                                                        className={`ai-debug-tab-btn ${activeTranscriptTab === 'timestamps' ? 'active' : ''}`}
                                                        onClick={() => setActiveTranscriptTab('timestamps')}
                                                    >
                                                        {t('settings.aiDebugTimestampsMode')}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        className={`ai-debug-tab-btn ${activeTranscriptTab === 'plain' ? 'active' : ''}`}
                                                        onClick={() => setActiveTranscriptTab('plain')}
                                                    >
                                                        {t('settings.aiDebugPlainMode')}
                                                    </button>
                                                </div>
                                            )}
                                            <button
                                                type="button"
                                                className="btn btn-ghost ai-debug-copy-btn"
                                                onClick={handleCopyTranscript}
                                                title={t('settings.aiDebugCopyTranscript')}
                                            >
                                                {copied ? <Check size={14} /> : <Copy size={14} />}
                                                <span>{copied ? t('settings.aiDebugCopied') : t('settings.aiDebugCopyTranscript')}</span>
                                            </button>
                                        </div>
                                    </div>

                                    {/* Search Bar for transcript */}
                                    <div className="ai-debug-search-row">
                                        <Search size={14} style={{ color: 'var(--color-text-muted)' }} />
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
                                                className="btn btn-ghost btn-icon"
                                                onClick={() => setTranscriptSearch('')}
                                                style={{ padding: '2px' }}
                                            >
                                                <X size={14} />
                                            </button>
                                        )}
                                    </div>

                                    <div className="ai-debug-panel-content">
                                        {activeTranscriptTab === 'timestamps' && debugResult.transcriptSegments && debugResult.transcriptSegments.length > 0 ? (
                                            <div className="ai-debug-transcript-segments">
                                                {filteredSegments.length === 0 ? (
                                                    <p className="settings-device-hint">{t('common.noResults')}</p>
                                                ) : (
                                                    filteredSegments.map(segment => {
                                                        const isAd = isAdSegment(segment.start, segment.end);
                                                        return (
                                                            <div
                                                                key={segment.id}
                                                                className={`ai-debug-transcript-row ${isAd ? 'is-ad' : ''}`}
                                                            >
                                                                <span className="ai-debug-transcript-time">
                                                                    [{formatSecondsToTimestamp(segment.start)}]
                                                                </span>
                                                                {isAd && (
                                                                    <span className="ai-debug-ad-badge">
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
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
}

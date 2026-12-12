import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Bookmark, BookmarkCheck, RotateCcw, CheckCircle2, Scissors } from 'lucide-react';
import { podcastsApi, progressApi } from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import { Episode } from '../../types/episode';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import { getPlaybackDeviceId } from '../../utils/playbackIdentity';
import { isAdFree } from '../../utils/adBlocker';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import ProgressiveImage from '../Common/ProgressiveImage';
import Description from '../Common/Description';
import AiAdSkippingDebugModal from '../Settings/AiAdSkippingDebugModal';
import './EpisodeDescriptionModal.css';

interface Props {
    episode: Episode;
    onClose: () => void;
    showListenLater?: boolean;
    showEpisodeActions?: boolean;
    isInListenLater?: boolean;
    onToggleListenLater?: () => void;
    onProgressReset?: () => void;
    onEpisodeUpdate?: (episode: Episode) => void;
}

export default function EpisodeDescriptionModal({
    episode,
    onClose,
    showListenLater = true,
    showEpisodeActions = true,
    isInListenLater: initialIsInListenLater,
    onToggleListenLater,
    onProgressReset,
    onEpisodeUpdate
}: Props) {
    const navigate = useNavigate();
    const { t } = useI18n();
    const imageSource = episode.image_url || episode.podcast_image;
    const episodeImage = getOptimizedImageUrl(imageSource, 320) || '/icon-192.png';
    const episodeImagePlaceholder = getOptimizedImageUrl(imageSource, 48) || '/icon-192.png';
    const episodeImageSrcSet = getOptimizedImageSrcSet(imageSource, [96, 192, 320]);
    const [isInListenLater, setIsInListenLater] = useState(initialIsInListenLater ?? false);
    const [isLoading, setIsLoading] = useState(initialIsInListenLater === undefined);
    const [isCompleted, setIsCompleted] = useState(episode.completed || false);
    const [isUpdatingProgress, setIsUpdatingProgress] = useState(false);
    const [showAiDebugModal, setShowAiDebugModal] = useState(false);
    const [hasProgress, setHasProgress] = useState(
        (episode.current_time && episode.current_time > 0) || episode.completed || false
    );
    const episodeDuration = episode.progress_duration || episode.duration;

    useEffect(() => {
        if (!showEpisodeActions) {
            setIsLoading(false);
            return;
        }

        if (initialIsInListenLater === undefined) {
            podcastsApi.isInListenLater(episode.id)
                .then(res => {
                    setIsInListenLater(res.data.isInListenLater);
                    setIsLoading(false);
                })
                .catch(() => {
                    setIsInListenLater(false);
                    setIsLoading(false);
                });
            return;
        }

        setIsLoading(false);
    }, [episode.id, initialIsInListenLater, showEpisodeActions]);

    const dialog = useDialogFocus(true);

    const handleToggleListenLater = async () => {
        if (onToggleListenLater) {
            onToggleListenLater();
            return;
        }

        try {
            if (isInListenLater) {
                await podcastsApi.removeFromListenLater(episode.id);
                setIsInListenLater(false);
            } else {
                await podcastsApi.addToListenLater(episode.id);
                setIsInListenLater(true);
            }
        } catch (error) {
            console.error('Failed to toggle listen later:', error);
        }
    };

    const handleResetProgress = async () => {
        if (isUpdatingProgress) {
            return;
        }

        try {
            setIsUpdatingProgress(true);
            await progressApi.reset(episode.id, {
                clientUpdatedAt: new Date().toISOString(),
            });
            setHasProgress(false);
            setIsCompleted(false);
            onEpisodeUpdate?.({
                ...episode,
                current_time: undefined,
                completed: false,
            });
            if (onProgressReset) {
                onProgressReset();
            }
        } catch (error) {
            console.error('Failed to reset progress:', error);
        } finally {
            setIsUpdatingProgress(false);
        }
    };

    const handleMarkAsCompleted = async () => {
        if (!episodeDuration || isUpdatingProgress) {
            return;
        }

        try {
            setIsUpdatingProgress(true);
            await progressApi.save(episode.id, episodeDuration, episodeDuration, true, {
                clientUpdatedAt: new Date().toISOString(),
                deviceId: getPlaybackDeviceId(),
            });
            setHasProgress(true);
            setIsCompleted(true);
            onEpisodeUpdate?.({
                ...episode,
                current_time: episodeDuration,
                progress_duration: episodeDuration,
                completed: true,
            });
        } catch (error) {
            console.error('Failed to mark episode as completed:', error);
        } finally {
            setIsUpdatingProgress(false);
        }
    };

    return (
        <div className="description-modal-overlay" onClick={onClose}>
            <div ref={dialog} role="dialog" aria-modal="true" aria-label={episode.title}
                className="description-modal glass" onClick={e => e.stopPropagation()}
                onKeyDown={event => {
                    if (showAiDebugModal) return;
                    if (event.key === 'Escape') onClose();
                }}>
                <button
                    className="description-close"
                    onClick={onClose}
                    aria-label={t('common.close')}
                >
                    <X size={24} />
                </button>

                <div className="description-header">
                    <ProgressiveImage
                        src={episodeImage}
                        placeholderSrc={episodeImagePlaceholder}
                        alt={episode.title}
                        className="description-image"
                        srcSet={episodeImageSrcSet}
                        sizes="100px"
                        loading="lazy"
                        decoding="async"
                        width={100}
                        height={100}
                    />
                    <div className="description-meta">
                        <h3>{episode.title}</h3>
                        {episode.podcast_title && (
                            <button type="button"
                                className="description-podcast description-podcast-link"
                                onClick={() => {
                                    if (episode.podcast_id) {
                                        onClose();
                                        navigate(`/podcast/${episode.podcast_id}`);
                                    }
                                }}
                            >
                                {episode.podcast_title}
                            </button>
                        )}
                        {isAdFree(episode) && (
                            <div style={{ marginTop: '0.4rem' }}>
                                <span className="noad-badge">No Ads</span>
                            </div>
                        )}

                        {showEpisodeActions ? (
                            <div className="description-actions">
                                {showListenLater && !isLoading && (
                                    <button
                                        className={`btn btn-secondary listen-later-modal-btn ${isInListenLater ? 'active' : ''}`}
                                        onClick={handleToggleListenLater}
                                    >
                                        {isInListenLater ? (
                                            <>
                                                <BookmarkCheck size={18} />
                                                <span>{t('listenLater.saved')}</span>
                                            </>
                                        ) : (
                                            <>
                                                <Bookmark size={18} />
                                                <span>{t('episodeModal.saveForLater')}</span>
                                            </>
                                        )}
                                    </button>
                                )}

                                {!isCompleted && episodeDuration ? (
                                    <button
                                        className="btn btn-secondary mark-completed-modal-btn"
                                        onClick={handleMarkAsCompleted}
                                        disabled={isUpdatingProgress}
                                    >
                                        <CheckCircle2 size={18} />
                                        <span>{t('episodeModal.markCompleted')}</span>
                                    </button>
                                ) : null}

                                {hasProgress && (
                                    <button
                                        className="btn btn-secondary reset-progress-modal-btn"
                                        onClick={handleResetProgress}
                                        disabled={isUpdatingProgress}
                                    >
                                        <RotateCcw size={18} />
                                        <span>{t('episodeModal.resetProgress')}</span>
                                    </button>
                                )}

                                <button
                                    className="btn btn-secondary ai-debug-modal-btn"
                                    onClick={() => setShowAiDebugModal(true)}
                                    title={t('episodeModal.debugAi')}
                                >
                                    <Scissors size={18} />
                                    <span>{t('episodeModal.debugAi')}</span>
                                </button>
                            </div>
                        ) : null}
                    </div>
                </div>

                <div className="description-content">
                    {episode.description ? (
                        <Description>{episode.description}</Description>
                    ) : (
                        <p className="description-empty">{t('common.noDescription')}</p>
                    )}
                </div>
            </div>

            {showAiDebugModal && (
                <AiAdSkippingDebugModal
                    onClose={() => setShowAiDebugModal(false)}
                    initialPodcastId={episode.podcast_id}
                    initialEpisodeId={episode.id}
                    initialEpisode={episode}
                />
            )}
        </div>
    );
}

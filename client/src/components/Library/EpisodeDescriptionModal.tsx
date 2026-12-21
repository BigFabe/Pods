import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Bookmark, BookmarkCheck, RotateCcw, CheckCircle2, Scissors } from 'lucide-react';
import { podcastsApi, progressApi } from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import { Episode } from '../../types/episode';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import { getPlaybackDeviceId } from '../../utils/playbackIdentity';
import { formatExactDuration } from '../../utils/formatting';
import { isAdFree } from '../../utils/adBlocker';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import ProgressiveImage from '../Common/ProgressiveImage';
import Description from '../Common/Description';
import AiAdSkippingDebugModal from '../Settings/AiAdSkippingDebugModal';
import './EpisodeDescriptionModal.css';

interface Props {
    episode: Episode;
    onClose: () => void;
    onOpenPodcast?: () => void;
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
    onOpenPodcast,
    showListenLater = true,
    showEpisodeActions = true,
    isInListenLater: initialIsInListenLater,
    onToggleListenLater,
    onProgressReset,
    onEpisodeUpdate
}: Props) {
    const navigate = useNavigate();
    const { t, locale } = useI18n();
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
                className="description-modal" onClick={e => e.stopPropagation()}
                onKeyDown={event => {
                    if (showAiDebugModal) return;
                    if (event.key === 'Escape') onClose();
                }}>
                <button
                    className="description-close"
                    onClick={onClose}
                    aria-label={t('common.close')}
                >
                    <X size={20} />
                </button>

                <div className="description-header">
                    <ProgressiveImage
                        src={episodeImage}
                        placeholderSrc={episodeImagePlaceholder}
                        fallbackSrc={imageSource || '/icon-192.png'}
                        alt=""
                        className="description-image"
                        srcSet={episodeImageSrcSet}
                        sizes="(max-width: 640px) 72px, 112px"
                        loading="lazy"
                        decoding="async"
                        width={100}
                        height={100}
                    />
                    <div className="description-meta">
                        {episode.podcast_title && (
                            <button type="button"
                                className="description-podcast"
                                disabled={!episode.podcast_id}
                                onClick={() => {
                                    if (episode.podcast_id) {
                                        onClose();
                                        onOpenPodcast?.();
                                        navigate(`/podcast/${episode.podcast_id}`);
                                    }
                                }}
                            >
                                {episode.podcast_title}
                            </button>
                        )}
                        <h2>{episode.title}</h2>
                        <div className="description-facts">
                            {episode.pub_date && !Number.isNaN(Date.parse(episode.pub_date)) && (
                                <time>{new Date(episode.pub_date).toLocaleDateString(locale, { dateStyle: 'medium' })}</time>
                            )}
                            {episodeDuration > 0 && <span>{formatExactDuration(episodeDuration)}</span>}
                            {isAdFree(episode) && <span>{t('episodeModal.adFree')}</span>}
                        </div>
                    </div>
                </div>

                {showEpisodeActions ? (
                    <div className="description-actions">
                        {showListenLater && !isLoading && (
                            <button
                                className="btn"
                                aria-pressed={isInListenLater}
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
                                className="btn"
                                onClick={handleMarkAsCompleted}
                                disabled={isUpdatingProgress}
                            >
                                <CheckCircle2 size={18} />
                                <span>{t('episodeModal.markCompleted')}</span>
                            </button>
                        ) : null}

                        {hasProgress && (
                            <button
                                className="btn"
                                onClick={handleResetProgress}
                                disabled={isUpdatingProgress}
                            >
                                <RotateCcw size={18} />
                                <span>{t('episodeModal.resetProgress')}</span>
                            </button>
                        )}

                        <button
                            className="btn"
                            onClick={() => setShowAiDebugModal(true)}
                            title={t('episodeModal.debugAi')}
                        >
                            <Scissors size={18} />
                            <span>{t('episodeModal.debugAi')}</span>
                        </button>
                    </div>
                ) : null}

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

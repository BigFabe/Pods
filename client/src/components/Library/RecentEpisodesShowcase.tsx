import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Calendar, Play, Pause } from 'lucide-react';
import { podcastsApi } from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import { useEpisodePlayback } from '../../contexts/PlayerContext';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { Episode } from '../../types/episode';
import { formatDuration, formatRelativeDate, getProgress } from '../../utils/formatting';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import { isAdFree } from '../../utils/adBlocker';
import ProgressiveImage from '../Common/ProgressiveImage';
import EpisodeDescriptionModal from './EpisodeDescriptionModal';
import ListenLaterToggleButton from './ListenLaterToggleButton';
import './Library.css';

const SHOWCASE_PAGE_SIZE = 30;
const SHOWCASE_PREFILL_VIEWPORTS = 1.1;

function getCoverImageKey(episode: Episode) {
    return `cover:${episode.id}:${episode.image_url || episode.podcast_image || 'missing'}`;
}

function getAvatarImageKey(episode: Episode) {
    return `avatar:${episode.id}:${episode.podcast_image || episode.image_url || 'missing'}`;
}

function dedupeEpisodes(inputEpisodes: Episode[]) {
    const seenIds = new Set<number>();

    return inputEpisodes.filter((episode) => {
        if (seenIds.has(episode.id)) {
            return false;
        }

        seenIds.add(episode.id);
        return true;
    });
}

function appendUniqueEpisodes(currentEpisodes: Episode[], nextEpisodes: Episode[]) {
    const seenIds = new Set(currentEpisodes.map((episode) => episode.id));

    return [
        ...currentEpisodes,
        ...nextEpisodes.filter((episode) => !seenIds.has(episode.id)),
    ];
}

export default function RecentEpisodesShowcase() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [hasMoreEpisodes, setHasMoreEpisodes] = useState(true);
    const [nextOffset, setNextOffset] = useState(0);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const [trackedEpisodeCount, setTrackedEpisodeCount] = useState(0);
    const [imageStatuses, setImageStatuses] = useState<Record<string, 'loading' | 'loaded' | 'error'>>({});
    const [imageLoaderVisible, setImageLoaderVisible] = useState(false);
    const { locale, t } = useI18n();
    const { playingId, handlePlay } = useEpisodePlayback();
    const navigate = useNavigate();
    const sentinelRef = useRef<HTMLDivElement | null>(null);
    const gridRef = useRef<HTMLDivElement | null>(null);
    const episodeIdsRef = useRef<Set<number>>(new Set());

    useEffect(() => {
        episodeIdsRef.current = new Set(episodes.map((episode) => episode.id));
    }, [episodes]);

    const loadInitialEpisodes = useCallback(() => {
        setFailed(false);
        setLoading(true);
        setImageStatuses({});

        podcastsApi.getRecent(SHOWCASE_PAGE_SIZE, 0)
            .then((response) => {
                setEpisodes(dedupeEpisodes(response.data));
                setHasMoreEpisodes(response.data.length === SHOWCASE_PAGE_SIZE);
                setNextOffset(response.data.length);
            })
            .catch(() => setFailed(true))
            .finally(() => setLoading(false));
    }, []);

    const loadMoreEpisodes = useCallback(() => {
        if (loading || loadingMore || !hasMoreEpisodes) {
            return;
        }

        setLoadingMore(true);

        const offset = nextOffset;

        podcastsApi.getRecent(SHOWCASE_PAGE_SIZE, offset)
            .then((response) => {
                const uniqueEpisodes = response.data.filter((episode: Episode) => !episodeIdsRef.current.has(episode.id));

                if (uniqueEpisodes.length > 0) {
                    setEpisodes((prev) => appendUniqueEpisodes(prev, uniqueEpisodes));
                }

                setHasMoreEpisodes(response.data.length === SHOWCASE_PAGE_SIZE && uniqueEpisodes.length > 0);
                setNextOffset(offset + response.data.length);
            })
            .catch((error) => console.error('Failed to load more recent episodes:', error))
            .finally(() => setLoadingMore(false));
    }, [hasMoreEpisodes, loading, loadingMore, nextOffset]);

    const refreshEpisodes = useCallback(() => {
        const loadedOffset = Math.max(nextOffset, SHOWCASE_PAGE_SIZE);

        podcastsApi.getRecent(loadedOffset + 1, 0)
            .then((response) => {
                const refreshedEpisodes = dedupeEpisodes(response.data);
                const targetCount = Math.max(episodes.length, Math.min(refreshedEpisodes.length, SHOWCASE_PAGE_SIZE));

                setEpisodes(refreshedEpisodes.slice(0, targetCount));
                setHasMoreEpisodes(response.data.length > loadedOffset);
                setNextOffset(loadedOffset);
            })
            .catch((error) => console.error('Failed to refresh recent episodes showcase:', error));
    }, [episodes.length, nextOffset]);

    const updateTrackedEpisodeCount = useCallback(() => {
        if (typeof window === 'undefined') {
            return;
        }

        const grid = gridRef.current;
        if (!grid) {
            return;
        }

        const gridStyles = window.getComputedStyle(grid);
        const columns = gridStyles.gridTemplateColumns
            .split(' ')
            .map((value) => value.trim())
            .filter(Boolean)
            .length || 1;

        const firstCard = grid.querySelector<HTMLElement>('.recent-showcase-card');
        if (!firstCard) {
            setTrackedEpisodeCount(Math.min(episodes.length, columns));
            return;
        }

        const rowGap = Number.parseFloat(gridStyles.rowGap || '0') || 0;
        const cardHeight = firstCard.getBoundingClientRect().height + rowGap;
        if (cardHeight <= 0) {
            setTrackedEpisodeCount(Math.min(episodes.length, columns * 2));
            return;
        }

        const rowsInView = Math.max(1, Math.ceil(window.innerHeight / cardHeight));
        const bufferedRows = rowsInView + 1;
        setTrackedEpisodeCount(Math.min(episodes.length, columns * bufferedRows));
    }, [episodes.length]);

    useEffect(() => {
        loadInitialEpisodes();
    }, [loadInitialEpisodes]);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        let frameId = window.requestAnimationFrame(updateTrackedEpisodeCount);

        const handleViewportChange = () => {
            window.cancelAnimationFrame(frameId);
            frameId = window.requestAnimationFrame(updateTrackedEpisodeCount);
        };

        const resizeObserver = typeof ResizeObserver === 'undefined'
            ? null
            : new ResizeObserver(handleViewportChange);

        if (gridRef.current) {
            resizeObserver?.observe(gridRef.current);
        }

        window.addEventListener('resize', handleViewportChange);

        return () => {
            window.cancelAnimationFrame(frameId);
            window.removeEventListener('resize', handleViewportChange);
            resizeObserver?.disconnect();
        };
    }, [episodes.length, updateTrackedEpisodeCount]);

    useEffect(() => {
        if (!hasMoreEpisodes) {
            return;
        }

        const node = sentinelRef.current;
        if (!node || typeof window === 'undefined' || !('IntersectionObserver' in window)) {
            return;
        }

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((entry) => entry.isIntersecting)) {
                    loadMoreEpisodes();
                }
            },
            { rootMargin: '320px 0px' }
        );

        observer.observe(node);

        return () => {
            observer.disconnect();
        };
    }, [hasMoreEpisodes, loadMoreEpisodes]);

    useEffect(() => {
        if (loading || loadingMore || !hasMoreEpisodes || typeof window === 'undefined') {
            return;
        }

        const node = sentinelRef.current;
        if (!node) {
            return;
        }

        const sentinelTop = node.getBoundingClientRect().top;
        const prefillThreshold = window.innerHeight * SHOWCASE_PREFILL_VIEWPORTS;

        if (sentinelTop <= prefillThreshold) {
            loadMoreEpisodes();
        }
    }, [episodes.length, hasMoreEpisodes, loadMoreEpisodes, loading, loadingMore]);

    useRefreshOnFocus(refreshEpisodes, { enabled: !loading && !loadingMore, enablePolling: false });

    const handleEpisodeUpdate = useCallback((updatedEpisode: Episode) => {
        setEpisodes((prev) => prev.map((episode) =>
            episode.id === updatedEpisode.id ? { ...episode, ...updatedEpisode } : episode
        ));
        setSelectedEpisode(updatedEpisode);
    }, []);

    const handleImageStatusChange = useCallback((imageKey: string, status: 'loading' | 'loaded' | 'error') => {
        setImageStatuses((prev) => prev[imageKey] === status ? prev : {
            ...prev,
            [imageKey]: status,
        });
    }, []);

    const trackedEpisodes = useMemo(() => episodes.slice(0, trackedEpisodeCount), [episodes, trackedEpisodeCount]);
    const trackedImageKeys = useMemo(() => trackedEpisodes.flatMap((episode) => {
        const keys: string[] = [];

        if (episode.image_url || episode.podcast_image) {
            keys.push(getCoverImageKey(episode));
        }

        if (!window.matchMedia('(max-width: 600px)').matches && (episode.podcast_image || episode.image_url)) {
            keys.push(getAvatarImageKey(episode));
        }

        return keys;
    }), [trackedEpisodes]);

    const pendingTrackedImageCount = useMemo(() => trackedImageKeys.filter((key) => {
        const status = imageStatuses[key];
        return status !== 'loaded' && status !== 'error';
    }).length, [trackedImageKeys, imageStatuses]);

    const showImageLoader = trackedImageKeys.length > 0 && pendingTrackedImageCount > 0;

    useEffect(() => {
        if (!showImageLoader) {
            setImageLoaderVisible(false);
            return;
        }

        const showTimer = setTimeout(() => {
            setImageLoaderVisible(true);
        }, 800);

        const maxTimer = setTimeout(() => {
            setImageLoaderVisible(false);
        }, 4000);

        return () => {
            clearTimeout(showTimer);
            clearTimeout(maxTimer);
        };
    }, [showImageLoader]);

    if (loading) {
        return (
            <div className="loading-container section-reveal">
                <div className="spinner"></div>
            </div>
        );
    }

    if (failed || episodes.length === 0) {
        return (
            <div className="empty-state" role="status">
                <h3>{t(failed ? 'showcase.failed' : 'showcase.empty')}</h3>
                <button className="btn btn-primary" onClick={failed ? loadInitialEpisodes : () => navigate('/add')}>
                    {t(failed ? 'showcase.retry' : 'navbar.addPodcast')}
                </button>
            </div>
        );
    }

    return (
        <>
            <section className="recent-showcase">
                <header className="recent-showcase-header">
                    <h2>{t('recents.title')}</h2>
                    {showImageLoader && imageLoaderVisible && (
                        <div className="recent-showcase-image-loader" role="status" aria-live="polite">
                            <div className="spinner recent-showcase-image-loader-spinner" aria-hidden="true"></div>
                            <span>
                                {t('common.imagesLoading', {
                                    loaded: trackedImageKeys.length - pendingTrackedImageCount,
                                    total: trackedImageKeys.length,
                                })}
                            </span>
                        </div>
                    )}
                </header>
                <div className="recent-showcase-grid" ref={gridRef}>
                    {episodes.map((episode, index) => {
                        const duration = episode.progress_duration || episode.duration;
                        const progress = getProgress(episode.current_time, duration);
                        const isCompleted = Boolean(episode.completed);
                        const displayProgress = isCompleted ? 100 : progress;
                        const coverSource = episode.image_url || episode.podcast_image;
                        const coverFallback = episode.podcast_image && episode.image_url && episode.podcast_image !== episode.image_url
                            ? getOptimizedImageUrl(episode.podcast_image, 640)
                            : undefined;
                        const coverImage = getOptimizedImageUrl(coverSource, 640);
                        const coverImageSrcSet = getOptimizedImageSrcSet(coverSource, [96, 160, 320, 640]);
                        const avatarSource = episode.podcast_image || episode.image_url;
                        const avatarImage = getOptimizedImageUrl(avatarSource, 96);
                        const avatarFallback = episode.image_url && episode.podcast_image && episode.image_url !== episode.podcast_image
                            ? getOptimizedImageUrl(episode.image_url, 96)
                            : undefined;
                        const shouldPrioritizeImage = index < trackedEpisodeCount;

                        return (
                            <article
                                key={episode.id}
                                className={`recent-showcase-card ${playingId === episode.id ? 'is-playing' : ''} ${isCompleted ? 'is-completed' : ''}`}
                            >
                                <div className="recent-showcase-media">
                                    <button
                                        type="button"
                                        className="recent-showcase-thumbnail-button"
                                        onClick={() => handlePlay(episode)}
                                        aria-label={`${t(playingId === episode.id ? 'common.pause' : 'common.play')} · ${episode.title}`}
                                    >
                                        {coverImage ? (
                                            <ProgressiveImage
                                                src={coverImage}
                                                fallbackSrc={coverFallback}
                                                alt=""
                                                className="recent-showcase-image"
                                                srcSet={coverImageSrcSet}
                                                sizes="(max-width: 600px) 96px, (max-width: 980px) 30vw, 240px"
                                                loading={index < 8 ? 'eager' : 'lazy'}
                                                decoding="async"
                                                fetchPriority={index < 4 ? 'high' : shouldPrioritizeImage ? 'auto' : 'low'}
                                                onStatusChange={(status) => handleImageStatusChange(getCoverImageKey(episode), status)}
                                                width={640}
                                                height={640}
                                            />
                                        ) : (
                                            <div className="recent-showcase-image recent-showcase-image-placeholder" />
                                        )}
                                        {isAdFree(episode) && (
                                            <span className="recent-showcase-noad-banner">No Ads</span>
                                        )}
                                        <span className="cover-play" aria-hidden="true">
                                            {playingId === episode.id ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
                                        </span>
                                        <span className="recent-showcase-duration">{formatDuration(duration)}</span>

                                        {displayProgress > 0 && (
                                            <span className="recent-showcase-progress" aria-hidden="true">
                                                <span
                                                    className="recent-showcase-progress-fill"
                                                    style={{ width: `${displayProgress}%` }}
                                                />
                                            </span>
                                        )}
                                    </button>

                                    <ListenLaterToggleButton
                                        episodeId={episode.id}
                                        initialIsInListenLater={Boolean(episode.listen_later_added)}
                                        className="recent-showcase-listen-later-trigger"
                                    />
                                </div>

                                <div className="recent-showcase-details">
                                    <button
                                        type="button"
                                        className="recent-showcase-title-button"
                                        onClick={() => setSelectedEpisode(episode)}
                                    >
                                        <h3 className="recent-showcase-title line-clamp-2">{episode.title}</h3>
                                    </button>

                                    <div className="recent-showcase-podcast-row">
                                        <button
                                            type="button"
                                            className="recent-showcase-avatar"
                                            onClick={() => episode.podcast_id && navigate(`/podcast/${episode.podcast_id}`)}
                                            aria-label={t('podcast.open', { title: episode.podcast_title || t('common.podcast') })}
                                        >
                                            {avatarImage ? (
                                                <ProgressiveImage
                                                    src={avatarImage}
                                                    fallbackSrc={avatarFallback}
                                                    alt=""
                                                    className="recent-showcase-avatar-image"
                                                    sizes="24px"
                                                    loading={index < 8 ? 'eager' : 'lazy'}
                                                    decoding="async"
                                                    fetchPriority={shouldPrioritizeImage ? 'auto' : 'low'}
                                                    onStatusChange={(status) => handleImageStatusChange(getAvatarImageKey(episode), status)}
                                                    width={96}
                                                    height={96}
                                                />
                                            ) : (
                                                <span className="recent-showcase-avatar-placeholder" aria-hidden="true" />
                                            )}
                                        </button>

                                        <button
                                            type="button"
                                            className="recent-showcase-podcast-button"
                                            onClick={() => episode.podcast_id && navigate(`/podcast/${episode.podcast_id}`)}
                                        >
                                            {episode.podcast_title || t('common.podcast')}
                                        </button>
                                    </div>

                                    <div className="recent-showcase-meta">
                                        <span className="meta-item flex-center">
                                            <Calendar size={12} /> {formatRelativeDate(episode.pub_date, locale)}
                                        </span>
                                        {isAdFree(episode) && (
                                            <>
                                                <span className="meta-dot">•</span>
                                                <span className="noad-badge">No Ads</span>
                                            </>
                                        )}
                                    </div>
                                </div>
                            </article>
                        );
                    })}
                </div>

                {hasMoreEpisodes && <div className="list-progress-sentinel" ref={sentinelRef} aria-hidden="true" />}

                {(loadingMore || hasMoreEpisodes) && (
                    <div className="recent-showcase-feed-state">
                        {loadingMore && <div className="spinner recent-showcase-spinner" aria-hidden="true" />}

                        {hasMoreEpisodes && (
                            <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={loadMoreEpisodes}
                                disabled={loadingMore}
                            >
                                {loadingMore ? t('showcase.loadingMore') : t('showcase.loadMore')}
                            </button>
                        )}
                    </div>
                )}
            </section>

            {selectedEpisode && (
                <EpisodeDescriptionModal
                    episode={selectedEpisode}
                    onClose={() => setSelectedEpisode(null)}
                    onEpisodeUpdate={handleEpisodeUpdate}
                />
            )}
        </>
    );
}

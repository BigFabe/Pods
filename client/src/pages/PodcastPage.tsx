import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { podcastsApi } from '../services/api';
import { usePodcastLibrary } from '../contexts/PodcastLibraryContext';
import { usePlayerState, usePlayerControls } from '../contexts/PlayerContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { Episode } from '../types/episode';
import type { PodcastSummary } from '../types/podcast';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import ListenLaterToggleButton from '../components/Library/ListenLaterToggleButton';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../utils/image';
import ProgressiveImage from '../components/Common/ProgressiveImage';
import '../components/Library/Library.css';

export default function PodcastPage() {
    const { podcastId } = useParams<{ podcastId: string }>();
    const [podcast, setPodcast] = useState<PodcastSummary | null>(null);
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { refreshPodcasts } = usePodcastLibrary();
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();
    const location = useLocation();
    const backTo = (location.state as { backTo?: string } | null)?.backTo || '/';
    const {
        visibleItems,
        hasMore,
        loadMore,
        sentinelRef,
        visibleCount,
        totalCount,
    } = useProgressiveList(episodes, { initialCount: 40, step: 40, rootMargin: '500px 0px' });

    const loadPodcast = useCallback(async () => {
        if (!podcastId) {
            setLoading(false);
            return;
        }
        try {
            const [podcastResponse, episodesResponse] = await Promise.all([
                podcastsApi.getById(Number(podcastId)),
                podcastsApi.getEpisodes(Number(podcastId))
            ]);
            setPodcast(podcastResponse.data);

            // Add podcast info to episodes for EpisodeRow
            const episodesWithPodcastInfo = episodesResponse.data.map((ep: Episode) => ({
                ...ep,
                podcast_id: podcastResponse.data.id,
                podcast_title: podcastResponse.data.title,
                podcast_image: podcastResponse.data.image_url
            }));
            setEpisodes(episodesWithPodcastInfo);
        } catch (error) {
            console.error('Failed to load podcast:', error);
            setPodcast(null);
        } finally {
            setLoading(false);
        }
    }, [podcastId]);

    useEffect(() => {
        void loadPodcast();
    }, [loadPodcast]);

    useRefreshOnFocus(() => {
        void loadPodcast();
    }, { enabled: !loading, enablePolling: false });

    const handleUnsubscribe = async () => {
        if (!podcast || !confirm('Podcast wirklich löschen?')) return;

        try {
            await podcastsApi.unsubscribe(podcast.id);
            await refreshPodcasts();
            navigate(backTo);
        } catch (error) {
            console.error('Failed to unsubscribe:', error);
        }
    };

    const handlePlay = useCallback((episode: Episode) => {
        play(episode);
    }, [play]);

    const handleTitleClick = useCallback((episode: Episode) => {
        setSelectedEpisode(episode);
    }, []);

    const handleEpisodeUpdate = useCallback((updatedEpisode: Episode) => {
        setEpisodes(prev => prev.map((episode) =>
            episode.id === updatedEpisode.id ? { ...episode, ...updatedEpisode } : episode
        ));
        setSelectedEpisode(updatedEpisode);
    }, []);

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
            </div>
        );
    }

    if (!podcast) {
        return (
            <div className="empty-state">
                <h3>Podcast nicht gefunden</h3>
                <button className="btn btn-primary" onClick={() => navigate(backTo)}>
                    Zurück zur Übersicht
                </button>
            </div>
        );
    }

    const podcastImageSrcSet = getOptimizedImageSrcSet(podcast.image_url, [128, 256, 384, 640]);

    return (
        <>
            <div className="app-shell-page podcast-page">
                <div className="page-header page-header-split podcast-page-header">
                    <div className="page-header-main podcast-page-header-main">
                        <button className="btn btn-ghost btn-icon" onClick={() => navigate(backTo)}>
                            <ArrowLeft size={24} />
                        </button>
                        <h2 className="podcast-page-title line-clamp-2">{podcast.title}</h2>
                    </div>

                    <button className="btn btn-secondary" onClick={handleUnsubscribe}>
                        Löschen
                    </button>
                </div>

                <section className="card podcast-header section-reveal">
                    <ProgressiveImage
                        src={getOptimizedImageUrl(podcast.image_url, 640) || '/icon-192.png'}
                        placeholderSrc={getOptimizedImageUrl(podcast.image_url, 64) || '/icon-192.png'}
                        alt={podcast.title}
                        className="podcast-header-image"
                        srcSet={podcastImageSrcSet}
                        sizes="(max-width: 768px) 120px, 320px"
                        loading="eager"
                        decoding="async"
                        fetchPriority="high"
                        width={320}
                        height={320}
                    />

                    <div className="podcast-header-info">
                        <div className="podcast-header-meta">
                            {podcast.author ? <p className="podcast-header-author">{podcast.author}</p> : null}
                            <span className="podcast-header-stat">{episodes.length} Episoden</span>
                        </div>

                        <div className="podcast-header-description">
                            {podcast.description ? (
                                <ReactMarkdown
                                    remarkPlugins={[remarkGfm]}
                                    rehypePlugins={[rehypeRaw, rehypeSanitize]}
                                >
                                    {podcast.description}
                                </ReactMarkdown>
                            ) : (
                                <p>Keine Beschreibung verfügbar.</p>
                            )}
                        </div>
                    </div>
                </section>

                <section className="section-reveal section-delay-1">
                    <div className="episode-list podcast-episodes">
                        <div className="section-header podcast-episodes-header">
                            <h3>Episoden</h3>
                            <span className="podcast-header-stat">{episodes.length}</span>
                        </div>

                        {episodes.length === 0 ? (
                            <div className="podcast-episodes-empty">
                                <h3>Noch keine Episoden</h3>
                                <p className="empty-state-copy">
                                    Die Episoden dieses Podcasts sind noch nicht verfuegbar.
                                </p>
                            </div>
                        ) : (
                            visibleItems.map((episode) => (
                                <EpisodeRow
                                    key={episode.id}
                                    episode={episode}
                                    isPlaying={currentEpisode?.id === episode.id}
                                    onPlay={handlePlay}
                                    onTitleClick={handleTitleClick}
                                    actionButton={<ListenLaterToggleButton episodeId={episode.id} />}
                                />
                            ))
                        )}

                        {hasMore && <div className="list-progress-sentinel" ref={sentinelRef} aria-hidden="true" />}
                    </div>
                </section>

                {hasMore && (
                    <div className="list-load-more-wrap">
                        <button className="btn btn-secondary" onClick={loadMore}>
                            Mehr laden ({visibleCount}/{totalCount})
                        </button>
                    </div>
                )}
            </div>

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

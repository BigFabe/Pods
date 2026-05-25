import { useEffect, useState, useCallback } from 'react';
import { useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { podcastsApi, type PodcastPreview } from '../services/api';
import { useI18n } from '../contexts/I18nContext';
import { usePodcastLibrary } from '../contexts/PodcastLibraryContext';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { Episode } from '../types/episode';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../utils/image';
import ProgressiveImage from '../components/Common/ProgressiveImage';
import '../components/Library/Library.css';

export default function PodcastPreviewPage() {
    const [searchParams] = useSearchParams();
    const [podcast, setPodcast] = useState<PodcastPreview | null>(null);
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [subscribing, setSubscribing] = useState(false);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { t } = useI18n();
    const { refreshPodcasts } = usePodcastLibrary();
    const navigate = useNavigate();
    const location = useLocation();
    const backTo = (location.state as { backTo?: string } | null)?.backTo || '/add';
    const feedUrl = searchParams.get('feedUrl')?.trim() || '';
    const {
        visibleItems,
        hasMore,
        loadMore,
        sentinelRef,
        visibleCount,
        totalCount,
    } = useProgressiveList(episodes, { initialCount: 40, step: 40, rootMargin: '500px 0px' });

    const loadPodcast = useCallback(async () => {
        if (!feedUrl) {
            setLoading(false);
            return;
        }

        try {
            const payload = await podcastsApi.preview(feedUrl);

            if (payload.podcast.isSubscribed && payload.podcast.subscribedPodcastId) {
                navigate(`/podcast/${payload.podcast.subscribedPodcastId}`, {
                    replace: true,
                    state: { backTo },
                });
                return;
            }

            setPodcast(payload.podcast);
            setEpisodes(payload.episodes.map((episode) => ({
                ...episode,
                podcast_title: payload.podcast.title,
                podcast_image: payload.podcast.image_url || undefined,
            })));
        } catch (error) {
            console.error('Failed to load podcast preview:', error);
            setPodcast(null);
        } finally {
            setLoading(false);
        }
    }, [backTo, feedUrl, navigate]);

    useEffect(() => {
        void loadPodcast();
    }, [loadPodcast]);

    const handleSubscribe = async () => {
        if (!feedUrl || subscribing) {
            return;
        }

        try {
            setSubscribing(true);
            const response = await podcastsApi.subscribe(feedUrl);
            await refreshPodcasts();
            navigate(`/podcast/${response.data.podcast.id}`, {
                replace: true,
                state: { backTo },
            });
        } catch (error: any) {
            if (error.response?.status === 409) {
                await refreshPodcasts();
                void loadPodcast();
                return;
            }

            console.error('Failed to subscribe to podcast:', error);
        } finally {
            setSubscribing(false);
        }
    };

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
                <h3>{t('podcast.notFound')}</h3>
                <button className="btn btn-primary" onClick={() => navigate(backTo)}>
                    {t('preview.back')}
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

                    <button className="btn btn-primary" onClick={handleSubscribe} disabled={subscribing}>
                        {subscribing ? t('preview.subscribing') : t('common.subscribe')}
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
                            <span className="podcast-header-stat">{episodes.length} {t('common.episodes')}</span>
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
                                <p>{t('common.noDescription')}</p>
                            )}
                        </div>
                    </div>
                </section>

                <section className="section-reveal section-delay-1">
                    <div className="episode-list podcast-episodes">
                        <div className="section-header podcast-episodes-header">
                            <h3>{t('common.episodes')}</h3>
                            <span className="podcast-header-stat">{episodes.length}</span>
                        </div>

                        {episodes.length === 0 ? (
                            <div className="podcast-episodes-empty">
                                <h3>{t('podcast.noEpisodesYet')}</h3>
                                <p className="empty-state-copy">{t('podcast.noEpisodesCopy')}</p>
                            </div>
                        ) : (
                            visibleItems.map((episode) => (
                                <EpisodeRow
                                    key={episode.id}
                                    episode={episode}
                                    isPlaying={false}
                                    onPlay={() => {}}
                                    onTitleClick={setSelectedEpisode}
                                    showPlayButton={false}
                                />
                            ))
                        )}

                        {hasMore && <div className="list-progress-sentinel" ref={sentinelRef} aria-hidden="true" />}
                    </div>
                </section>

                {hasMore && (
                    <div className="list-load-more-wrap">
                        <button className="btn btn-secondary" onClick={loadMore}>
                            {t('common.loadMore', { visibleCount, totalCount })}
                        </button>
                    </div>
                )}
            </div>

            {selectedEpisode && (
                <EpisodeDescriptionModal
                    episode={selectedEpisode}
                    onClose={() => setSelectedEpisode(null)}
                    showEpisodeActions={false}
                />
            )}
        </>
    );
}

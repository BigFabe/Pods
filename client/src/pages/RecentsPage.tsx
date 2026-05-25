import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { podcastsApi } from '../services/api';
import { useI18n } from '../contexts/I18nContext';
import { usePlayerState, usePlayerControls } from '../contexts/PlayerContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { Episode } from '../types/episode';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import ListenLaterToggleButton from '../components/Library/ListenLaterToggleButton';
import axios from 'axios';
import '../components/Library/Library.css';

export default function RecentsPage() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { t } = useI18n();
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();
    const {
        visibleItems,
        hasMore,
        loadMore,
        sentinelRef,
        visibleCount,
        totalCount,
    } = useProgressiveList(episodes, { initialCount: 25, step: 20, rootMargin: '500px 0px' });

    const loadEpisodes = useCallback(() => {
        podcastsApi.getRecent(200)
            .then(response => setEpisodes(response.data))
            .catch(error => console.error('Failed to load recent episodes:', error))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        loadEpisodes();
    }, [loadEpisodes]);

    useRefreshOnFocus(loadEpisodes, { enabled: !loading, enablePolling: false });

    const handleRefresh = async () => {
        setIsRefreshing(true);
        try {
            await axios.post('/api/podcasts/refresh-all');
            const response = await podcastsApi.getRecent(200);
            setEpisodes(response.data);
        } catch (error) {
            console.error('Error refreshing podcasts:', error);
        } finally {
            setIsRefreshing(false);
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

    return (
        <>
            <div>
                <div className="page-header page-header-split">
                    <div className="page-header-main">
                        <button className="btn btn-ghost btn-icon" onClick={() => navigate('/')}>
                            <ArrowLeft size={24} />
                        </button>
                        <h2>{t('recents.title')}</h2>
                    </div>
                    <button
                        className="btn btn-ghost btn-icon"
                        onClick={handleRefresh}
                        disabled={isRefreshing}
                        title={t('common.refresh')}
                    >
                        <RotateCw size={24} className={isRefreshing ? 'spin-animation' : ''} />
                    </button>
                </div>

                {loading ? (
                    <div className="loading-container">
                        <div className="spinner"></div>
                    </div>
                ) : (
                    <div className="episode-list recent-list list-offset section-reveal">
                        {visibleItems.map((episode) => (
                            <EpisodeRow
                                key={episode.id}
                                episode={episode}
                                isPlaying={currentEpisode?.id === episode.id}
                                onPlay={handlePlay}
                                onTitleClick={handleTitleClick}
                                actionButton={<ListenLaterToggleButton episodeId={episode.id} />}
                            />
                        ))}

                        {hasMore && <div className="list-progress-sentinel" ref={sentinelRef} aria-hidden="true" />}
                    </div>
                )}

                {!loading && hasMore && (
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
                    onEpisodeUpdate={handleEpisodeUpdate}
                />
            )}
        </>
    );
}

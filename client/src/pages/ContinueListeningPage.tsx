import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { podcastsApi } from '../services/api';
import { usePlayerState, usePlayerControls } from '../contexts/PlayerContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { Episode } from '../types/episode';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import ListenLaterToggleButton from '../components/Library/ListenLaterToggleButton';
import '../components/Library/Library.css';

export default function ContinueListeningPage() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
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
    } = useProgressiveList(episodes, { initialCount: 25, step: 20 });

    const loadEpisodes = useCallback(() => {
        podcastsApi.getContinueListening(50)
            .then(response => setEpisodes(response.data))
            .catch(error => console.error('Failed to load continue listening episodes:', error))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        loadEpisodes();
    }, [loadEpisodes]);

    useRefreshOnFocus(loadEpisodes, { enabled: !loading, enablePolling: false });

    const handlePlay = useCallback((episode: Episode) => {
        play(episode);
    }, [play]);

    const handleTitleClick = useCallback((episode: Episode) => {
        setSelectedEpisode(episode);
    }, []);

    const handleEpisodeUpdate = useCallback((updatedEpisode: Episode) => {
        setEpisodes(prev => updatedEpisode.completed
            ? prev.filter((episode) => episode.id !== updatedEpisode.id)
            : prev.map((episode) => episode.id === updatedEpisode.id ? { ...episode, ...updatedEpisode } : episode)
        );
        setSelectedEpisode(updatedEpisode);
    }, []);

    return (
        <>
            <div className="app-shell-page">
                <div className="page-header">
                    <div className="page-header-main">
                        <button className="btn btn-ghost btn-icon" onClick={() => navigate('/')}>
                            <ArrowLeft size={24} />
                        </button>
                        <h2>Weiterhören</h2>
                    </div>
                </div>

                {loading ? (
                    <div className="loading-container">
                        <div className="spinner"></div>
                    </div>
                ) : episodes.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-icon">🎧</div>
                        <h3>Keine begonnenen Episoden</h3>
                        <p className="empty-state-copy">
                            Starte eine Episode, um hier weiterhören zu können.
                        </p>
                    </div>
                ) : (
                    <div className="episode-list continue-list section-reveal">
                        {visibleItems.map((episode) => (
                            <EpisodeRow
                                key={episode.id}
                                episode={episode}
                                isPlaying={currentEpisode?.id === episode.id}
                                onPlay={handlePlay}
                                onTitleClick={handleTitleClick}
                                showTimeLeft
                                actionButton={<ListenLaterToggleButton episodeId={episode.id} />}
                            />
                        ))}

                        {hasMore && <div className="list-progress-sentinel" ref={sentinelRef} aria-hidden="true" />}
                    </div>
                )}

                {!loading && hasMore && (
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

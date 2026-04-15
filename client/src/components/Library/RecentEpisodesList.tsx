import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { podcastsApi } from '../../services/api';
import { usePlayerState, usePlayerControls } from '../../contexts/PlayerContext';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { Episode } from '../../types/episode';
import EpisodeRow from './EpisodeRow';
import EpisodeDescriptionModal from './EpisodeDescriptionModal';
import ListenLaterToggleButton from './ListenLaterToggleButton';
import './Library.css';

export default function RecentEpisodesList() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();

    const loadEpisodes = useCallback(() => {
        podcastsApi.getRecent(5)
            .then(response => setEpisodes(response.data))
            .catch(error => console.error('Failed to load recent episodes:', error))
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

    if (episodes.length === 0) {
        return null;
    }

    return (
        <>
            <div className="episode-list recent-list section-reveal section-delay-1">
                <div className="section-header">
                    <h3>Neue Folgen</h3>
                </div>
                {episodes.map((episode) => (
                    <EpisodeRow
                        key={episode.id}
                        episode={episode}
                        isPlaying={currentEpisode?.id === episode.id}
                        onPlay={handlePlay}
                        onTitleClick={handleTitleClick}
                        actionButton={<ListenLaterToggleButton episodeId={episode.id} />}
                    />
                ))}

                <button
                    type="button"
                    className="section-list-link"
                    onClick={() => navigate('/recents')}
                >
                    Alle neuen Folgen anzeigen <span aria-hidden="true">→</span>
                </button>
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

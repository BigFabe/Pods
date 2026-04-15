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

export default function ContinueListening() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();

    const loadEpisodes = useCallback(() => {
        podcastsApi.getContinueListening(5)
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

    if (loading || episodes.length === 0) {
        return null;
    }

    return (
        <>
            <div className="episode-list continue-list section-reveal">
                <div className="section-header">
                    <h3>Weiterhören</h3>
                </div>
                {episodes.map((episode) => (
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

                <button
                    type="button"
                    className="section-list-link"
                    onClick={() => navigate('/continue')}
                >
                    Alle weiterhören <span aria-hidden="true">→</span>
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

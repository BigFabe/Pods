import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { podcastsApi } from '../../services/api';
import { usePlayerState, usePlayerControls } from '../../contexts/PlayerContext';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { Episode } from '../../types/episode';
import EpisodeRow from './EpisodeRow';
import EpisodeDescriptionModal from './EpisodeDescriptionModal';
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

    useRefreshOnFocus(loadEpisodes, !loading);

    const handlePlay = useCallback((episode: Episode) => {
        play(episode);
    }, [play]);

    const handleTitleClick = useCallback((episode: Episode) => {
        setSelectedEpisode(episode);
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
            <div className="episode-list recent-list">
                <h3 style={{ padding: '1rem 1rem 0.5rem', fontSize: '1.25rem' }}>Neue Folgen</h3>
                {episodes.map((episode) => (
                    <EpisodeRow
                        key={episode.id}
                        episode={episode}
                        isPlaying={currentEpisode?.id === episode.id}
                        onPlay={handlePlay}
                        onTitleClick={handleTitleClick}
                    />
                ))}

                <div
                    style={{
                        padding: '1rem',
                        cursor: 'pointer',
                        textAlign: 'center',
                        color: 'var(--color-text-muted)',
                        fontSize: '0.9rem'
                    }}
                    onClick={() => navigate('/recents')}
                >
                    Alle neuen Folgen anzeigen →
                </div>
            </div>

            {selectedEpisode && (
                <EpisodeDescriptionModal
                    episode={selectedEpisode}
                    onClose={() => setSelectedEpisode(null)}
                />
            )}
        </>
    );
}

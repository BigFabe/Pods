import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookmarkMinus } from 'lucide-react';
import { podcastsApi } from '../../services/api';
import { usePlayerState, usePlayerControls } from '../../contexts/PlayerContext';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { Episode } from '../../types/episode';
import EpisodeRow from './EpisodeRow';
import EpisodeDescriptionModal from './EpisodeDescriptionModal';
import './Library.css';

export default function ListenLater() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();

    const loadEpisodes = useCallback(() => {
        podcastsApi.getListenLater(5)
            .then(response => setEpisodes(response.data))
            .catch(error => console.error('Failed to load listen later episodes:', error))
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

    const handleRemove = useCallback(async (episodeId: number) => {
        try {
            await podcastsApi.removeFromListenLater(episodeId);
            setEpisodes(prev => prev.filter(ep => ep.id !== episodeId));
        } catch (error) {
            console.error('Failed to remove from listen later:', error);
        }
    }, []);

    if (loading || episodes.length === 0) {
        return null;
    }

    return (
        <>
            <div className="episode-list listen-later-list">
                <h3 style={{ padding: '1rem 1rem 0.5rem', fontSize: '1.25rem' }}>Später Hören</h3>
                {episodes.map((episode) => (
                    <EpisodeRow
                        key={episode.id}
                        episode={episode}
                        isPlaying={currentEpisode?.id === episode.id}
                        onPlay={handlePlay}
                        onTitleClick={handleTitleClick}
                        actionButton={
                            <button
                                className="btn-icon btn-ghost listen-later-remove"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemove(episode.id);
                                }}
                                title="Aus Später Hören entfernen"
                            >
                                <BookmarkMinus size={20} />
                            </button>
                        }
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
                    onClick={() => navigate('/listen-later')}
                >
                    Alle anzeigen →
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

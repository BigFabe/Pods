import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, BookmarkMinus } from 'lucide-react';
import { podcastsApi } from '../services/api';
import { usePlayerState, usePlayerControls } from '../contexts/PlayerContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { Episode } from '../types/episode';
import Navbar from '../components/Navbar/Navbar';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import '../components/Library/Library.css';

export default function ListenLaterPage() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();

    const loadEpisodes = useCallback(() => {
        podcastsApi.getListenLater(50)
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

    const handleRemoveFromModal = async (episodeId: number) => {
        await handleRemove(episodeId);
        setSelectedEpisode(null);
    };

    return (
        <>
            <Navbar />
            <main className="main-content">
                <div className="container">
                    <div className="page-header">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <button className="btn btn-ghost btn-icon" onClick={() => navigate(-1)}>
                                <ArrowLeft size={24} />
                            </button>
                            <h2>Später Hören</h2>
                        </div>
                    </div>

                    {loading ? (
                        <div className="loading-container">
                            <div className="spinner"></div>
                        </div>
                    ) : episodes.length === 0 ? (
                        <div className="empty-state">
                            <div className="empty-icon">🔖</div>
                            <h3>Keine Episoden gespeichert</h3>
                            <p style={{ color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                                Klicke auf das Lesezeichen-Symbol bei einer Episode, um sie hier zu speichern.
                            </p>
                        </div>
                    ) : (
                        <div className="episode-list listen-later-list" style={{ marginTop: '1rem' }}>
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
                        </div>
                    )}
                </div>
            </main>

            {selectedEpisode && (
                <EpisodeDescriptionModal
                    episode={selectedEpisode}
                    onClose={() => setSelectedEpisode(null)}
                    showListenLater={true}
                    isInListenLater={true}
                    onToggleListenLater={() => handleRemoveFromModal(selectedEpisode.id)}
                />
            )}
        </>
    );
}

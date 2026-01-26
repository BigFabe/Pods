import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { podcastsApi } from '../services/api';
import { usePlayerState, usePlayerControls } from '../contexts/PlayerContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { Episode } from '../types/episode';
import Navbar from '../components/Navbar/Navbar';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import '../components/Library/Library.css';

export default function ContinueListeningPage() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();

    const loadEpisodes = useCallback(() => {
        podcastsApi.getContinueListening(50)
            .then(response => setEpisodes(response.data))
            .catch(error => console.error('Failed to load continue listening episodes:', error))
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
                            <p style={{ color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                                Starte eine Episode, um hier weiterhören zu können.
                            </p>
                        </div>
                    ) : (
                        <div className="episode-list continue-list" style={{ marginTop: '1rem' }}>
                            {episodes.map((episode) => (
                                <EpisodeRow
                                    key={episode.id}
                                    episode={episode}
                                    isPlaying={currentEpisode?.id === episode.id}
                                    onPlay={handlePlay}
                                    onTitleClick={handleTitleClick}
                                    showTimeLeft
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
                />
            )}
        </>
    );
}

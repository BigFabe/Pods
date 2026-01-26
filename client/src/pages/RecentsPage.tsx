import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, RotateCw } from 'lucide-react';
import { podcastsApi } from '../services/api';
import { usePlayerState, usePlayerControls } from '../contexts/PlayerContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { Episode } from '../types/episode';
import Navbar from '../components/Navbar/Navbar';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import axios from 'axios';
import '../components/Library/Library.css';

export default function RecentsPage() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();

    const loadEpisodes = useCallback(() => {
        podcastsApi.getRecent(50)
            .then(response => setEpisodes(response.data))
            .catch(error => console.error('Failed to load recent episodes:', error))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        loadEpisodes();
    }, [loadEpisodes]);

    useRefreshOnFocus(loadEpisodes, !loading);

    const handleRefresh = async () => {
        setIsRefreshing(true);
        try {
            await axios.post('/api/podcasts/refresh-all');
            const response = await podcastsApi.getRecent(50);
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

    return (
        <>
            <Navbar />
            <main className="main-content">
                <div className="container">
                    <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                            <button className="btn btn-ghost btn-icon" onClick={() => navigate(-1)}>
                                <ArrowLeft size={24} />
                            </button>
                            <h2>Neue Folgen</h2>
                        </div>
                        <button
                            className="btn btn-ghost btn-icon"
                            onClick={handleRefresh}
                            disabled={isRefreshing}
                            title="Aktualisieren"
                        >
                            <RotateCw size={24} className={isRefreshing ? "spin-animation" : ""} />
                        </button>
                    </div>

                    {loading ? (
                        <div className="loading-container">
                            <div className="spinner"></div>
                        </div>
                    ) : (
                        <div className="episode-list recent-list" style={{ marginTop: '1rem' }}>
                            {episodes.map((episode) => (
                                <EpisodeRow
                                    key={episode.id}
                                    episode={episode}
                                    isPlaying={currentEpisode?.id === episode.id}
                                    onPlay={handlePlay}
                                    onTitleClick={handleTitleClick}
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

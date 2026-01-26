import { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { podcastsApi } from '../services/api';
import { usePlayerState, usePlayerControls } from '../contexts/PlayerContext';
import { Episode } from '../types/episode';
import Navbar from '../components/Navbar/Navbar';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import '../components/Library/Library.css';

interface Podcast {
    id: number;
    title: string;
    description: string;
    image_url: string;
    author: string;
}

export default function PodcastPage() {
    const { podcastId } = useParams<{ podcastId: string }>();
    const [podcast, setPodcast] = useState<Podcast | null>(null);
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const navigate = useNavigate();

    useEffect(() => {
        loadPodcast();
    }, [podcastId]);

    const loadPodcast = async () => {
        if (!podcastId) {
            setLoading(false);
            return;
        }
        try {
            const [podcastResponse, episodesResponse] = await Promise.all([
                podcastsApi.getById(Number(podcastId)),
                podcastsApi.getEpisodes(Number(podcastId))
            ]);
            setPodcast(podcastResponse.data);

            // Add podcast info to episodes for EpisodeRow
            const episodesWithPodcastInfo = episodesResponse.data.map((ep: Episode) => ({
                ...ep,
                podcast_id: podcastResponse.data.id,
                podcast_title: podcastResponse.data.title,
                podcast_image: podcastResponse.data.image_url
            }));
            setEpisodes(episodesWithPodcastInfo);
        } catch (error) {
            console.error('Failed to load podcast:', error);
            setPodcast(null);
        } finally {
            setLoading(false);
        }
    };

    const handleUnsubscribe = async () => {
        if (!podcast || !confirm('Podcast wirklich löschen?')) return;

        try {
            await podcastsApi.unsubscribe(podcast.id);
            navigate('/');
        } catch (error) {
            console.error('Failed to unsubscribe:', error);
        }
    };

    const handlePlay = useCallback((episode: Episode) => {
        play(episode);
    }, [play]);

    const handleTitleClick = useCallback((episode: Episode) => {
        setSelectedEpisode(episode);
    }, []);

    if (loading) {
        return (
            <>
                <Navbar />
                <div className="loading-container">
                    <div className="spinner"></div>
                </div>
            </>
        );
    }

    if (!podcast) {
        return (
            <>
                <Navbar />
                <div className="empty-state">
                    <h3>Podcast nicht gefunden</h3>
                    <button className="btn btn-primary" onClick={() => navigate('/')}>
                        Zurück zur Übersicht
                    </button>
                </div>
            </>
        );
    }

    return (
        <>
            <Navbar />
            <main className="main-content">
                <div className="container">
                    <div className="podcast-header">
                        <img src={podcast.image_url} alt={podcast.title} className="podcast-header-image" />
                        <div className="podcast-header-info">
                            <h2>{podcast.title}</h2>
                            <p className="podcast-header-author">{podcast.author}</p>
                            <p className="podcast-header-description">{podcast.description}</p>
                            <div className="podcast-header-actions">
                                <button className="btn btn-secondary" onClick={handleUnsubscribe}>
                                    Löschen
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="episode-list" style={{ marginTop: '2rem' }}>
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

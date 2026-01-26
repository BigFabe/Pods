import { useEffect, useState } from 'react';
import { podcastsApi } from '../../services/api';
import { useNavigate } from 'react-router-dom';
import './Library.css';

interface Podcast {
    id: number;
    title: string;
    description: string;
    image_url: string;
    author: string;
}

export default function PodcastGrid() {
    const [podcasts, setPodcasts] = useState<Podcast[]>([]);
    const [loading, setLoading] = useState(true);
    const navigate = useNavigate();

    useEffect(() => {
        loadPodcasts();
    }, []);

    const loadPodcasts = async () => {
        try {
            const response = await podcastsApi.getAll();
            setPodcasts(response.data);
        } catch (error) {
            console.error('Failed to load podcasts:', error);
        } finally {
            setLoading(false);
        }
    };

    const handlePodcastClick = (podcastId: number) => {
        navigate(`/podcast/${podcastId}`);
    };

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
            </div>
        );
    }

    if (podcasts.length === 0) {
        return (
            <div className="empty-state">
                <div className="empty-icon">🎙️</div>
                <h3>Noch keine Podcasts</h3>
                <p>Füge deinen ersten Podcast hinzu, um loszulegen!</p>
                <button className="btn btn-primary" onClick={() => navigate('/add')}>
                    Podcast hinzufügen
                </button>
            </div>
        );
    }

    return (
        <div className="podcast-grid grid grid-3">
            {podcasts.map((podcast) => (
                <div
                    key={podcast.id}
                    className="podcast-card card card-interactive fade-in"
                    onClick={() => handlePodcastClick(podcast.id)}
                >
                    <div className="podcast-image">
                        <img src={podcast.image_url} alt={podcast.title} />
                    </div>
                    <div className="podcast-info">
                        <h3 className="podcast-title">{podcast.title}</h3>
                        <p className="podcast-author">{podcast.author}</p>
                    </div>
                </div>
            ))}
        </div>
    );
}

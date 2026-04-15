import { useNavigate } from 'react-router-dom';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import ProgressiveImage from '../Common/ProgressiveImage';
import type { PodcastSummary } from '../../types/podcast';
import './Library.css';

type PodcastGridProps = {
    podcasts: PodcastSummary[];
    loading: boolean;
};

export default function PodcastGrid({ podcasts, loading }: PodcastGridProps) {
    const navigate = useNavigate();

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
        <div className="podcast-grid grid grid-3 section-reveal section-delay-3">
            {podcasts.map((podcast) => {
                const artworkSrc = getOptimizedImageUrl(podcast.image_url, 320) || '/icon-192.png';
                const artworkPlaceholder = getOptimizedImageUrl(podcast.image_url, 48) || '/icon-192.png';
                const artworkSrcSet = getOptimizedImageSrcSet(podcast.image_url, [160, 240, 320, 480]);

                return (
                    <div
                        key={podcast.id}
                        className="podcast-card card card-interactive"
                        onClick={() => handlePodcastClick(podcast.id)}
                    >
                        <div className="podcast-image">
                            <ProgressiveImage
                                src={artworkSrc}
                                placeholderSrc={artworkPlaceholder}
                                srcSet={artworkSrcSet}
                                sizes="(max-width: 768px) calc(50vw - 2rem), (max-width: 1100px) calc(33vw - 2rem), 220px"
                                alt={podcast.title}
                                loading="lazy"
                                decoding="async"
                                fetchPriority="low"
                                width={320}
                                height={320}
                            />
                        </div>
                        <div className="podcast-info">
                            <h3 className="podcast-title">{podcast.title}</h3>
                            <p className="podcast-author">{podcast.author}</p>
                        </div>
                    </div>
                );
            })}
        </div>
    );
}

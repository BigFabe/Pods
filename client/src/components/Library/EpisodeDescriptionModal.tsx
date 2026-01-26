import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { X, Bookmark, BookmarkCheck, RotateCcw } from 'lucide-react';
import { podcastsApi, progressApi } from '../../services/api';
import './EpisodeDescriptionModal.css';

interface Episode {
    id: number;
    title: string;
    description?: string;
    podcast_id?: number;
    podcast_title?: string;
    podcast_image?: string;
    image_url?: string;
    current_time?: number;
    duration?: number;
    progress_duration?: number;
    completed?: boolean;
}

interface Props {
    episode: Episode;
    onClose: () => void;
    showListenLater?: boolean;
    isInListenLater?: boolean;
    onToggleListenLater?: () => void;
    onProgressReset?: () => void;
}

export default function EpisodeDescriptionModal({
    episode,
    onClose,
    showListenLater = true,
    isInListenLater: initialIsInListenLater,
    onToggleListenLater,
    onProgressReset
}: Props) {
    const navigate = useNavigate();
    const episodeImage = episode.image_url || episode.podcast_image || '/icon-192.png';
    const [isInListenLater, setIsInListenLater] = useState(initialIsInListenLater ?? false);
    const [isLoading, setIsLoading] = useState(initialIsInListenLater === undefined);
    const [hasProgress, setHasProgress] = useState(
        (episode.current_time && episode.current_time > 0) || episode.completed || false
    );

    // Check if episode is in listen later (only if not passed as prop)
    useEffect(() => {
        if (initialIsInListenLater === undefined) {
            podcastsApi.isInListenLater(episode.id)
                .then(res => {
                    setIsInListenLater(res.data.isInListenLater);
                    setIsLoading(false);
                })
                .catch(() => {
                    setIsInListenLater(false);
                    setIsLoading(false);
                });
        }
    }, [episode.id, initialIsInListenLater]);

    const handleToggleListenLater = async () => {
        if (onToggleListenLater) {
            // Use external handler (e.g., for ListenLaterPage)
            onToggleListenLater();
            return;
        }

        try {
            if (isInListenLater) {
                await podcastsApi.removeFromListenLater(episode.id);
                setIsInListenLater(false);
            } else {
                await podcastsApi.addToListenLater(episode.id);
                setIsInListenLater(true);
            }
        } catch (error) {
            console.error('Failed to toggle listen later:', error);
        }
    };

    const handleResetProgress = async () => {
        try {
            await progressApi.reset(episode.id);
            setHasProgress(false);
            if (onProgressReset) {
                onProgressReset();
            }
        } catch (error) {
            console.error('Failed to reset progress:', error);
        }
    };

    return (
        <div className="description-modal-overlay" onClick={onClose}>
            <div className="description-modal glass" onClick={e => e.stopPropagation()}>
                <button
                    className="description-close"
                    onClick={onClose}
                    aria-label="Schließen"
                >
                    <X size={24} />
                </button>

                <div className="description-header">
                    <img
                        src={episodeImage}
                        alt={episode.title}
                        className="description-image"
                    />
                    <div className="description-meta">
                        <h3>{episode.title}</h3>
                        {episode.podcast_title && (
                            <p
                                className="description-podcast"
                                style={{ cursor: 'pointer' }}
                                onClick={() => {
                                    if (episode.podcast_id) {
                                        onClose();
                                        navigate(`/podcast/${episode.podcast_id}`);
                                    }
                                }}
                            >
                                {episode.podcast_title}
                            </p>
                        )}

                        <div className="description-actions">
                            {showListenLater && !isLoading && (
                                <button
                                    className={`btn btn-secondary listen-later-modal-btn ${isInListenLater ? 'active' : ''}`}
                                    onClick={handleToggleListenLater}
                                >
                                    {isInListenLater ? (
                                        <>
                                            <BookmarkCheck size={18} />
                                            <span>Gespeichert</span>
                                        </>
                                    ) : (
                                        <>
                                            <Bookmark size={18} />
                                            <span>Später Hören</span>
                                        </>
                                    )}
                                </button>
                            )}

                            {hasProgress && (
                                <button
                                    className="btn btn-secondary reset-progress-modal-btn"
                                    onClick={handleResetProgress}
                                >
                                    <RotateCcw size={18} />
                                    <span>Zurücksetzen</span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                <div className="description-content">
                    {episode.description ? (
                        <div dangerouslySetInnerHTML={{ __html: episode.description }} />
                    ) : (
                        <p className="description-empty">Keine Beschreibung verfügbar</p>
                    )}
                </div>
            </div>
        </div>
    );
}

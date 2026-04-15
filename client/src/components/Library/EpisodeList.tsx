import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { Play, Pause, Clock, Calendar, CheckCircle2 } from 'lucide-react';
import { podcastsApi } from '../../services/api';
import { usePlayerState, usePlayerControls } from '../../contexts/PlayerContext';
import { Episode } from '../../types/episode';
import { formatDuration, formatRelativeDate, getProgress } from '../../utils/formatting';
import EpisodeDescriptionModal from './EpisodeDescriptionModal';
import './Library.css';

export default function EpisodeList() {
    const { podcastId } = useParams<{ podcastId: string }>();
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();

    useEffect(() => {
        if (podcastId) {
            podcastsApi.getEpisodes(Number(podcastId))
                .then(response => setEpisodes(response.data))
                .catch(error => console.error('Failed to load episodes:', error))
                .finally(() => setLoading(false));
        }
    }, [podcastId]);

    const handlePlay = useCallback((episode: Episode) => {
        play(episode);
    }, [play]);

    const handleProgressReset = useCallback((episodeId: number) => {
        setEpisodes(prev => prev.map(ep =>
            ep.id === episodeId
                ? { ...ep, current_time: undefined, completed: false }
                : ep
        ));
    }, []);

    const handleEpisodeUpdate = useCallback((updatedEpisode: Episode) => {
        setEpisodes(prev => prev.map((episode) =>
            episode.id === updatedEpisode.id ? { ...episode, ...updatedEpisode } : episode
        ));
        setSelectedEpisode(updatedEpisode);
    }, []);

    if (loading) {
        return (
            <div className="loading-container">
                <div className="spinner"></div>
            </div>
        );
    }

    return (
        <>
            <div className="episode-list">
                {episodes.map((episode) => {
                    const progress = getProgress(episode.current_time, episode.duration);
                    const isPlaying = currentEpisode?.id === episode.id;

                    return (
                        <div
                            key={episode.id}
                            className={`episode-row ${isPlaying ? 'playing' : ''}`}
                            onClick={() => setSelectedEpisode(episode)}
                        >
                            <button
                                type="button"
                                className="play-button-small"
                                onClick={(event) => {
                                    event.stopPropagation();
                                    handlePlay(episode);
                                }}
                            >
                                {isPlaying ? (
                                    <Pause size={18} strokeWidth={2.4} />
                                ) : (
                                    <Play size={18} strokeWidth={2.4} fill="currentColor" />
                                )}
                            </button>

                            <div
                                className="episode-info episode-info-clickable"
                                onClick={() => setSelectedEpisode(episode)}
                            >
                                <h4 className="episode-title line-clamp-1">{episode.title}</h4>
                                <div className="episode-meta-row">
                                    <span className="meta-item flex-center">
                                        <Clock size={12} /> {formatDuration(episode.duration)}
                                    </span>
                                    <span className="meta-dot">•</span>
                                    <span className="meta-item flex-center">
                                        <Calendar size={12} /> {formatRelativeDate(episode.pub_date)}
                                    </span>
                                    {episode.completed && (
                                        <>
                                            <span className="meta-dot">•</span>
                                            <span className="completed-badge flex-center">
                                                <CheckCircle2 size={12} /> Gehört
                                            </span>
                                        </>
                                    )}
                                </div>
                            </div>

                            {progress > 0 && !episode.completed && (
                                <div className="mini-progress-ring">
                                    <div className="progress-bar-slim">
                                        <div
                                            className="progress-fill"
                                            style={{ width: `${progress}%` }}
                                        />
                                    </div>
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>

            {selectedEpisode && (
                <EpisodeDescriptionModal
                    episode={selectedEpisode}
                    onClose={() => setSelectedEpisode(null)}
                    onEpisodeUpdate={handleEpisodeUpdate}
                    onProgressReset={() => handleProgressReset(selectedEpisode.id)}
                />
            )}
        </>
    );
}

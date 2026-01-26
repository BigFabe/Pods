import { useEffect, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import { PlayCircle, PauseCircle, Clock, Calendar, CheckCircle2 } from 'lucide-react';
import { podcastsApi } from '../../services/api';
import { usePlayerState, usePlayerControls } from '../../contexts/PlayerContext';
import { formatDuration, formatRelativeDate, getProgress } from '../../utils/formatting';
import EpisodeDescriptionModal from './EpisodeDescriptionModal';
import './Library.css';

interface Episode {
    id: number;
    title: string;
    description: string;
    audio_url: string;
    podcast_id?: number;
    duration: number;
    pub_date: string;
    current_time?: number;
    completed?: boolean;
}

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
                        <div key={episode.id} className={`episode-row ${isPlaying ? 'playing' : ''}`}>
                            <button
                                className="play-button-small"
                                onClick={() => handlePlay(episode)}
                            >
                                {isPlaying ? (
                                    <PauseCircle size={32} className="text-accent" fill="currentColor" />
                                ) : (
                                    <PlayCircle size={32} className="text-muted hover:text-accent" />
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
                    onProgressReset={() => handleProgressReset(selectedEpisode.id)}
                />
            )}
        </>
    );
}

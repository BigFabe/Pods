import React, { memo, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PlayCircle, PauseCircle, Clock, Calendar, CheckCircle2 } from 'lucide-react';
import { Episode } from '../../types/episode';
import { formatDuration, formatRelativeDate, formatTimeLeft, getProgress } from '../../utils/formatting';

interface EpisodeRowProps {
    episode: Episode;
    isPlaying: boolean;
    onPlay: (episode: Episode) => void;
    onTitleClick: (episode: Episode) => void;
    showTimeLeft?: boolean;
    actionButton?: ReactNode;
}

const EpisodeRow = memo(function EpisodeRow({
    episode,
    isPlaying,
    onPlay,
    onTitleClick,
    showTimeLeft = false,
    actionButton
}: EpisodeRowProps) {
    const navigate = useNavigate();
    const duration = episode.progress_duration || episode.duration;
    const progress = getProgress(episode.current_time, duration);
    const displayImage = episode.image_url || episode.podcast_image;

    const handlePodcastClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (episode.podcast_id) {
            navigate(`/podcast/${episode.podcast_id}`);
        }
    };

    return (
        <div className={`episode-row episode-card-row ${isPlaying ? 'playing' : ''}`}>
            <div className="episode-image-container">
                {displayImage ? (
                    <img
                        src={displayImage}
                        alt=""
                        className="episode-image"
                        loading="lazy"
                    />
                ) : (
                    <div className="episode-image-placeholder" />
                )}
                {progress > 0 && !episode.completed && (
                    <div className="episode-image-progress">
                        <div
                            className="episode-image-progress-fill"
                            style={{ width: `${progress}%` }}
                        />
                    </div>
                )}
            </div>

            <div className="episode-info">
                <span
                    className="podcast-name"
                    style={{ cursor: 'pointer' }}
                    onClick={handlePodcastClick}
                >
                    {episode.podcast_title}
                </span>
                <h4
                    className="episode-title line-clamp-2"
                    style={{ cursor: 'pointer' }}
                    onClick={() => onTitleClick(episode)}
                >
                    {episode.title}
                </h4>
                <div className="episode-meta-row">
                    <span className="meta-item flex-center">
                        <Calendar size={12} /> {formatRelativeDate(episode.pub_date)}
                    </span>
                    <span className="meta-dot">•</span>
                    <span className="meta-item flex-center">
                        <Clock size={12} />{' '}
                        {showTimeLeft && episode.current_time
                            ? formatTimeLeft(episode.current_time, duration)
                            : formatDuration(duration)}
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

            {actionButton}

            <button
                className="play-button-card"
                onClick={() => onPlay(episode)}
            >
                {isPlaying ? (
                    <PauseCircle size={40} className="text-accent" fill="currentColor" />
                ) : (
                    <PlayCircle size={40} className="text-muted hover:text-accent" />
                )}
            </button>
        </div>
    );
});

export default EpisodeRow;

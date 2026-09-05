import React, { memo, ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Play, Pause, Clock, Calendar, CheckCircle2 } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import { Episode } from '../../types/episode';
import { formatDuration, formatRelativeDate, formatTimeLeft, getProgress } from '../../utils/formatting';
import { getOptimizedImageUrl } from '../../utils/image';
import { isAdFree } from '../../utils/adBlocker';
import ProgressiveImage from '../Common/ProgressiveImage';

interface EpisodeRowProps {
    episode: Episode;
    isPlaying: boolean;
    onPlay: (episode: Episode) => void;
    onTitleClick: (episode: Episode) => void;
    showTimeLeft?: boolean;
    actionButton?: ReactNode;
    showPlayButton?: boolean;
}

const EpisodeRow = memo(function EpisodeRow({
    episode,
    isPlaying,
    onPlay,
    onTitleClick,
    showTimeLeft = false,
    actionButton,
    showPlayButton = true
}: EpisodeRowProps) {
    const navigate = useNavigate();
    const { locale, t } = useI18n();
    const duration = episode.progress_duration || episode.duration;
    const progress = getProgress(episode.current_time, duration);
    const imageSource = episode.image_url || episode.podcast_image;
    const displayImage = getOptimizedImageUrl(imageSource, 160);
    const displayImageFallback = episode.podcast_image && episode.image_url && episode.podcast_image !== episode.image_url
        ? getOptimizedImageUrl(episode.podcast_image, 160)
        : undefined;

    const handlePodcastClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        if (episode.podcast_id) {
            navigate(`/podcast/${episode.podcast_id}`);
        }
    };

    const handlePlayClick = (e: React.MouseEvent<HTMLButtonElement>) => {
        e.stopPropagation();
        onPlay(episode);
    };

    return (
        <div
            className={`episode-row episode-card-row ${isPlaying ? 'playing' : ''}`}
            onClick={() => onTitleClick(episode)}
        >
            <div className="episode-image-container">
                {displayImage ? (
                    <ProgressiveImage
                        src={displayImage}
                        fallbackSrc={displayImageFallback}
                        alt=""
                        className="episode-image"
                        sizes="56px"
                        loading="lazy"
                        decoding="async"
                        fetchPriority="low"
                        width={64}
                        height={64}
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
                    className={`podcast-name${episode.podcast_id ? ' podcast-name-link' : ''}`}
                    onClick={handlePodcastClick}
                >
                    {episode.podcast_title}
                </span>
                <h4
                    className="episode-title line-clamp-2 episode-title-clickable"
                    onClick={() => onTitleClick(episode)}
                >
                    {episode.title}
                </h4>
                <div className="episode-meta-row">
                    <span className="meta-item flex-center">
                        <Calendar size={12} /> {formatRelativeDate(episode.pub_date, locale)}
                    </span>
                    <span className="meta-dot">•</span>
                    <span className="meta-item flex-center">
                        <Clock size={12} />{' '}
                        {showTimeLeft && episode.current_time
                            ? formatTimeLeft(episode.current_time, duration, locale)
                            : formatDuration(duration)}
                    </span>
                    {isAdFree(episode) && (
                        <>
                            <span className="meta-dot">•</span>
                            <span className="noad-badge">No Ads</span>
                        </>
                    )}
                    {episode.completed && (
                        <>
                            <span className="meta-dot">•</span>
                            <span className="completed-badge flex-center">
                                <CheckCircle2 size={12} /> {t('completed.badge')}
                            </span>
                        </>
                    )}
                </div>
            </div>

            {actionButton ? (
                <div className="episode-row-action" onClick={(e) => e.stopPropagation()}>
                    {actionButton}
                </div>
            ) : null}

            {showPlayButton ? (
                <button
                    type="button"
                    className="play-button-card"
                    onClick={handlePlayClick}
                    aria-label={isPlaying ? t('common.pause') : t('common.play')}
                >
                    {isPlaying ? (
                        <Pause size={18} strokeWidth={2.4} />
                    ) : (
                        <Play size={18} strokeWidth={2.4} fill="currentColor" />
                    )}
                </button>
            ) : null}
        </div>
    );
});

export default EpisodeRow;

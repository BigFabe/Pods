import { useEffect, useState } from 'react';
import { ArrowRight, Pause, Play } from 'lucide-react';
import { Link } from 'react-router-dom';
import FailedEpisodeNotice from '../components/Library/FailedEpisodeNotice';
import RecentEpisodesShowcase from '../components/Library/RecentEpisodesShowcase';
import ProgressiveImage from '../components/Common/ProgressiveImage';
import { useI18n } from '../contexts/I18nContext';
import { useEpisodePlayback } from '../contexts/PlayerContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { podcastsApi } from '../services/api';
import type { Episode } from '../types/episode';
import { getOptimizedImageUrl } from '../utils/image';
import { formatTimeLeft, getProgress } from '../utils/formatting';

function ContinueListening() {
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const { playingId, handlePlay } = useEpisodePlayback();
    const { t, locale } = useI18n();

    const refresh = () => {
        podcastsApi.getContinueListening(4)
            .then(({ data }) => setEpisodes(data))
            .catch(error => console.error('Could not refresh listening progress', error));
    };
    useEffect(refresh, []);
    useRefreshOnFocus(refresh, { enablePolling: false });

    if (!episodes.length) return null;
    return (
        <section className="resume-section">
            <Link to="/continue" className="resume-heading">
                <h2>{t('continue.title')}</h2><ArrowRight size={19} aria-hidden="true" />
            </Link>
            <div className="resume-track">
                {episodes.map(episode => {
                    const playing = playingId === episode.id;
                    const duration = episode.progress_duration || episode.duration;
                    const position = episode.current_time || 0;
                    const image = episode.image_url || episode.podcast_image;
                    return (
                        <button key={episode.id} type="button" className="resume-card"
                            data-playing={playing} onClick={() => handlePlay(episode)}
                            aria-label={`${t(playing ? 'common.pause' : 'common.play')} · ${episode.title} · ${formatTimeLeft(position, duration, locale)}`}>
                            <ProgressiveImage src={getOptimizedImageUrl(image, 96) || '/icon-192.png'}
                                fallbackSrc={image} alt="" width={36} height={36} />
                            <span className="resume-show line-clamp-1">{episode.podcast_title}</span>
                            <span className="resume-play">
                                {playing ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}
                            </span>
                            <strong className="line-clamp-2">{episode.title}</strong>
                            <span className="resume-time">
                                <span><span style={{ transform: `scaleX(${getProgress(position, duration) / 100})` }} /></span>
                                {formatTimeLeft(position, duration, locale)}
                            </span>
                        </button>
                    );
                })}
            </div>
        </section>
    );
}

export default function HomePage() {
    return (
        <div className="home-layout">
            <FailedEpisodeNotice />
            <ContinueListening />
            <RecentEpisodesShowcase />
        </div>
    );
}

import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { podcastsApi } from '../../services/api';
import { useServerSettings } from '../../contexts/ServerSettingsContext';
import { usePlayerState, usePlayerTime, usePlayerControls } from '../../contexts/PlayerContext';
import { useRefreshOnFocus } from '../../hooks/useRefreshOnFocus';
import { Episode } from '../../types/episode';
import EpisodeRow from './EpisodeRow';
import EpisodeDescriptionModal from './EpisodeDescriptionModal';
import ListenLaterToggleButton from './ListenLaterToggleButton';
import './Library.css';

export default function ListenLater() {
    const { completionThresholdPercent } = useServerSettings();
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { currentTime, duration } = usePlayerTime();
    const { play } = usePlayerControls();
    const navigate = useNavigate();

    const loadEpisodes = useCallback(() => {
        podcastsApi.getListenLater(5)
            .then(response => setEpisodes(response.data))
            .catch(error => console.error('Failed to load listen later episodes:', error))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => {
        loadEpisodes();
    }, [loadEpisodes]);

    useEffect(() => {
        if (!currentEpisode || duration <= 0 || currentTime < duration * (completionThresholdPercent / 100)) {
            return;
        }

        setEpisodes(prev => prev.some(ep => ep.id === currentEpisode.id)
            ? prev.filter(ep => ep.id !== currentEpisode.id)
            : prev);
        setSelectedEpisode(prev => prev?.id === currentEpisode.id ? null : prev);
    }, [completionThresholdPercent, currentEpisode, currentTime, duration]);

    useRefreshOnFocus(loadEpisodes, { enabled: !loading, enablePolling: false });

    const handlePlay = useCallback((episode: Episode) => {
        play(episode);
    }, [play]);

    const handleTitleClick = useCallback((episode: Episode) => {
        setSelectedEpisode(episode);
    }, []);

    const handleEpisodeUpdate = useCallback((updatedEpisode: Episode) => {
        setEpisodes(prev => updatedEpisode.completed
            ? prev.filter((episode) => episode.id !== updatedEpisode.id)
            : prev.map((episode) => episode.id === updatedEpisode.id ? { ...episode, ...updatedEpisode } : episode)
        );
        setSelectedEpisode(updatedEpisode);
    }, []);

    if (loading || episodes.length === 0) {
        return null;
    }

    return (
        <>
            <div className="episode-list listen-later-list section-reveal section-delay-1">
                <div className="section-header">
                    <h3>Später Hören</h3>
                </div>
                {episodes.map((episode) => (
                    <EpisodeRow
                        key={episode.id}
                        episode={episode}
                        isPlaying={currentEpisode?.id === episode.id}
                        onPlay={handlePlay}
                        onTitleClick={handleTitleClick}
                        actionButton={
                            <ListenLaterToggleButton
                                episodeId={episode.id}
                                initialIsInListenLater
                                onChange={(isInListenLater) => {
                                    if (!isInListenLater) {
                                        setEpisodes(prev => prev.filter(ep => ep.id !== episode.id));
                                    }
                                }}
                            />
                        }
                    />
                ))}

                <button
                    type="button"
                    className="section-list-link"
                    onClick={() => navigate('/listen-later')}
                >
                    Alle anzeigen <span aria-hidden="true">→</span>
                </button>
            </div>

            {selectedEpisode && (
                <EpisodeDescriptionModal
                    episode={selectedEpisode}
                    onClose={() => setSelectedEpisode(null)}
                    onEpisodeUpdate={handleEpisodeUpdate}
                />
            )}
        </>
    );
}

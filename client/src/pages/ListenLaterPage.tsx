import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { podcastsApi } from '../services/api';
import { useI18n } from '../contexts/I18nContext';
import { useServerSettings } from '../contexts/ServerSettingsContext';
import { usePlayerState, usePlayerTime, usePlayerControls } from '../contexts/PlayerContext';
import { useRefreshOnFocus } from '../hooks/useRefreshOnFocus';
import { useProgressiveList } from '../hooks/useProgressiveList';
import { Episode } from '../types/episode';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import ListenLaterToggleButton from '../components/Library/ListenLaterToggleButton';
import '../components/Library/Library.css';

export default function ListenLaterPage() {
    const { completionThresholdPercent } = useServerSettings();
    const { t } = useI18n();
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(true);
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const { currentEpisode } = usePlayerState();
    const { currentTime, duration } = usePlayerTime();
    const { play } = usePlayerControls();
    const navigate = useNavigate();
    const {
        visibleItems,
        hasMore,
        loadMore,
        sentinelRef,
        visibleCount,
        totalCount,
    } = useProgressiveList(episodes, { initialCount: 25, step: 20 });

    const loadEpisodes = useCallback(() => {
        podcastsApi.getListenLater(50)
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

    const handleRemove = useCallback(async (episodeId: number) => {
        try {
            await podcastsApi.removeFromListenLater(episodeId);
            setEpisodes(prev => prev.filter(ep => ep.id !== episodeId));
        } catch (error) {
            console.error('Failed to remove from listen later:', error);
        }
    }, []);

    const handleRemoveFromModal = async (episodeId: number) => {
        await handleRemove(episodeId);
        setSelectedEpisode(null);
    };

    const handleEpisodeUpdate = useCallback((updatedEpisode: Episode) => {
        setEpisodes(prev => updatedEpisode.completed
            ? prev.filter((episode) => episode.id !== updatedEpisode.id)
            : prev.map((episode) => episode.id === updatedEpisode.id ? { ...episode, ...updatedEpisode } : episode)
        );
        setSelectedEpisode(updatedEpisode);
    }, []);

    return (
        <>
            <div className="app-shell-page">
                <div className="page-header">
                    <div className="page-header-main">
                        <button className="btn btn-ghost btn-icon" onClick={() => navigate('/')}>
                            <ArrowLeft size={24} />
                        </button>
                        <h2>{t('listenLater.title')}</h2>
                    </div>
                </div>

                {loading ? (
                    <div className="loading-container">
                        <div className="spinner"></div>
                    </div>
                ) : episodes.length === 0 ? (
                    <div className="empty-state">
                        <div className="empty-icon">🔖</div>
                        <h3>{t('listenLater.emptyTitle')}</h3>
                        <p className="empty-state-copy">{t('listenLater.emptyCopy')}</p>
                    </div>
                ) : (
                    <div className="episode-list listen-later-list section-reveal">
                        {visibleItems.map((episode) => (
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

                        {hasMore && <div className="list-progress-sentinel" ref={sentinelRef} aria-hidden="true" />}
                    </div>
                )}

                {!loading && hasMore && (
                    <div className="list-load-more-wrap">
                        <button className="btn btn-secondary" onClick={loadMore}>
                            {t('common.loadMore', { visibleCount, totalCount })}
                        </button>
                    </div>
                )}
            </div>

            {selectedEpisode && (
                <EpisodeDescriptionModal
                    episode={selectedEpisode}
                    onClose={() => setSelectedEpisode(null)}
                    showListenLater={true}
                    isInListenLater={true}
                    onToggleListenLater={() => handleRemoveFromModal(selectedEpisode.id)}
                    onEpisodeUpdate={handleEpisodeUpdate}
                />
            )}
        </>
    );
}

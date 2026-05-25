import { useEffect, useMemo, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { podcastsApi } from '../services/api';
import { useI18n } from '../contexts/I18nContext';
import { usePlayerControls, usePlayerState } from '../contexts/PlayerContext';
import type { Episode } from '../types/episode';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import ListenLaterToggleButton from '../components/Library/ListenLaterToggleButton';
import '../components/Library/Library.css';
import '../styles/app.css';

export default function SearchPage() {
    const [searchParams] = useSearchParams();
    const { locale, t } = useI18n();
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const [totalHits, setTotalHits] = useState(0);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const query = useMemo(() => (searchParams.get('q') || '').trim(), [searchParams]);
    const numberFormatter = useMemo(() => new Intl.NumberFormat(locale), [locale]);

    useEffect(() => {
        let cancelled = false;

        if (!query) {
            setEpisodes([]);
            setTotalHits(0);
            setError('');
            setLoading(false);
            return () => {
                cancelled = true;
            };
        }

        setLoading(true);
        setError('');
        setEpisodes([]);
        setTotalHits(0);
        setSelectedEpisode(null);

        podcastsApi.searchEpisodes(query, 40, 0)
            .then((response) => {
                if (cancelled) {
                    return;
                }

                setEpisodes(response.results);
                setTotalHits(response.estimatedTotalHits);
            })
            .catch((requestError: any) => {
                if (cancelled) {
                    return;
                }

                setEpisodes([]);
                setTotalHits(0);
                setError(requestError.response?.data?.error || t('search.failed'));
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [query, t]);

    const handlePlay = useCallback((episode: Episode) => {
        play(episode);
    }, [play]);

    const handleTitleClick = useCallback((episode: Episode) => {
        setSelectedEpisode(episode);
    }, []);

    const handleEpisodeUpdate = useCallback((updatedEpisode: Episode) => {
        setEpisodes((previousEpisodes) => previousEpisodes.map((episode) => (
            episode.id === updatedEpisode.id ? { ...episode, ...updatedEpisode } : episode
        )));
        setSelectedEpisode(updatedEpisode);
    }, []);

    return (
        <>
            <div className="search-page">
                {query ? (
                    <p className="search-page-summary">
                        {t('search.resultsFor', { count: numberFormatter.format(totalHits), query })}
                    </p>
                ) : null}

                {!query ? (
                    <div className="empty-state search-empty-state">
                        <h3>{t('search.enterTerm')}</h3>
                        <ul className="search-syntax-list empty-state-copy" aria-label={t('search.syntaxExamples')}>
                            <li><code>"exact phrase"</code> {t('search.syntax.exactPhrase')}</li>
                            <li><code>term1 OR term2</code> {t('search.syntax.alternatives')}</li>
                            <li><code>-term</code> {t('search.syntax.exclude')}</li>
                            <li><code>2020..2024</code> {t('search.syntax.range')}</li>
                            <li><code>sort:latest</code> {t('search.syntax.latest')}</li>
                            <li><code>sort:listend</code> {t('search.syntax.listened')}</li>
                        </ul>
                    </div>
                ) : loading ? (
                    <div className="loading-container">
                        <div className="spinner"></div>
                    </div>
                ) : error ? (
                    <div className="empty-state search-empty-state">
                        <h3>{t('search.unavailable')}</h3>
                        <p className="empty-state-copy">{error}</p>
                    </div>
                ) : episodes.length === 0 ? (
                    <div className="empty-state search-empty-state">
                        <h3>{t('search.noEpisodes')}</h3>
                        <p className="empty-state-copy">
                            {t('search.noEpisodesFor', { query })}
                        </p>
                    </div>
                ) : (
                    <div className="episode-list search-episode-list section-reveal">
                        {episodes.map((episode) => (
                            <EpisodeRow
                                key={episode.id}
                                episode={episode}
                                isPlaying={currentEpisode?.id === episode.id}
                                onPlay={handlePlay}
                                onTitleClick={handleTitleClick}
                                actionButton={<ListenLaterToggleButton episodeId={episode.id} />}
                            />
                        ))}
                    </div>
                )}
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

import { useEffect, useMemo, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { podcastsApi } from '../services/api';
import { usePlayerControls, usePlayerState } from '../contexts/PlayerContext';
import type { Episode } from '../types/episode';
import EpisodeRow from '../components/Library/EpisodeRow';
import EpisodeDescriptionModal from '../components/Library/EpisodeDescriptionModal';
import ListenLaterToggleButton from '../components/Library/ListenLaterToggleButton';
import '../components/Library/Library.css';
import '../styles/app.css';

export default function SearchPage() {
    const [searchParams] = useSearchParams();
    const [episodes, setEpisodes] = useState<Episode[]>([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [selectedEpisode, setSelectedEpisode] = useState<Episode | null>(null);
    const [totalHits, setTotalHits] = useState(0);
    const { currentEpisode } = usePlayerState();
    const { play } = usePlayerControls();
    const query = useMemo(() => (searchParams.get('q') || '').trim(), [searchParams]);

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
                setError(requestError.response?.data?.error || 'Suche fehlgeschlagen');
            })
            .finally(() => {
                if (!cancelled) {
                    setLoading(false);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [query]);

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
                    <p className="search-page-summary">{`${totalHits} Treffer für "${query}"`}</p>
                ) : null}

                {!query ? (
                    <div className="empty-state search-empty-state">
                        <h3>Suchbegriff eingeben</h3>
                        <ul className="search-syntax-list empty-state-copy" aria-label="Suchsyntax Beispiele">
                            <li><code>"exakte phrase"</code> für genaue Treffer</li>
                            <li><code>wort1 OR wort2</code> für Alternativen</li>
                            <li><code>-wort</code> zum Ausschließen</li>
                            <li><code>2020..2024</code> für Zahlenbereiche</li>
                            <li><code>sort:latest</code> für neueste Folgen zuerst</li>
                            <li><code>sort:listend</code> für zuletzt gehörte zuerst</li>
                        </ul>
                    </div>
                ) : loading ? (
                    <div className="loading-container">
                        <div className="spinner"></div>
                    </div>
                ) : error ? (
                    <div className="empty-state search-empty-state">
                        <h3>Suche momentan nicht verfuegbar</h3>
                        <p className="empty-state-copy">{error}</p>
                    </div>
                ) : episodes.length === 0 ? (
                    <div className="empty-state search-empty-state">
                        <h3>Keine Folgen gefunden</h3>
                        <p className="empty-state-copy">
                            Für "{query}" wurden keine Folgentitel gefunden.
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

import { useState, useMemo, useRef, useEffect } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { ArrowLeft, Search, X, Plus, Radio } from 'lucide-react';
import { usePodcastLibrary } from '../contexts/PodcastLibraryContext';
import { useI18n } from '../contexts/I18nContext';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../utils/image';
import ProgressiveImage from '../components/Common/ProgressiveImage';
import './PodcastsPage.css';

type SortOption = 'recent-episode' | 'recent-added' | 'episodes-count' | 'az' | 'za';

export default function PodcastsPage() {
    const { podcasts, loading } = usePodcastLibrary();
    const { locale, t } = useI18n();
    const navigate = useNavigate();
    const location = useLocation();
    const searchInputRef = useRef<HTMLInputElement>(null);

    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState<SortOption>('recent-episode');

    const backTo = (location.state as { backTo?: string } | null)?.backTo || '/';

    // Global keyboard shortcut '/' to jump into search
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === '/' && document.activeElement !== searchInputRef.current) {
                e.preventDefault();
                searchInputRef.current?.focus();
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    const filteredAndSortedPodcasts = useMemo(() => {
        const trimmed = searchQuery.trim().toLowerCase();

        const filtered = trimmed
            ? podcasts.filter(p =>
                p.title.toLowerCase().includes(trimmed) ||
                (p.author && p.author.toLowerCase().includes(trimmed))
            )
            : [...podcasts];

        filtered.sort((a, b) => {
            if (sortBy === 'recent-episode') {
                const timeA = a.latest_episode_pub_date ? new Date(a.latest_episode_pub_date).getTime() : 0;
                const timeB = b.latest_episode_pub_date ? new Date(b.latest_episode_pub_date).getTime() : 0;
                if (timeB !== timeA) return timeB - timeA;
                return b.id - a.id;
            }
            if (sortBy === 'recent-added') {
                return b.id - a.id;
            }
            if (sortBy === 'episodes-count') {
                const countA = a.episode_count ?? 0;
                const countB = b.episode_count ?? 0;
                if (countB !== countA) return countB - countA;
                return a.title.localeCompare(b.title, locale, { sensitivity: 'base' });
            }
            if (sortBy === 'az') {
                return a.title.localeCompare(b.title, locale, { sensitivity: 'base' });
            }
            if (sortBy === 'za') {
                return b.title.localeCompare(a.title, locale, { sensitivity: 'base' });
            }
            return 0;
        });

        return filtered;
    }, [podcasts, searchQuery, sortBy, locale]);

    return (
        <div className="podcasts-page section-reveal">
            {/* Page Header */}
            <div className="podcasts-page-header">
                <div className="podcasts-page-header-left">
                    <button
                        className="btn btn-ghost btn-icon"
                        onClick={() => navigate(backTo)}
                        title={t('common.back')}
                        aria-label={t('common.back')}
                    >
                        <ArrowLeft size={22} />
                    </button>
                    <div className="podcasts-page-header-text">
                        <div className="podcasts-page-title-row">
                            <h2>{t('podcastsPage.title')}</h2>
                            <span className="podcasts-page-badge">{podcasts.length}</span>
                        </div>
                    </div>
                </div>

                <div className="podcasts-page-header-actions">
                    <Link to="/add" className="btn btn-secondary btn-sm">
                        <Plus size={16} />
                        <span>{t('podcastsPage.addPodcast')}</span>
                    </Link>
                </div>
            </div>

            {/* Toolbar: Search + Count + Sort */}
            <div className="podcasts-page-toolbar">
                <div className="podcasts-page-search-wrap">
                    <Search size={16} className="podcasts-page-search-icon" />
                    <input
                        ref={searchInputRef}
                        type="text"
                        className="podcasts-page-search-input"
                        placeholder={t('podcastsPage.searchPlaceholder')}
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                    />
                    {searchQuery && (
                        <button
                            type="button"
                            className="podcasts-page-search-clear"
                            onClick={() => {
                                setSearchQuery('');
                                searchInputRef.current?.focus();
                            }}
                            title={t('podcastsPage.clearSearch')}
                            aria-label={t('podcastsPage.clearSearch')}
                        >
                            <X size={14} />
                        </button>
                    )}
                </div>

                <div className="podcasts-page-toolbar-right">
                    <span className="podcasts-page-count-info">
                        {searchQuery.trim()
                            ? t('podcastsPage.filteredCount', { count: filteredAndSortedPodcasts.length, total: podcasts.length })
                            : t('podcastsPage.allCount', { count: podcasts.length })}
                    </span>

                    <div className="podcasts-page-sort-group" role="group" aria-label="Sortierung">
                        <button
                            type="button"
                            className={`podcasts-page-sort-btn ${sortBy === 'recent-episode' ? 'active' : ''}`}
                            onClick={() => setSortBy('recent-episode')}
                        >
                            {t('podcastsPage.sortRecentEpisode')}
                        </button>
                        <button
                            type="button"
                            className={`podcasts-page-sort-btn ${sortBy === 'recent-added' ? 'active' : ''}`}
                            onClick={() => setSortBy('recent-added')}
                        >
                            {t('podcastsPage.sortRecentAdded')}
                        </button>
                        <button
                            type="button"
                            className={`podcasts-page-sort-btn ${sortBy === 'episodes-count' ? 'active' : ''}`}
                            onClick={() => setSortBy('episodes-count')}
                        >
                            {t('podcastsPage.sortMostEpisodes')}
                        </button>
                        <button
                            type="button"
                            className={`podcasts-page-sort-btn ${sortBy === 'az' ? 'active' : ''}`}
                            onClick={() => setSortBy('az')}
                        >
                            {t('podcastsPage.sortAZ')}
                        </button>
                        <button
                            type="button"
                            className={`podcasts-page-sort-btn ${sortBy === 'za' ? 'active' : ''}`}
                            onClick={() => setSortBy('za')}
                        >
                            {t('podcastsPage.sortZA')}
                        </button>
                    </div>
                </div>
            </div>

            {/* Main Content Area */}
            {loading ? (
                <div className="loading-container">
                    <div className="spinner"></div>
                </div>
            ) : filteredAndSortedPodcasts.length === 0 ? (
                searchQuery.trim() ? (
                    <div className="podcasts-page-empty-state">
                        <Search size={36} className="podcasts-page-empty-icon" />
                        <h3>{t('podcastsPage.noResults')}</h3>
                        <p>{t('podcastsPage.noResultsDesc', { query: searchQuery })}</p>
                        <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setSearchQuery('')}
                        >
                            {t('podcastsPage.clearSearch')}
                        </button>
                    </div>
                ) : (
                    <div className="podcasts-page-empty-state">
                        <Radio size={36} className="podcasts-page-empty-icon" />
                        <h3>{t('podcastsPage.empty')}</h3>
                        <p>{t('podcastsPage.emptyDesc')}</p>
                        <Link to="/add" className="btn btn-primary btn-sm">
                            <Plus size={16} />
                            <span>{t('podcastsPage.addPodcast')}</span>
                        </Link>
                    </div>
                )
            ) : (
                <div className="podcasts-grid-container">
                    <div className="podcasts-gallery-grid" role="list">
                        {filteredAndSortedPodcasts.map(podcast => {
                            const artworkSrc = getOptimizedImageUrl(podcast.image_url, 360) || '/icon-192.png';
                            const artworkSrcSet = getOptimizedImageSrcSet(podcast.image_url, [180, 360, 540]);

                            return (
                                <Link
                                    key={podcast.id}
                                    to={`/podcast/${podcast.id}`}
                                    state={{ backTo: '/podcasts' }}
                                    className="podcast-gallery-card"
                                    role="listitem"
                                >
                                    <div className="podcast-gallery-artwork-wrap">
                                        <ProgressiveImage
                                            src={artworkSrc}
                                            fallbackSrc={podcast.image_url || '/icon-192.png'}
                                            srcSet={artworkSrcSet}
                                            sizes="(max-width: 480px) 45vw, (max-width: 768px) 30vw, (max-width: 1200px) 20vw, 180px"
                                            alt={podcast.title}
                                            loading="lazy"
                                            decoding="async"
                                            fetchPriority="low"
                                            width={180}
                                            height={180}
                                        />
                                    </div>

                                    <div className="podcast-gallery-meta">
                                        <h3 className="podcast-gallery-title" title={podcast.title}>
                                            {podcast.title}
                                        </h3>
                                        <div className="podcast-gallery-submeta">
                                            {podcast.author && (
                                                <span className="podcast-gallery-author" title={podcast.author}>
                                                    {podcast.author}
                                                </span>
                                            )}
                                            {typeof podcast.episode_count === 'number' && (
                                                <span className="podcast-gallery-episodes">
                                                    {podcast.episode_count === 1
                                                        ? t('podcastsPage.oneEpisode')
                                                        : t('podcastsPage.episodesCount', { count: podcast.episode_count })}
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                </Link>
                            );
                        })}
                    </div>
                </div>
            )}
        </div>
    );
}

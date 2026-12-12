import { Library, Bookmark, History, House, PlayCircle, SlidersHorizontal, ArrowRight } from 'lucide-react';
import { Suspense } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import Navbar from '../Navbar/Navbar';
import { usePodcastLibrary } from '../../contexts/PodcastLibraryContext';
import { useI18n } from '../../contexts/I18nContext';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import ProgressiveImage from '../Common/ProgressiveImage';
import './AppShell.css';

function LibrarySidebar() {
    const { podcasts, loading } = usePodcastLibrary();
    const { locale, t } = useI18n();
    const sortedPodcasts = [...podcasts].sort((a, b) =>
        a.title.localeCompare(b.title, locale, { sensitivity: 'base' })
    );
    const shortcuts = [
        {
            to: '/',
            label: t('common.home'),
            icon: House,
        },
        {
            to: '/continue',
            label: t('nav.continue'),
            icon: PlayCircle,
        },
        {
            to: '/listen-later',
            label: t('nav.listenLater'),
            icon: Bookmark,
        },
        {
            to: '/podcasts',
            label: t('nav.podcasts'),
            icon: Library,
        },
        {
            to: '/completed',
            label: t('nav.history'),
            icon: History,
        },
        {
            to: '/settings',
            label: t('nav.settings'),
            icon: SlidersHorizontal,
        },
    ];

    return (
        <aside className="library-sidebar" aria-label={t('nav.podcasts')}>
            <div className="library-sidebar-shortcuts" aria-label={t('nav.shortcuts')}>
                {shortcuts.map(({ to, label, icon: Icon }) => {
                    return (
                        <NavLink
                            key={to}
                            title={label}
                            aria-label={label}
                            to={to}
                            end
                            className={({ isActive }) =>
                                `library-sidebar-shortcut${isActive ? ' library-sidebar-shortcut-active' : ''}`
                            }
                        >
                            <Icon size={20} aria-hidden="true" />
                            <span>{label}</span>
                        </NavLink>
                    );
                })}
            </div>

            <div className="library-sidebar-header">
                <NavLink
                    to="/podcasts"
                    className={({ isActive }) =>
                        `library-sidebar-header-link${isActive ? ' library-sidebar-header-link-active' : ''}`
                    }
                    title={t('nav.allPodcasts')}
                >
                    <div className="library-sidebar-header-title-group">
                        <h2 className="library-sidebar-title">{t('nav.podcasts')}</h2>
                        <span className="library-sidebar-count">{podcasts.length}</span>
                    </div>
                    <ArrowRight size={14} className="library-sidebar-header-arrow" />
                </NavLink>
            </div>

            <div className="library-sidebar-body">
                {loading ? (
                    <div className="library-sidebar-loading">
                        <div className="spinner"></div>
                    </div>
                ) : sortedPodcasts.length === 0 ? (
                    <p className="library-sidebar-empty">{t('nav.noPodcasts')}</p>
                ) : (
                    sortedPodcasts.map((podcast) => {
                        const podcastPath = `/podcast/${podcast.id}`;
                        const artworkSrc = getOptimizedImageUrl(podcast.image_url, 96) || '/icon-192.png';
                        const artworkSrcSet = getOptimizedImageSrcSet(podcast.image_url, [48, 96]);

                        return (
                            <NavLink
                                key={podcast.id}
                                to={podcastPath}
                                end
                                className={({ isActive }) =>
                                    `library-sidebar-podcast${isActive ? ' library-sidebar-podcast-active' : ''}`
                                }
                            >
                                <div className="library-sidebar-artwork">
                                    <ProgressiveImage
                                        src={artworkSrc}
                                        fallbackSrc={podcast.image_url || '/icon-192.png'}
                                        srcSet={artworkSrcSet}
                                        sizes="44px"
                                        alt={podcast.title}
                                        loading="lazy"
                                        decoding="async"
                                        fetchPriority="low"
                                        width={44}
                                        height={44}
                                    />
                                </div>

                                <div className="library-sidebar-meta">
                                    <p className="library-sidebar-name line-clamp-2">{podcast.title}</p>
                                    <span className="library-sidebar-author line-clamp-1">{podcast.author}</span>
                                </div>
                            </NavLink>
                        );
                    })
                )}
            </div>
        </aside>
    );
}

export default function AppShell() {
    const location = useLocation();
    const isFullWidthPage = ['/settings', '/continue', '/listen-later', '/completed', '/podcasts'].includes(location.pathname)
        || location.pathname.startsWith('/podcast/');

    return (
        <main className="main-content app-shell-main">
            <div className="app-shell-frame">
                <Navbar />

                <LibrarySidebar />

                <div className="app-shell-content">
                    <div className={`app-shell-content-inner${isFullWidthPage ? ' app-shell-content-inner-full-width' : ''}`}>
                        <Suspense fallback={<div className="loading-container"><div className="spinner" /></div>}>
                            <Outlet />
                        </Suspense>
                    </div>
                </div>
            </div>
        </main>
    );
}

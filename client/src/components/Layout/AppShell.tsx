import { Bookmark, History, House, PlayCircle, SlidersHorizontal } from 'lucide-react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import Navbar from '../Navbar/Navbar';
import { usePodcastLibrary } from '../../contexts/PodcastLibraryContext';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import ProgressiveImage from '../Common/ProgressiveImage';
import './AppShell.css';

function LibrarySidebar() {
    const { podcasts, loading } = usePodcastLibrary();
    const sortedPodcasts = [...podcasts].sort((a, b) =>
        a.title.localeCompare(b.title, 'de', { sensitivity: 'base' })
    );
    const shortcuts = [
        {
            to: '/',
            label: 'Home',
            icon: House,
        },
        {
            to: '/continue',
            label: 'Weiterhören',
            icon: PlayCircle,
        },
        {
            to: '/listen-later',
            label: 'Später hören',
            icon: Bookmark,
        },
        {
            to: '/completed',
            label: 'Verlauf',
            icon: History,
        },
        {
            to: '/settings',
            label: 'Einstellungen',
            icon: SlidersHorizontal,
        },
    ];

    return (
        <aside className="library-sidebar" aria-label="Podcasts">
            <div className="library-sidebar-shortcuts" aria-label="Schnellzugriffe">
                {shortcuts.map(({ to, label, icon: Icon }) => {
                    return (
                        <NavLink
                            key={to}
                            to={to}
                            end
                            className={({ isActive }) =>
                                `library-sidebar-shortcut${isActive ? ' library-sidebar-shortcut-active' : ''}`
                            }
                        >
                            <Icon size={18} />
                            <span>{label}</span>
                        </NavLink>
                    );
                })}
            </div>

            <div className="library-sidebar-header">
                <h2 className="library-sidebar-title">Podcasts</h2>
                <span className="library-sidebar-count">{podcasts.length}</span>
            </div>

            <div className="library-sidebar-body">
                {loading ? (
                    <div className="library-sidebar-loading">
                        <div className="spinner"></div>
                    </div>
                ) : sortedPodcasts.length === 0 ? (
                    <p className="library-sidebar-empty">Noch keine Podcasts abonniert.</p>
                ) : (
                    sortedPodcasts.map((podcast) => {
                        const podcastPath = `/podcast/${podcast.id}`;
                        const artworkSrc = getOptimizedImageUrl(podcast.image_url, 96) || '/icon-192.png';
                        const artworkPlaceholder = getOptimizedImageUrl(podcast.image_url, 48) || '/icon-192.png';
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
                                        placeholderSrc={artworkPlaceholder}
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
    const isFullWidthPage = ['/settings', '/continue', '/listen-later', '/completed'].includes(location.pathname)
        || location.pathname.startsWith('/podcast/');

    return (
        <main className="main-content app-shell-main">
            <div className="app-shell-frame">
                <Navbar />

                <LibrarySidebar />

                <div className="app-shell-content">
                    <div className={`app-shell-content-inner${isFullWidthPage ? ' app-shell-content-inner-full-width' : ''}`}>
                        <Outlet />
                    </div>
                </div>
            </div>
        </main>
    );
}

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Headphones, Plus, Search, X } from 'lucide-react';
import { useI18n } from '../../contexts/I18nContext';
import ConnectedClients from './ConnectedClients';
import './Navbar.css';

function getSearchPath(query: string): string {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
        return '/search';
    }

    return `/search?q=${encodeURIComponent(trimmedQuery)}`;
}

export default function Navbar() {
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useI18n();
    const searchQuery = useMemo(() => {
        if (location.pathname !== '/search') {
            return '';
        }

        return new URLSearchParams(location.search).get('q')?.trim() || '';
    }, [location.pathname, location.search]);
    const [searchValue, setSearchValue] = useState(searchQuery);

    useEffect(() => {
        setSearchValue(searchQuery);
    }, [searchQuery]);

    useEffect(() => {
        if (location.pathname !== '/search') {
            return undefined;
        }

        const trimmedValue = searchValue.trim();
        if (trimmedValue === searchQuery) {
            return undefined;
        }

        const timeoutId = window.setTimeout(() => {
            navigate(getSearchPath(trimmedValue), { replace: true });
        }, 250);

        return () => {
            window.clearTimeout(timeoutId);
        };
    }, [location.pathname, navigate, searchQuery, searchValue]);

    const handleSearchSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        navigate(getSearchPath(searchValue));
    };

    const handleClearSearch = () => {
        setSearchValue('');
        if (location.pathname === '/search') {
            navigate('/search', { replace: true });
        }
    };

    return (
        <nav className="navbar">
            <div className="navbar-content">
                <div className="navbar-brand" onClick={() => navigate('/')}>
                    <span className="navbar-logo">
                        <Headphones size={18} />
                    </span>
                    <h1 className="navbar-title">Podsi</h1>
                </div>

                <form className="navbar-search" onSubmit={handleSearchSubmit} role="search">
                    <Search size={16} className="navbar-search-icon" aria-hidden="true" />
                    <input
                        type="search"
                        className="navbar-search-input"
                        placeholder={t('navbar.searchPlaceholder')}
                        aria-label={t('navbar.searchPlaceholder')}
                        value={searchValue}
                        onChange={(event) => setSearchValue(event.target.value)}
                    />
                    {searchValue ? (
                        <button
                            type="button"
                            className="navbar-search-clear"
                            onClick={handleClearSearch}
                            aria-label={t('navbar.clearSearch')}
                        >
                            <X size={16} />
                        </button>
                    ) : null}
                    <button
                        type="submit"
                        className="navbar-search-submit"
                        aria-label={t('navbar.startSearch')}
                    >
                        <Search size={16} />
                    </button>
                </form>

                <div className="navbar-actions">
                    <ConnectedClients />
                    <button
                        className="btn btn-icon btn-ghost"
                        onClick={() => navigate('/add')}
                        title={t('navbar.addPodcast')}
                    >
                        <Plus size={22} />
                    </button>
                </div>
            </div>
        </nav>
    );
}

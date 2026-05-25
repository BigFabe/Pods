import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
    podcastsApi,
    type ChartOption,
    type PodcastChartResult,
    type PodcastSearchResult
} from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import { usePodcastLibrary } from '../../contexts/PodcastLibraryContext';
import { parseOPML } from '../../utils/opmlParser';
import { getOptimizedImageSrcSet, getOptimizedImageUrl } from '../../utils/image';
import ProgressiveImage from '../Common/ProgressiveImage';
import './Discover.css';

function isLikelyFeedUrl(value: string): boolean {
    try {
        const url = new URL(value);
        return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
        return false;
    }
}

const CHARTS_COUNTRY_STORAGE_KEY = 'podsi-charts-country';
const CHARTS_CATEGORY_STORAGE_KEY = 'podsi-charts-category';
const CHARTS_LIMIT = 100;

function getStoredChartSetting(storageKey: string, fallback: string): string {
    if (typeof window === 'undefined') {
        return fallback;
    }

    const value = window.localStorage.getItem(storageKey);
    return value || fallback;
}

function normalizeStoredChartCategory(value: string): string {
    if (value === '1318') {
        return '1309';
    }

    if (value === '1316') {
        return '1318';
    }

    if (value === '1307') {
        return '1512';
    }

    if (value === '1491') {
        return '1488';
    }

    return value;
}

export default function AddPodcast() {
    const [searchParams, setSearchParams] = useSearchParams();
    const { t } = useI18n();
    const defaultCountryOptions = useMemo<ChartOption[]>(() => [
        { value: 'de', label: t('addPodcast.countryGermany') },
        { value: 'us', label: t('addPodcast.countryUnitedStates') },
        { value: 'gb', label: t('addPodcast.countryUnitedKingdom') }
    ], [t]);
    const defaultCategoryOptions = useMemo<ChartOption[]>(() => [
        { value: 'all', label: t('addPodcast.categoryAll') },
        { value: '1303', label: t('addPodcast.categoryComedy') },
        { value: '1489', label: t('addPodcast.categoryNews') }
    ], [t]);

    const [podcastInput, setPodcastInput] = useState(() => searchParams.get('q') || '');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const [successMessage, setSuccessMessage] = useState('');
    const [searchResults, setSearchResults] = useState<PodcastSearchResult[]>([]);
    const [searchPerformed, setSearchPerformed] = useState(false);
    const [subscribingFeedUrl, setSubscribingFeedUrl] = useState<string | null>(null);
    const [subscribedFeedUrls, setSubscribedFeedUrls] = useState<string[]>([]);

    const [chartCountries, setChartCountries] = useState<ChartOption[]>(defaultCountryOptions);
    const [chartCategories, setChartCategories] = useState<ChartOption[]>(defaultCategoryOptions);
    const [chartCountry, setChartCountry] = useState(() => getStoredChartSetting(CHARTS_COUNTRY_STORAGE_KEY, 'de'));
    const [chartCategory, setChartCategory] = useState(() => normalizeStoredChartCategory(getStoredChartSetting(CHARTS_CATEGORY_STORAGE_KEY, 'all')));
    const [chartResults, setChartResults] = useState<PodcastChartResult[]>([]);
    const [loadingCharts, setLoadingCharts] = useState(true);
    const [chartError, setChartError] = useState('');

    const [importing, setImporting] = useState(false);
    const [importProgress, setImportProgress] = useState({ current: 0, total: 0, success: 0, failed: 0 });
    const navigate = useNavigate();
    const location = useLocation();
    const { refreshPodcasts } = usePodcastLibrary();
    const restoredSearchKeyRef = useRef<string | null>(null);

    useEffect(() => {
        setChartCountries((current) => (current.length > 0 ? current : defaultCountryOptions));
        setChartCategories((current) => (current.length > 0 ? current : defaultCategoryOptions));
    }, [defaultCategoryOptions, defaultCountryOptions]);

    const updateSearchQueryParams = useCallback((query: string, searched: boolean) => {
        const nextSearchParams = new URLSearchParams(searchParams);

        if (query) {
            nextSearchParams.set('q', query);
        } else {
            nextSearchParams.delete('q');
        }

        if (searched) {
            nextSearchParams.set('searched', '1');
        } else {
            nextSearchParams.delete('searched');
        }

        setSearchParams(nextSearchParams, { replace: true });
    }, [searchParams, setSearchParams]);

    const markFeedAsSubscribed = (feedUrl: string, subscribedPodcastId?: number | null) => {
        setSubscribedFeedUrls((current) => (
            current.includes(feedUrl) ? current : [...current, feedUrl]
        ));
        setSearchResults((currentResults) => currentResults.map((result) => (
            result.feedUrl === feedUrl
                ? { ...result, isSubscribed: true, subscribedPodcastId: subscribedPodcastId ?? result.subscribedPodcastId }
                : result
        )));
        setChartResults((currentResults) => currentResults.map((result) => (
            result.feedUrl === feedUrl
                ? { ...result, isSubscribed: true, subscribedPodcastId: subscribedPodcastId ?? result.subscribedPodcastId }
                : result
        )));
    };

    const openPodcastDetails = useCallback((feedUrl: string, subscribedPodcastId?: number | null) => {
        const backTo = `${location.pathname}${location.search}`;

        if (subscribedPodcastId) {
            navigate(`/podcast/${subscribedPodcastId}`, { state: { backTo } });
            return;
        }

        navigate(`/add/podcast?feedUrl=${encodeURIComponent(feedUrl)}`, { state: { backTo } });
    }, [location.pathname, location.search, navigate]);

    const runSearch = useCallback(async (query: string) => {
        setLoading(true);
        setError('');
        setSuccessMessage('');

        try {
            const results = await podcastsApi.search(query, 12);
            setSearchResults(results);
            setSearchPerformed(true);

            if (results.length === 0) {
                setError(t('addPodcast.noResults'));
            }
        } catch (err: any) {
            setError(err.response?.data?.error || t('addPodcast.searchFailed'));
            setSearchResults([]);
            setSearchPerformed(true);
        } finally {
            setLoading(false);
        }
    }, [t]);

    useEffect(() => {
        const loadChartOptions = async () => {
            try {
                const options = await podcastsApi.getChartOptions();

                if (options.countries?.length > 0) {
                    setChartCountries(options.countries);
                }

                if (options.categories?.length > 0) {
                    setChartCategories(options.categories);
                }
            } catch (err: any) {
                console.error('Failed to load chart options:', err);
                setChartCountries(defaultCountryOptions);
                setChartCategories(defaultCategoryOptions);
            }
        };

        void loadChartOptions();
    }, [defaultCategoryOptions, defaultCountryOptions]);

    useEffect(() => {
        if (!chartCountries.some((country) => country.value === chartCountry)) {
            setChartCountry(chartCountries[0]?.value || 'de');
        }
    }, [chartCountries, chartCountry]);

    useEffect(() => {
        if (!chartCategories.some((category) => category.value === chartCategory)) {
            setChartCategory(chartCategories[0]?.value || 'all');
        }
    }, [chartCategories, chartCategory]);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        window.localStorage.setItem(CHARTS_COUNTRY_STORAGE_KEY, chartCountry);
    }, [chartCountry]);

    useEffect(() => {
        if (typeof window === 'undefined') {
            return;
        }

        window.localStorage.setItem(CHARTS_CATEGORY_STORAGE_KEY, chartCategory);
    }, [chartCategory]);

    useEffect(() => {
        const loadCharts = async () => {
            setLoadingCharts(true);
            setChartError('');

            try {
                const payload = await podcastsApi.getCharts(chartCountry, chartCategory, CHARTS_LIMIT);
                setChartResults(payload.results || []);
            } catch (err: any) {
                setChartError(err.response?.data?.error || t('addPodcast.chartsFailed'));
                setChartResults([]);
            } finally {
                setLoadingCharts(false);
            }
        };

        void loadCharts();
    }, [chartCountry, chartCategory, t]);

    useEffect(() => {
        const query = searchParams.get('q')?.trim() || '';
        const searched = searchParams.get('searched') === '1';

        setPodcastInput(query);

        if (!query || !searched || isLikelyFeedUrl(query)) {
            if (!searched) {
                setSearchPerformed(false);
                setSearchResults([]);
            }
            restoredSearchKeyRef.current = null;
            return;
        }

        if (restoredSearchKeyRef.current === query) {
            return;
        }

        restoredSearchKeyRef.current = query;
        void runSearch(query);
    }, [runSearch, searchParams]);

    const subscribeToFeed = async (feedUrl: string) => {
        setError('');
        setSuccessMessage('');
        setSubscribingFeedUrl(feedUrl);

        try {
            const response = await podcastsApi.subscribe(feedUrl);
            markFeedAsSubscribed(feedUrl, response.data.podcast.id);
            await refreshPodcasts();
            setSuccessMessage(t('addPodcast.added'));
        } catch (err: any) {
            if (err.response?.status === 409) {
                markFeedAsSubscribed(feedUrl);
                await refreshPodcasts();
                setSuccessMessage(t('addPodcast.alreadySubscribed'));
                return;
            }

            setError(err.response?.data?.error || t('addPodcast.addFailed'));
        } finally {
            setSubscribingFeedUrl(null);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError('');
        setSuccessMessage('');

        const trimmedInput = podcastInput.trim();

        if (!trimmedInput) {
            setError(t('addPodcast.emptyInput'));
            return;
        }

        if (isLikelyFeedUrl(trimmedInput)) {
            setLoading(true);

            try {
                const response = await podcastsApi.subscribe(trimmedInput);
                markFeedAsSubscribed(trimmedInput, response.data.podcast.id);
                await refreshPodcasts();
                setSuccessMessage(t('addPodcast.added'));
                setPodcastInput('');
                setSearchResults([]);
                setSearchPerformed(false);
                restoredSearchKeyRef.current = null;
                updateSearchQueryParams('', false);
            } catch (err: any) {
                if (err.response?.status === 409) {
                    markFeedAsSubscribed(trimmedInput);
                    await refreshPodcasts();
                    setSuccessMessage(t('addPodcast.alreadySubscribed'));
                    setPodcastInput('');
                    setSearchResults([]);
                    setSearchPerformed(false);
                    restoredSearchKeyRef.current = null;
                    updateSearchQueryParams('', false);
                    return;
                }

                setError(err.response?.data?.error || t('addPodcast.addFailed'));
            } finally {
                setLoading(false);
            }
            return;
        }

        restoredSearchKeyRef.current = trimmedInput;
        updateSearchQueryParams(trimmedInput, true);
        await runSearch(trimmedInput);
    };

    const handleOPMLUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        setError('');
        setSuccessMessage('');
        setImporting(true);
        setImportProgress({ current: 0, total: 0, success: 0, failed: 0 });

        try {
            const content = await file.text();
            const feeds = parseOPML(content);
            setImportProgress({ current: 0, total: feeds.length, success: 0, failed: 0 });

            let success = 0;
            let failed = 0;

            for (let i = 0; i < feeds.length; i++) {
                const feed = feeds[i];
                try {
                    await podcastsApi.subscribe(feed.feedUrl);
                    success++;
                } catch (err: any) {
                    if (err.response?.status === 409) {
                        success++;
                    } else {
                        failed++;
                        console.error(`Failed to import ${feed.title}:`, err);
                    }
                }
                setImportProgress({ current: i + 1, total: feeds.length, success, failed });
            }

            setImporting(false);
            await refreshPodcasts();
            setSuccessMessage(
                t('addPodcast.importFinished', {
                    success,
                    failedSuffix: failed > 0 ? `, ${failed} ${t('addPodcast.importFailedProgress', { count: failed }).split(' ').slice(1).join(' ')}` : '',
                })
            );
            e.target.value = '';
        } catch (err: any) {
            if (err.message === 'No podcast feeds found in OPML file') {
                setError(t('addPodcast.importNoFeeds'));
            } else {
                setError(err.message || t('addPodcast.importReadFailed'));
            }
            setImporting(false);
        }
    };

    const isDisabled = loading || importing;
    const isInputFeedUrl = isLikelyFeedUrl(podcastInput.trim());
    const submitLabel = loading
        ? (isInputFeedUrl ? t('addPodcast.adding') : t('addPodcast.searching'))
        : (isInputFeedUrl ? t('addPodcast.addByFeed') : t('addPodcast.search'));

    return (
        <div className="add-podcast-page">
            <div className="add-podcast-layout">
                <div className="add-podcast-card glass fade-in">
                    <div className="add-podcast-header">
                        <h2>{t('addPodcast.title')}</h2>
                        <p>{t('addPodcast.copy')}</p>
                    </div>

                    <form onSubmit={handleSubmit} className="add-podcast-form">
                        {error && (
                            <div className="error-message">
                                {error}
                            </div>
                        )}

                        {successMessage && (
                            <div className="success-message">
                                {successMessage}
                            </div>
                        )}

                        {importing && (
                            <div className="import-progress">
                                <h4>{t('addPodcast.importingTitle')}</h4>
                                <div className="progress-bar">
                                    <div
                                        className="import-progress-fill"
                                        style={{ width: `${(importProgress.current / importProgress.total) * 100}%` }}
                                    />
                                </div>
                                <p className="progress-text">
                                    {importProgress.current} / {importProgress.total}
                                    {' '} - {t('addPodcast.importSuccessProgress', { count: importProgress.success })}
                                    {importProgress.failed > 0 && `, ${t('addPodcast.importFailedProgress', { count: importProgress.failed })}`}
                                </p>
                            </div>
                        )}

                        <div className="form-group">
                            <label htmlFor="podcastInput">{t('addPodcast.inputLabel')}</label>
                            <input
                                id="podcastInput"
                                type="text"
                                className="input"
                                value={podcastInput}
                                onChange={(e) => {
                                    const nextValue = e.target.value;
                                    setPodcastInput(nextValue);
                                    setSuccessMessage('');
                                    setSearchPerformed(false);
                                    setSearchResults([]);
                                    restoredSearchKeyRef.current = null;
                                    updateSearchQueryParams(nextValue.trim(), false);
                                }}
                                placeholder={t('addPodcast.inputPlaceholder')}
                                disabled={isDisabled}
                            />
                        </div>

                        {searchPerformed && !importing && (
                            <div className="search-results">
                                <h4>{searchResults.length > 0 ? t('addPodcast.results') : t('addPodcast.noMatches')}</h4>

                                {searchResults.length > 0 && (
                                    <ul className="search-results-list">
                                        {searchResults.map((result) => {
                                            const isSubscribed = result.isSubscribed || subscribedFeedUrls.includes(result.feedUrl);
                                            const isPending = subscribingFeedUrl === result.feedUrl;
                                            const buttonDisabled = isSubscribed || isPending || isDisabled;
                                            const buttonLabel = isSubscribed
                                                ? t('common.subscribed')
                                                : (isPending ? t('addPodcast.adding') : t('common.subscribe'));
                                            const buttonClass = isSubscribed ? 'btn-secondary' : 'btn-primary';

                                            return (
                                                <li key={result.feedUrl} className="search-result-item chart-result-item">
                                                    <button
                                                        type="button"
                                                        className="chart-result-main"
                                                        onClick={() => openPodcastDetails(result.feedUrl, result.subscribedPodcastId)}
                                                        aria-label={t('addPodcast.openResult', { title: result.title })}
                                                    >
                                                        {result.image ? (
                                                            <ProgressiveImage
                                                                src={getOptimizedImageUrl(result.image, 128)}
                                                                placeholderSrc={getOptimizedImageUrl(result.image, 32)}
                                                                alt=""
                                                                className="search-result-cover"
                                                                srcSet={getOptimizedImageSrcSet(result.image, [64, 96, 128])}
                                                                sizes="52px"
                                                                loading="lazy"
                                                                decoding="async"
                                                                fetchPriority="low"
                                                                width={52}
                                                                height={52}
                                                            />
                                                        ) : (
                                                            <div className="search-result-cover placeholder" />
                                                        )}

                                                        <div className="search-result-content">
                                                            <strong>{result.title}</strong>
                                                            {result.author && <span>{result.author}</span>}
                                                            <small>{result.feedUrl}</small>
                                                        </div>
                                                    </button>

                                                    <button
                                                        type="button"
                                                        className={`btn ${buttonClass} search-subscribe-btn`}
                                                        disabled={buttonDisabled}
                                                        onClick={() => subscribeToFeed(result.feedUrl)}
                                                    >
                                                        {buttonLabel}
                                                    </button>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                )}
                            </div>
                        )}

                        <div className="form-divider">
                            <span>{t('addPodcast.or')}</span>
                        </div>

                        <div className="form-group">
                            <label htmlFor="opmlFile">{t('addPodcast.importOpml')}</label>
                            <div className="file-upload-wrapper">
                                <input
                                    id="opmlFile"
                                    type="file"
                                    accept=".opml,.xml"
                                    onChange={handleOPMLUpload}
                                    disabled={isDisabled}
                                    className="file-input"
                                />
                                <label htmlFor="opmlFile" className={`file-upload-button ${isDisabled ? 'disabled' : ''}`}>
                                    <span>{t('addPodcast.chooseOpml')}</span>
                                </label>
                            </div>
                            <span className="input-hint">{t('addPodcast.importHint')}</span>
                        </div>

                        <div className="form-actions">
                            <button
                                type="button"
                                className="btn btn-secondary"
                                onClick={() => navigate('/')}
                                disabled={isDisabled}
                            >
                                {t('addPodcast.cancel')}
                            </button>
                            <button
                                type="submit"
                                className="btn btn-primary"
                                disabled={isDisabled || subscribingFeedUrl !== null}
                            >
                                {submitLabel}
                            </button>
                        </div>
                    </form>
                </div>

                <section className="charts-card add-podcast-card glass fade-in section-delay-1">
                    <div className="charts-content">
                        <div className="charts-header">
                            <h4>{t('addPodcast.chartsTitle')}</h4>
                            <span>Top {CHARTS_LIMIT}</span>
                        </div>

                        <div className="charts-filters">
                            <div className="form-group charts-filter">
                                <label htmlFor="chartCountry">{t('addPodcast.country')}</label>
                                <select
                                    id="chartCountry"
                                    className="input"
                                    value={chartCountry}
                                    onChange={(e) => setChartCountry(e.target.value)}
                                    disabled={loadingCharts || importing}
                                >
                                    {chartCountries.map((country) => (
                                        <option key={country.value} value={country.value}>
                                            {country.label}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div className="form-group charts-filter">
                                <label htmlFor="chartCategory">{t('addPodcast.category')}</label>
                                <select
                                    id="chartCategory"
                                    className="input"
                                    value={chartCategory}
                                    onChange={(e) => setChartCategory(e.target.value)}
                                    disabled={loadingCharts || importing}
                                >
                                    {chartCategories.map((category) => (
                                        <option key={category.value} value={category.value}>
                                            {category.label}
                                        </option>
                                    ))}
                                </select>
                            </div>
                        </div>

                        {chartError && <div className="error-message">{chartError}</div>}

                        {loadingCharts ? (
                            <p className="charts-loading">{t('addPodcast.chartsLoading')}</p>
                        ) : (
                            <ul className="search-results-list charts-results-list">
                                {chartResults.map((result) => {
                                    const hasFeedUrl = Boolean(result.feedUrl);
                                    const isSubscribed = result.isSubscribed || (result.feedUrl ? subscribedFeedUrls.includes(result.feedUrl) : false);
                                    const buttonDisabled = !hasFeedUrl
                                        || isSubscribed
                                        || (result.feedUrl !== null && subscribingFeedUrl === result.feedUrl)
                                        || importing;

                                    let buttonLabel = t('common.subscribe');
                                    if (isSubscribed) {
                                        buttonLabel = t('common.subscribed');
                                    } else if (!hasFeedUrl) {
                                        buttonLabel = t('common.noFeed');
                                    } else if (result.feedUrl !== null && subscribingFeedUrl === result.feedUrl) {
                                        buttonLabel = t('addPodcast.adding');
                                    }

                                    return (
                                        <li key={`${result.podcastId}-${result.rank}`} className="search-result-item chart-result-item">
                                            <button
                                                type="button"
                                                className="chart-result-main"
                                                onClick={() => {
                                                    if (!result.feedUrl) {
                                                        return;
                                                    }

                                                    openPodcastDetails(result.feedUrl, result.subscribedPodcastId);
                                                }}
                                                aria-label={t('addPodcast.openResult', { title: result.title })}
                                                disabled={!result.feedUrl}
                                            >
                                                <span className="chart-rank">#{result.rank}</span>

                                                {result.image ? (
                                                    <ProgressiveImage
                                                        src={getOptimizedImageUrl(result.image, 128)}
                                                        placeholderSrc={getOptimizedImageUrl(result.image, 32)}
                                                        alt=""
                                                        className="search-result-cover"
                                                        srcSet={getOptimizedImageSrcSet(result.image, [64, 96, 128])}
                                                        sizes="52px"
                                                        loading="lazy"
                                                        decoding="async"
                                                        fetchPriority="low"
                                                        width={52}
                                                        height={52}
                                                    />
                                                ) : (
                                                    <div className="search-result-cover placeholder" />
                                                )}

                                                <div className="search-result-content">
                                                    <strong>{result.title}</strong>
                                                    {result.author && <span>{result.author}</span>}
                                                    <small>{result.category || t('common.podcast')}</small>
                                                </div>
                                            </button>

                                            <button
                                                type="button"
                                                className={`btn ${isSubscribed ? 'btn-secondary' : 'btn-primary'} search-subscribe-btn`}
                                                disabled={buttonDisabled}
                                                onClick={() => {
                                                    if (!result.feedUrl || isSubscribed) {
                                                        return;
                                                    }

                                                    subscribeToFeed(result.feedUrl);
                                                }}
                                            >
                                                {buttonLabel}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                </section>
            </div>
        </div>
    );
}

import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Scissors, Sparkles } from 'lucide-react';
import { statsApi, BlockedAdsStatsResponse } from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import { getOptimizedImageUrl } from '../../utils/image';
import './BlockedAdsChart.css';

const PALETTE = [
    'var(--color-accent)', // primary user accent
    '#10b981', // emerald
    '#f59e0b', // amber
    '#ec4899', // pink
    '#8b5cf6', // purple
    '#06b6d4', // cyan
    '#f97316', // orange
    '#14b8a6', // teal
    '#6366f1', // indigo
    '#e11d48', // rose
];

function formatDurationText(totalSeconds: number): string {
    const rounded = Math.round(totalSeconds);
    const hours = Math.floor(rounded / 3600);
    const mins = Math.floor((rounded % 3600) / 60);
    const secs = rounded % 60;

    if (hours > 0) {
        return mins > 0 ? `${hours} Std. ${mins} Min.` : `${hours} Std.`;
    }
    if (mins > 0) {
        return secs > 0 ? `${mins} Min. ${secs} Sek.` : `${mins} Min.`;
    }
    return `${secs} Sek.`;
}

function formatMinutesShort(totalSeconds: number): string {
    const mins = Math.round(totalSeconds / 60);
    if (mins < 1) {
        return `${Math.round(totalSeconds)}s`;
    }
    return `${mins}m`;
}

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
    const angleInRadians = (angleInDegrees - 90) * Math.PI / 180.0;
    return {
        x: centerX + (radius * Math.cos(angleInRadians)),
        y: centerY + (radius * Math.sin(angleInRadians))
    };
}

function describeArc(x: number, y: number, rInner: number, rOuter: number, startAngle: number, endAngle: number) {
    // Clamp to avoid overlapping at 360
    const diff = endAngle - startAngle;
    const safeEnd = diff >= 359.99 ? startAngle + 359.99 : endAngle;

    const startOuter = polarToCartesian(x, y, rOuter, safeEnd);
    const endOuter = polarToCartesian(x, y, rOuter, startAngle);
    const startInner = polarToCartesian(x, y, rInner, safeEnd);
    const endInner = polarToCartesian(x, y, rInner, startAngle);

    const largeArcFlag = diff <= 180 ? '0' : '1';

    return [
        'M', startOuter.x, startOuter.y,
        'A', rOuter, rOuter, 0, largeArcFlag, 0, endOuter.x, endOuter.y,
        'L', endInner.x, endInner.y,
        'A', rInner, rInner, 0, largeArcFlag, 1, startInner.x, startInner.y,
        'Z'
    ].join(' ');
}

export default function BlockedAdsChart() {
    const { t } = useI18n();
    const navigate = useNavigate();
    const [data, setData] = useState<BlockedAdsStatsResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [activePodcastId, setActivePodcastId] = useState<number | null>(null);

    useEffect(() => {
        let isMounted = true;
        statsApi.getBlockedAdsStats()
            .then(res => {
                if (isMounted) setData(res);
            })
            .catch(err => {
                console.error('Failed to load blocked ads stats:', err);
            })
            .finally(() => {
                if (isMounted) setLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, []);

    const totalSeconds = data?.totalBlockedSeconds || 0;
    const podcasts = data?.podcasts || [];

    // Map each podcast to a slice angle and color
    const chartSlices = useMemo(() => {
        if (totalSeconds <= 0 || podcasts.length === 0) return [];

        let currentAngle = 0;
        return podcasts.map((pod, index) => {
            const fraction = pod.totalBlockedSeconds / totalSeconds;
            const sweep = fraction * 360;
            const startAngle = currentAngle;
            const endAngle = currentAngle + sweep;
            currentAngle += sweep;

            const color = PALETTE[index % PALETTE.length];
            const percent = Math.round(fraction * 100);

            // Slightly reduce angle range to create a crisp 1.5 deg gap between slices if >1 slice
            const gap = podcasts.length > 1 ? Math.min(1.5, sweep * 0.1) : 0;

            const path = describeArc(110, 110, 60, 96, startAngle + gap / 2, endAngle - gap / 2);

            return {
                ...pod,
                color,
                percent,
                startAngle,
                endAngle,
                path
            };
        });
    }, [podcasts, totalSeconds]);

    const activePodcast = useMemo(() => {
        if (!activePodcastId) return null;
        return chartSlices.find(p => p.podcastId === activePodcastId) || null;
    }, [activePodcastId, chartSlices]);

    if (loading) {
        return (
            <div className="blocked-ads-card">
                <div className="blocked-ads-loading">
                    <div className="spinner"></div>
                </div>
            </div>
        );
    }

    if (!data || totalSeconds <= 0 || podcasts.length === 0) {
        return (
            <div className="blocked-ads-card">
                <div className="blocked-ads-header">
                    <div className="blocked-ads-title-group">
                        <Scissors size={18} className="blocked-ads-title-icon" />
                        <h4>{t('settings.blockedAdsTitle')}</h4>
                    </div>
                </div>
                <div className="blocked-ads-empty">
                    <Scissors size={32} className="ai-debug-empty-icon" />
                    <p>{t('settings.blockedAdsEmpty')}</p>
                    <span className="text-muted" style={{ fontSize: '0.8rem', marginTop: '0.35rem' }}>
                        {t('settings.blockedAdsEmptyDesc')}
                    </span>
                </div>
            </div>
        );
    }

    const formattedTotalDuration = formatDurationText(totalSeconds);

    return (
        <div className="blocked-ads-card section-reveal">
            <div className="blocked-ads-header">
                <div className="blocked-ads-title-group">
                    <Scissors size={18} className="blocked-ads-title-icon" />
                    <h4>{t('settings.blockedAdsTitle')}</h4>
                </div>
            </div>

            {/* Concise summary sentence */}
            <div className="blocked-ads-summary-banner">
                <Sparkles size={16} className="blocked-ads-summary-highlight" />
                <span>
                    Insgesamt wurden bereits <strong className="blocked-ads-summary-highlight">{formattedTotalDuration}</strong> Werbung aus <strong>{data.totalEpisodesCount} Folgen</strong> ({data.totalSegmentsCount} Werbeblöcke) entfernt.
                </span>
            </div>

            <div className="blocked-ads-body">
                {/* SVG Donut Chart */}
                <div className="blocked-ads-chart-wrap">
                    <svg
                        viewBox="0 0 220 220"
                        className={`blocked-ads-donut-svg ${activePodcastId !== null ? 'has-selection' : ''}`}
                    >
                        {chartSlices.map(slice => {
                            const isActive = activePodcastId === slice.podcastId;
                            return (
                                <path
                                    key={slice.podcastId}
                                    d={slice.path}
                                    fill={slice.color}
                                    className={`blocked-ads-slice ${isActive ? 'is-active' : ''}`}
                                    onMouseEnter={() => setActivePodcastId(slice.podcastId)}
                                    onMouseLeave={() => setActivePodcastId(null)}
                                    onClick={() => navigate(`/podcast/${slice.podcastId}`, { state: { backTo: '/settings' } })}
                                    role="button"
                                    aria-label={`${slice.podcastTitle} öffnen`}
                                />
                            );
                        })}

                        {/* Donut Center Display */}
                        <g className="blocked-ads-center-text">
                            {activePodcast ? (
                                <>
                                    <text x="110" y="105" className="blocked-ads-center-value" fill={activePodcast.color}>
                                        {activePodcast.percent}%
                                    </text>
                                    <text x="110" y="125" className="blocked-ads-center-label">
                                        {formatMinutesShort(activePodcast.totalBlockedSeconds)}
                                    </text>
                                </>
                            ) : (
                                <>
                                    <text x="110" y="105" className="blocked-ads-center-value">
                                        {formatMinutesShort(totalSeconds)}
                                    </text>
                                    <text x="110" y="125" className="blocked-ads-center-label">
                                        {t('settings.blockedAdsTotal')}
                                    </text>
                                </>
                            )}
                        </g>
                    </svg>
                </div>

                {/* Podcast Ranking Breakdown */}
                <div className="blocked-ads-ranking-wrap">
                    <ul className="blocked-ads-ranking-list" role="list">
                        {chartSlices.map(slice => {
                            const isActive = activePodcastId === slice.podcastId;
                            const thumb = getOptimizedImageUrl(slice.podcastImageUrl, 56) || '/icon-192.png';

                            return (
                                <li
                                    key={slice.podcastId}
                                    className={`blocked-ads-ranking-item ${isActive ? 'is-active' : ''}`}
                                    onMouseEnter={() => setActivePodcastId(slice.podcastId)}
                                    onMouseLeave={() => setActivePodcastId(null)}
                                    onClick={() => navigate(`/podcast/${slice.podcastId}`, { state: { backTo: '/settings' } })}
                                    role="link"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            navigate(`/podcast/${slice.podcastId}`, { state: { backTo: '/settings' } });
                                        }
                                    }}
                                    title={`${slice.podcastTitle} öffnen`}
                                >
                                    <div className="blocked-ads-ranking-row">
                                        <div className="blocked-ads-ranking-left">
                                            <span
                                                className="blocked-ads-color-indicator"
                                                style={{ backgroundColor: slice.color }}
                                                aria-hidden="true"
                                            />
                                            <img
                                                src={thumb}
                                                alt=""
                                                className="blocked-ads-podcast-thumb"
                                                aria-hidden="true"
                                            />
                                            <div className="blocked-ads-podcast-meta">
                                                <span className="blocked-ads-podcast-title" title={slice.podcastTitle}>
                                                    {slice.podcastTitle}
                                                </span>
                                                <span className="blocked-ads-podcast-episodes">
                                                    {t('settings.blockedAdsEpisodes', { count: slice.episodeCount })} • {t('settings.blockedAdsSegments', { count: slice.adSegmentsCount })}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="blocked-ads-ranking-right">
                                            <span className="blocked-ads-duration-text">
                                                {formatDurationText(slice.totalBlockedSeconds)}
                                            </span>
                                            <span className="blocked-ads-percent-badge">
                                                {slice.percent}%
                                            </span>
                                        </div>
                                    </div>

                                    {/* Proportional progress track */}
                                    <div className="blocked-ads-progress-track" aria-hidden="true">
                                        <div
                                            className="blocked-ads-progress-fill"
                                            style={{
                                                width: `${slice.percent}%`,
                                                backgroundColor: slice.color
                                            }}
                                        />
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            </div>
        </div>
    );
}

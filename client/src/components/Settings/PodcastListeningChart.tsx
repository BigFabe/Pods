import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Headphones, Sparkles } from 'lucide-react';
import { statsApi, PodcastListeningStatsResponse } from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import { getOptimizedImageUrl } from '../../utils/image';
import './PodcastListeningChart.css';

const PALETTE = [
    'var(--color-accent)', // primary user accent for #1
    '#10b981', // emerald
    '#f59e0b', // amber
    '#ec4899', // pink
    '#8b5cf6', // purple
    '#06b6d4', // cyan
    '#f97316', // orange
];
const OTHERS_COLOR = '#64748b'; // slate for remainder

function formatDurationText(totalSeconds: number): string {
    const rounded = Math.round(totalSeconds);
    const hours = Math.floor(rounded / 3600);
    const mins = Math.floor((rounded % 3600) / 60);

    if (hours > 0) {
        return mins > 0 ? `${hours} Std. ${mins} Min.` : `${hours} Std.`;
    }
    if (mins > 0) {
        return `${mins} Min.`;
    }
    return `${rounded} Sek.`;
}

function formatHoursShort(totalSeconds: number): string {
    const hours = Math.round(totalSeconds / 3600);
    if (hours < 1) {
        const mins = Math.round(totalSeconds / 60);
        return `${mins}m`;
    }
    return `${hours}h`;
}

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
    const angleInRadians = (angleInDegrees - 90) * Math.PI / 180.0;
    return {
        x: centerX + (radius * Math.cos(angleInRadians)),
        y: centerY + (radius * Math.sin(angleInRadians))
    };
}

function describeArc(x: number, y: number, rInner: number, rOuter: number, startAngle: number, endAngle: number) {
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

export default function PodcastListeningChart() {
    const { t } = useI18n();
    const navigate = useNavigate();
    const [data, setData] = useState<PodcastListeningStatsResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [activePodcastId, setActivePodcastId] = useState<number | string | null>(null);

    useEffect(() => {
        let isMounted = true;
        statsApi.getPodcastListeningStats()
            .then(res => {
                if (isMounted) setData(res);
            })
            .catch(err => {
                console.error('Failed to load podcast listening stats:', err);
            })
            .finally(() => {
                if (isMounted) setLoading(false);
            });

        return () => {
            isMounted = false;
        };
    }, []);

    const totalSeconds = data?.totalListenedSeconds || 0;
    const podcasts = data?.podcasts || [];

    // Top 7 + Others grouping for the donut chart
    const { chartSlices, colorMap } = useMemo(() => {
        if (totalSeconds <= 0 || podcasts.length === 0) return { chartSlices: [], colorMap: new Map<number, string>() };

        const colors = new Map<number, string>();
        const topPodcasts = podcasts.slice(0, 7);
        const otherPodcasts = podcasts.slice(7);

        const slicesData: Array<{
            id: number | string;
            title: string;
            totalListenedSeconds: number;
            color: string;
        }> = topPodcasts.map((p, i) => {
            const color = PALETTE[i % PALETTE.length];
            colors.set(p.podcastId, color);
            return {
                id: p.podcastId,
                title: p.podcastTitle,
                totalListenedSeconds: p.totalListenedSeconds,
                color,
            };
        });

        if (otherPodcasts.length > 0) {
            const othersSeconds = otherPodcasts.reduce((acc, p) => acc + p.totalListenedSeconds, 0);
            slicesData.push({
                id: 'others',
                title: t('settings.listeningByPodcastOthers', { count: otherPodcasts.length }),
                totalListenedSeconds: othersSeconds,
                color: OTHERS_COLOR,
            });
            otherPodcasts.forEach(p => colors.set(p.podcastId, OTHERS_COLOR));
        }

        let currentAngle = 0;
        const slices = slicesData.map(slice => {
            const fraction = slice.totalListenedSeconds / totalSeconds;
            const sweep = fraction * 360;
            const startAngle = currentAngle;
            const endAngle = currentAngle + sweep;
            currentAngle += sweep;

            const percent = Math.round(fraction * 100);
            const gap = slicesData.length > 1 ? Math.min(1.5, sweep * 0.1) : 0;
            const path = describeArc(110, 110, 60, 96, startAngle + gap / 2, endAngle - gap / 2);

            return {
                ...slice,
                percent,
                startAngle,
                endAngle,
                path,
            };
        });

        return { chartSlices: slices, colorMap: colors };
    }, [podcasts, totalSeconds, t]);

    const activeSlice = useMemo(() => {
        if (!activePodcastId) return null;
        return chartSlices.find(s => s.id === activePodcastId) || null;
    }, [activePodcastId, chartSlices]);

    if (loading) {
        return (
            <div className="podcast-listening-card">
                <div className="podcast-listening-loading">
                    <div className="spinner"></div>
                </div>
            </div>
        );
    }

    if (!data || totalSeconds <= 0 || podcasts.length === 0) {
        return null;
    }

    const formattedTotal = formatDurationText(totalSeconds);

    return (
        <div className="podcast-listening-card section-reveal">
            <div className="podcast-listening-header">
                <div className="podcast-listening-title-group">
                    <Headphones size={18} className="podcast-listening-title-icon" />
                    <h4>{t('settings.listeningByPodcastTitle')}</h4>
                </div>
            </div>

            {/* Summary sentence */}
            <div className="podcast-listening-summary-banner">
                <Sparkles size={16} className="podcast-listening-summary-highlight" />
                <span>
                    Insgesamt wurden bereits <strong className="podcast-listening-summary-highlight">{formattedTotal}</strong> über <strong>{data.totalPodcastsCount} verschiedene Podcasts</strong> gehört.
                </span>
            </div>

            <div className="podcast-listening-body">
                {/* SVG Donut Chart */}
                <div className="podcast-listening-chart-wrap">
                    <svg
                        viewBox="0 0 220 220"
                        className={`podcast-listening-donut-svg ${activePodcastId !== null ? 'has-selection' : ''}`}
                    >
                        {chartSlices.map(slice => {
                            const isActive = activePodcastId === slice.id;
                            return (
                                <path
                                    key={String(slice.id)}
                                    d={slice.path}
                                    fill={slice.color}
                                    className={`podcast-listening-slice ${isActive ? 'is-active' : ''}`}
                                    onMouseEnter={() => setActivePodcastId(slice.id)}
                                    onMouseLeave={() => setActivePodcastId(null)}
                                    onClick={() => {
                                        if (typeof slice.id === 'number') {
                                            navigate(`/podcast/${slice.id}`, { state: { backTo: '/settings' } });
                                        } else {
                                            setActivePodcastId(prev => prev === slice.id ? null : slice.id);
                                        }
                                    }}
                                    role="button"
                                    aria-label={`${slice.title} öffnen`}
                                />
                            );
                        })}

                        {/* Donut Center Display */}
                        <g className="podcast-listening-center-text">
                            {activeSlice ? (
                                <>
                                    <text x="110" y="105" className="podcast-listening-center-value" fill={activeSlice.color}>
                                        {activeSlice.percent}%
                                    </text>
                                    <text x="110" y="125" className="podcast-listening-center-label">
                                        {formatHoursShort(activeSlice.totalListenedSeconds)}
                                    </text>
                                </>
                            ) : (
                                <>
                                    <text x="110" y="105" className="podcast-listening-center-value">
                                        {formatHoursShort(totalSeconds)}
                                    </text>
                                    <text x="110" y="125" className="podcast-listening-center-label">
                                        {t('settings.listeningTotal')}
                                    </text>
                                </>
                            )}
                        </g>
                    </svg>
                </div>

                {/* Podcast Ranking List */}
                <div className="podcast-listening-ranking-wrap">
                    <ul className="podcast-listening-ranking-list" role="list">
                        {podcasts.map(pod => {
                            const isActive = activePodcastId === pod.podcastId;
                            const color = colorMap.get(pod.podcastId) || OTHERS_COLOR;
                            const percent = Math.round((pod.totalListenedSeconds / totalSeconds) * 100);
                            const thumb = getOptimizedImageUrl(pod.podcastImageUrl, 56) || '/icon-192.png';

                            return (
                                <li
                                    key={pod.podcastId}
                                    className={`podcast-listening-ranking-item ${isActive ? 'is-active' : ''}`}
                                    onMouseEnter={() => setActivePodcastId(pod.podcastId)}
                                    onMouseLeave={() => setActivePodcastId(null)}
                                    onClick={() => navigate(`/podcast/${pod.podcastId}`, { state: { backTo: '/settings' } })}
                                    role="link"
                                    tabIndex={0}
                                    onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') {
                                            navigate(`/podcast/${pod.podcastId}`, { state: { backTo: '/settings' } });
                                        }
                                    }}
                                    title={`${pod.podcastTitle} öffnen`}
                                >
                                    <div className="podcast-listening-row">
                                        <div className="podcast-listening-ranking-left">
                                            <span
                                                className="podcast-listening-color-indicator"
                                                style={{ backgroundColor: color }}
                                                aria-hidden="true"
                                            />
                                            <img
                                                src={thumb}
                                                alt=""
                                                className="podcast-listening-podcast-thumb"
                                                aria-hidden="true"
                                            />
                                            <div className="podcast-listening-podcast-meta">
                                                <span className="podcast-listening-podcast-title" title={pod.podcastTitle}>
                                                    {pod.podcastTitle}
                                                </span>
                                                <span className="podcast-listening-podcast-episodes">
                                                    {t('settings.blockedAdsEpisodes', { count: pod.episodesCount })}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="podcast-listening-ranking-right">
                                            <span className="podcast-listening-duration-text">
                                                {formatDurationText(pod.totalListenedSeconds)}
                                            </span>
                                            <span className="podcast-listening-percent-badge">
                                                {percent}%
                                            </span>
                                        </div>
                                    </div>

                                    {/* Progress track */}
                                    <div className="podcast-listening-progress-track" aria-hidden="true">
                                        <div
                                            className="podcast-listening-progress-fill"
                                            style={{
                                                width: `${percent}%`,
                                                backgroundColor: color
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

import { useEffect, useMemo, useState } from 'react';
import {
    ListeningHeatmapDay,
    ListeningHeatmapResponse,
    statsApi,
} from '../../services/api';
import { useI18n } from '../../contexts/I18nContext';
import BlockedAdsChart from './BlockedAdsChart';
import PodcastListeningChart from './PodcastListeningChart';
import './ListeningHeatmap.css';

type HeatmapCell = ListeningHeatmapDay | null;
type MonthLabel = {
    label: string;
    weekIndex: number;
    span: number;
};

const DISPLAY_DAYS = 365;
const WEEKDAY_LABELS: Record<'de' | 'en', string[]> = {
    de: ['Mo', '', 'Mi', '', 'Fr', '', 'So'],
    en: ['Mon', '', 'Wed', '', 'Fri', '', 'Sun'],
};

function getWeekdayIndex(dateKey: string): number {
    const date = new Date(`${dateKey}T12:00:00Z`);
    return (date.getUTCDay() + 6) % 7;
}

function buildHeatmapWeeks(days: ListeningHeatmapDay[]): HeatmapCell[][] {
    if (days.length === 0) {
        return [];
    }

    const leadingEmptyDays = getWeekdayIndex(days[0].date);
    const paddedDays: HeatmapCell[] = Array.from({ length: leadingEmptyDays }, () => null);
    paddedDays.push(...days);

    const weeks: HeatmapCell[][] = [];
    for (let index = 0; index < paddedDays.length; index += 7) {
        const week = paddedDays.slice(index, index + 7);
        while (week.length < 7) {
            week.push(null);
        }

        weeks.push(week);
    }

    return weeks;
}

function buildMonthLabels(weeks: HeatmapCell[][], locale: string): MonthLabel[] {
    let previousMonthKey = '';
    const labels: MonthLabel[] = [];
    const monthFormatter = new Intl.DateTimeFormat(locale, { month: 'short' });

    weeks.forEach((week, weekIndex) => {
        const firstOfMonth = week.find((day) => day && day.date.slice(8) === '01') ?? null;
        if (!firstOfMonth) {
            return;
        }

        const monthKey = firstOfMonth.date.slice(0, 7);
        if (monthKey === previousMonthKey) {
            return;
        }

        previousMonthKey = monthKey;
        labels.push({
            label: monthFormatter.format(new Date(`${monthKey}-01T12:00:00Z`)),
            weekIndex,
            span: Math.min(3, weeks.length - weekIndex),
        });
    });

    return labels;
}

function getHeatmapLevel(listenedSeconds: number, maxListenedSeconds: number): number {
    if (listenedSeconds <= 0 || maxListenedSeconds <= 0) {
        return 0;
    }

    const normalized = Math.sqrt(listenedSeconds / maxListenedSeconds);
    return Math.max(1, Math.min(4, Math.ceil(normalized * 4)));
}

export default function ListeningHeatmap() {
    const { language, locale, t } = useI18n();
    const [stats, setStats] = useState<ListeningHeatmapResponse | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let isCancelled = false;

        async function loadListeningHeatmap() {
            try {
                const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
                const response = await statsApi.getListeningHeatmap(DISPLAY_DAYS, timeZone);

                if (!isCancelled) {
                    setStats(response);
                    setError(null);
                }
            } catch {
                if (!isCancelled) {
                    setError(t('settings.heatmapLoadError'));
                }
            } finally {
                if (!isCancelled) {
                    setLoading(false);
                }
            }
        }

        void loadListeningHeatmap();

        return () => {
            isCancelled = true;
        };
    }, [t]);

    const heatmap = stats?.heatmap ?? [];
    const heatmapWeeks = useMemo(() => buildHeatmapWeeks(heatmap), [heatmap]);
    const monthLabels = useMemo(() => buildMonthLabels(heatmapWeeks, locale), [heatmapWeeks, locale]);
    const weekdayLabels = WEEKDAY_LABELS[language];
    const maxListenedSeconds = stats?.maxListenedSeconds ?? 0;
    const hasListeningData = heatmap.some((day) => day.listenedSeconds > 0);
    const minuteFormatter = useMemo(
        () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
        [locale]
    );

    const getHeatmapCellLabel = (day: ListeningHeatmapDay) => {
        const totalMinutes = Math.round(day.listenedSeconds / 60);
        if (totalMinutes === 1) {
            return t('common.oneMinute');
        }

        return t('common.minutes', { count: minuteFormatter.format(totalMinutes) });
    };

    return (
        <section className="settings-section listening-heatmap-section">
            <div className="settings-section-header listening-heatmap-header">
                <h3>{t('settings.listeningStats')}</h3>
            </div>

            <div className="listening-heatmap-card">
                {loading ? (
                    <div className="listening-heatmap-loading">
                        <div className="spinner"></div>
                    </div>
                ) : error ? (
                    <div className="listening-heatmap-empty">
                        <p>{error}</p>
                    </div>
                ) : (
                    <>
                        {hasListeningData ? (
                            <div className="listening-heatmap-board">
                                <div className="listening-heatmap-months" aria-hidden="true">
                                    <div className="listening-heatmap-month-spacer" />
                                    <div className="listening-heatmap-month-row">
                                        {monthLabels.map(({ label, weekIndex, span }) => (
                                            <span
                                                key={`${label}-${weekIndex}`}
                                                className="listening-heatmap-month-label"
                                                style={{ gridColumn: `${weekIndex + 1} / span ${span}` }}
                                            >
                                                {label}
                                            </span>
                                        ))}
                                    </div>
                                </div>

                                <div className="listening-heatmap-grid-shell">
                                    <div className="listening-heatmap-weekdays" aria-hidden="true">
                                        {weekdayLabels.map((label, index) => (
                                            <span key={`${label || 'weekday'}-${index}`}>{label}</span>
                                        ))}
                                    </div>

                                    <div className="listening-heatmap-grid" role="list" aria-label={t('settings.heatmapAria')}>
                                        {heatmapWeeks.map((week, weekIndex) => (
                                            <div key={`week-${weekIndex}`} className="listening-heatmap-week">
                                                {week.map((day, dayIndex) => {
                                                    if (!day) {
                                                        return <span key={`empty-${weekIndex}-${dayIndex}`} className="listening-heatmap-cell is-empty" aria-hidden="true" />;
                                                    }

                                                    const level = getHeatmapLevel(day.listenedSeconds, maxListenedSeconds);
                                                    const label = getHeatmapCellLabel(day);

                                                    return (
                                                        <span
                                                            key={day.date}
                                                            role="listitem"
                                                            className={`listening-heatmap-cell level-${level}`}
                                                            data-tooltip={label}
                                                            title={label}
                                                            aria-label={label}
                                                        />
                                                    );
                                                })}
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div className="listening-heatmap-empty">
                                <p>{t('settings.noListeningData')}</p>
                            </div>
                        )}
                    </>
                )}
            </div>

            <PodcastListeningChart />

            <BlockedAdsChart />
        </section>
    );
}

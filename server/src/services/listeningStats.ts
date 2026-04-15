import { dbAll, dbRun } from '../db/database';

const DEFAULT_HEATMAP_DAYS = 365;
const MAX_HEATMAP_DAYS = 366;
const DAY_IN_MS = 24 * 60 * 60 * 1000;

type ListeningActivityRow = {
    listened_seconds: number | null;
    recorded_at: string;
};

type HeatmapBestDay = {
    date: string;
    listenedSeconds: number;
};

type HeatmapDay = {
    date: string;
    listenedSeconds: number;
};

export type ListeningHeatmapResponse = {
    generatedAt: string;
    timeZone: string;
    days: number;
    rangeStart: string;
    rangeEnd: string;
    maxListenedSeconds: number;
    heatmap: HeatmapDay[];
    summary: {
        totalListenedSeconds: number;
        activeDays: number;
        averageActiveDaySeconds: number;
        currentStreak: number;
        longestStreak: number;
        bestDay: HeatmapBestDay | null;
    };
};

export function recordListeningActivity(
    episodeId: number,
    listenedSeconds: number,
    recordedAt: string,
    sourceDeviceId?: string | null,
    sourceSessionId?: string | null,
) {
    if (!Number.isFinite(listenedSeconds) || listenedSeconds <= 0) {
        return;
    }

    dbRun(
        `INSERT INTO listening_activity_events (
            episode_id,
            listened_seconds,
            recorded_at,
            source_device_id,
            source_session_id
        ) VALUES (?, ?, ?, ?, ?)`,
        [
            episodeId,
            roundSeconds(listenedSeconds),
            normalizeTimestamp(recordedAt) ?? new Date().toISOString(),
            normalizeIdentifier(sourceDeviceId),
            normalizeIdentifier(sourceSessionId),
        ],
    );
}

export function getListeningHeatmap(days: number = DEFAULT_HEATMAP_DAYS, timeZone?: string): ListeningHeatmapResponse {
    const safeDays = clampDays(days);
    const safeTimeZone = getSafeTimeZone(timeZone);
    const formatter = createDateKeyFormatter(safeTimeZone);
    const rangeEnd = formatDateKey(new Date(), formatter);
    const rangeStart = shiftDateKey(rangeEnd, -(safeDays - 1));
    const queryStart = new Date(Date.now() - (safeDays + 2) * DAY_IN_MS).toISOString();
    const rows = dbAll(
        `SELECT listened_seconds, recorded_at
         FROM listening_activity_events
         WHERE recorded_at >= ?
         ORDER BY recorded_at ASC`,
        [queryStart],
    ) as ListeningActivityRow[];

    const totalsByDay = new Map<string, number>();
    for (const row of rows) {
        const recordedAt = new Date(row.recorded_at);
        if (Number.isNaN(recordedAt.getTime())) {
            continue;
        }

        const dateKey = formatDateKey(recordedAt, formatter);
        if (dateKey < rangeStart || dateKey > rangeEnd) {
            continue;
        }

        const listenedSeconds = normalizeSeconds(row.listened_seconds);
        totalsByDay.set(dateKey, roundSeconds((totalsByDay.get(dateKey) ?? 0) + listenedSeconds));
    }

    const heatmap: HeatmapDay[] = [];
    for (let index = 0; index < safeDays; index += 1) {
        const date = shiftDateKey(rangeStart, index);
        heatmap.push({
            date,
            listenedSeconds: roundSeconds(totalsByDay.get(date) ?? 0),
        });
    }

    const summary = summarizeHeatmap(heatmap);

    return {
        generatedAt: new Date().toISOString(),
        timeZone: safeTimeZone,
        days: safeDays,
        rangeStart,
        rangeEnd,
        maxListenedSeconds: summary.bestDay?.listenedSeconds ?? 0,
        heatmap,
        summary,
    };
}

function summarizeHeatmap(heatmap: HeatmapDay[]) {
    let totalListenedSeconds = 0;
    let activeDays = 0;
    let longestStreak = 0;
    let currentStreak = 0;
    let streak = 0;
    let bestDay: HeatmapBestDay | null = null;

    for (const day of heatmap) {
        totalListenedSeconds += day.listenedSeconds;

        if (day.listenedSeconds > 0) {
            activeDays += 1;
            streak += 1;
            if (!bestDay || day.listenedSeconds > bestDay.listenedSeconds) {
                bestDay = {
                    date: day.date,
                    listenedSeconds: day.listenedSeconds,
                };
            }
        } else {
            streak = 0;
        }

        longestStreak = Math.max(longestStreak, streak);
    }

    for (let index = heatmap.length - 1; index >= 0; index -= 1) {
        if (heatmap[index].listenedSeconds <= 0) {
            break;
        }

        currentStreak += 1;
    }

    return {
        totalListenedSeconds: roundSeconds(totalListenedSeconds),
        activeDays,
        averageActiveDaySeconds: activeDays > 0 ? roundSeconds(totalListenedSeconds / activeDays) : 0,
        currentStreak,
        longestStreak,
        bestDay,
    };
}

function clampDays(value: number): number {
    if (!Number.isFinite(value)) {
        return DEFAULT_HEATMAP_DAYS;
    }

    return Math.min(MAX_HEATMAP_DAYS, Math.max(1, Math.round(value)));
}

function getSafeTimeZone(value: string | undefined): string {
    if (!value) {
        return 'UTC';
    }

    try {
        Intl.DateTimeFormat('en-US', { timeZone: value }).format(new Date());
        return value;
    } catch {
        return 'UTC';
    }
}

function createDateKeyFormatter(timeZone: string): Intl.DateTimeFormat {
    return new Intl.DateTimeFormat('en-US', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });
}

function formatDateKey(date: Date, formatter: Intl.DateTimeFormat): string {
    let year = '';
    let month = '';
    let day = '';

    for (const part of formatter.formatToParts(date)) {
        if (part.type === 'year') {
            year = part.value;
        } else if (part.type === 'month') {
            month = part.value;
        } else if (part.type === 'day') {
            day = part.value;
        }
    }

    return `${year}-${month}-${day}`;
}

function shiftDateKey(dateKey: string, days: number): string {
    const [year, month, day] = dateKey.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

function normalizeSeconds(value: number | null): number {
    const numeric = typeof value === 'number' ? value : Number(value ?? 0);
    if (!Number.isFinite(numeric)) {
        return 0;
    }

    return Math.max(0, numeric);
}

function normalizeTimestamp(value: string): string | null {
    const parsed = Date.parse(value);
    if (Number.isNaN(parsed)) {
        return null;
    }

    return new Date(parsed).toISOString();
}

function normalizeIdentifier(value: string | null | undefined): string | null {
    if (!value) {
        return null;
    }

    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
}

function roundSeconds(value: number): number {
    return Math.round(value * 10) / 10;
}

// Shared formatting utilities for the podcast client

export type SupportedLocale = 'de-DE' | 'en-US';

function isGermanLocale(locale: SupportedLocale): boolean {
    return locale.startsWith('de');
}

export function formatDuration(seconds: number): string {
    if (!seconds || seconds <= 0) return '0m';

    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);

    if (hours > 0) {
        return `${hours}h ${minutes}m`;
    }
    return `${minutes}m`;
}

export function formatSecondsToTimestamp(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
    const totalSecs = Math.floor(seconds);
    const hours = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    if (hours > 0) {
        return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function formatExactDuration(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds <= 0) return '0s';
    const totalSecs = Math.round(seconds);
    const hours = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;

    const parts: string[] = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (mins > 0) parts.push(`${mins}m`);
    if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);
    return parts.join(' ');
}

export function formatTimeLeft(currentTime: number, duration: number, locale: SupportedLocale = 'de-DE'): string {
    const remaining = Math.max(0, duration - currentTime);

    const hours = Math.floor(remaining / 3600);
    const minutes = Math.floor((remaining % 3600) / 60);

    if (hours > 0) {
        return isGermanLocale(locale) ? `${hours}h ${minutes}m übrig` : `${hours}h ${minutes}m left`;
    }

    return isGermanLocale(locale) ? `${minutes}m übrig` : `${minutes}m left`;
}

export function formatRelativeDate(dateString: string, locale: SupportedLocale = 'de-DE'): string {
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) {
        return isGermanLocale(locale) ? 'Unbekannt' : 'Unknown';
    }

    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 3600 * 24));

    if (diffDays === 0) return isGermanLocale(locale) ? 'Heute' : 'Today';
    if (diffDays === 1) return isGermanLocale(locale) ? 'Gestern' : 'Yesterday';
    if (diffDays < 7) {
        return isGermanLocale(locale) ? `Vor ${diffDays} Tagen` : `${diffDays} days ago`;
    }

    return date.toLocaleDateString(locale, {
        month: 'short',
        day: 'numeric',
    });
}

export function formatFullDate(dateString: string, locale: SupportedLocale = 'de-DE'): string {
    const date = new Date(dateString);
    return date.toLocaleDateString(locale, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
    });
}

export function getProgress(currentTime?: number, duration?: number): number {
    if (!currentTime || !duration || duration === 0) return 0;
    return Math.min(100, (currentTime / duration) * 100);
}

export interface EpisodeChapter {
    startTime: number;
    title: string;
}

function parseChapterStartTime(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
        return value;
    }

    if (typeof value === 'string') {
        const parsed = Number(value.trim());
        if (Number.isFinite(parsed)) {
            return parsed;
        }
    }

    return null;
}

export function parseChaptersJson(chaptersJson?: string | null): EpisodeChapter[] {
    if (!chaptersJson || typeof chaptersJson !== 'string') return [];

    const trimmed = chaptersJson.trim();
    if (!trimmed) return [];

    let payload: unknown;
    try {
        payload = JSON.parse(trimmed);
    } catch {
        return [];
    }

    const items = Array.isArray(payload)
        ? payload
        : Array.isArray((payload as { chapters?: unknown[] } | null)?.chapters)
            ? (payload as { chapters: unknown[] }).chapters
            : [];

    const chapters = items
        .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const obj = item as Record<string, unknown>;
            const startTime = parseChapterStartTime(obj.startTime ?? obj.start ?? obj.time);
            const titleRaw = obj.title ?? obj.name;
            const title = typeof titleRaw === 'string' ? titleRaw.trim() : '';
            if (startTime === null || !Number.isFinite(startTime) || startTime < 0 || title.length === 0) {
                return null;
            }
            return { startTime, title };
        })
        .filter((chapter): chapter is EpisodeChapter => chapter !== null)
        .sort((a, b) => a.startTime - b.startTime);

    const result: EpisodeChapter[] = [];
    let lastStart = -1;
    for (const chapter of chapters) {
        const roundedStart = Math.round(chapter.startTime * 1000) / 1000;
        if (roundedStart === lastStart) continue;
        result.push({ startTime: roundedStart, title: chapter.title });
        lastStart = roundedStart;
    }

    return result;
}

import { dbGet, dbRun } from '../db/database';

export const DEFAULT_COMPLETION_THRESHOLD_PERCENT = 95;
export const MIN_COMPLETION_THRESHOLD_PERCENT = 1;
export const MAX_COMPLETION_THRESHOLD_PERCENT = 100;
export const DEFAULT_PLAYBACK_RATE = 1;
export const MIN_PLAYBACK_RATE = 0.5;
export const MAX_PLAYBACK_RATE = 3;

const COMPLETION_THRESHOLD_SETTING_KEY = 'completion_threshold_percent';
const DEFAULT_PLAYBACK_RATE_SETTING_KEY = 'default_playback_rate';

export function getCompletionThresholdPercent(): number {
    const stored = dbGet('SELECT value FROM settings WHERE key = ?', [COMPLETION_THRESHOLD_SETTING_KEY]) as {
        value?: string | null;
    } | null;

    return coerceCompletionThresholdPercent(stored?.value);
}

export function setCompletionThresholdPercent(value: unknown): number {
    const normalized = normalizeCompletionThresholdPercent(value);
    if (normalized === null) {
        throw new Error('Completion threshold must be a whole number between 1 and 100');
    }

    dbRun(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [COMPLETION_THRESHOLD_SETTING_KEY, String(normalized)]
    );

    return normalized;
}

export function getDefaultPlaybackRate(): number {
    const stored = dbGet('SELECT value FROM settings WHERE key = ?', [DEFAULT_PLAYBACK_RATE_SETTING_KEY]) as {
        value?: string | null;
    } | null;

    return coercePlaybackRate(stored?.value);
}

export function setDefaultPlaybackRate(value: unknown): number {
    const normalized = normalizePlaybackRate(value);
    if (normalized === null) {
        throw new Error('Default playback rate must be a number between 0.5 and 3');
    }

    dbRun(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        [DEFAULT_PLAYBACK_RATE_SETTING_KEY, String(normalized)]
    );

    return normalized;
}

export function isCompletionThresholdReached(currentTime: unknown, duration: unknown, thresholdPercent?: number): boolean {
    const normalizedCurrentTime = normalizeProgressNumber(currentTime);
    const normalizedDuration = normalizeProgressNumber(duration);
    if (normalizedDuration <= 0) {
        return false;
    }

    if (normalizedCurrentTime >= normalizedDuration) {
        return true;
    }

    const normalizedThreshold = coerceCompletionThresholdPercent(thresholdPercent);
    return normalizedCurrentTime / normalizedDuration >= normalizedThreshold / 100;
}

export function normalizeCompletionThresholdPercent(value: unknown): number | null {
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric)) {
        return null;
    }

    if (!Number.isInteger(numeric)) {
        return null;
    }

    const clamped = Math.min(
        MAX_COMPLETION_THRESHOLD_PERCENT,
        Math.max(MIN_COMPLETION_THRESHOLD_PERCENT, numeric)
    );

    return clamped;
}

export function normalizePlaybackRate(value: unknown): number | null {
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric)) {
        return null;
    }

    const rounded = Math.round(numeric * 100) / 100;
    if (rounded < MIN_PLAYBACK_RATE || rounded > MAX_PLAYBACK_RATE) {
        return null;
    }

    return rounded;
}

function coerceCompletionThresholdPercent(value: unknown): number {
    return normalizeCompletionThresholdPercent(value) ?? DEFAULT_COMPLETION_THRESHOLD_PERCENT;
}

function coercePlaybackRate(value: unknown): number {
    return normalizePlaybackRate(value) ?? DEFAULT_PLAYBACK_RATE;
}

function normalizeProgressNumber(value: unknown): number {
    const numeric = typeof value === 'number' ? value : Number(value);
    if (!Number.isFinite(numeric)) {
        return 0;
    }

    return Math.max(0, numeric);
}

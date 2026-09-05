import { dbGet } from '../db/database';

export const AI_AD_SKIPPING_SETTINGS_KEY = 'ai_ad_skipping_settings';
export type AiAdSkippingSettings = {
    transcriptionBaseUrl: string;
    transcriptionApiKey: string;
    transcriptionModel: string;
    transcriptionWorkers: number;
    llmBaseUrl: string;
    llmApiKey: string;
    llmModel: string;
    llmWorkers: number;
    publicBaseUrl: string;
    podcastIds: number[];
};

export function normalizeAiAdSkippingSettings(value: unknown): AiAdSkippingSettings {
    const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
    const text = (key: string) => typeof input[key] === 'string' ? (input[key] as string).trim() : '';
    const workers = (key: string) => {
        const value = input[key] === undefined ? 2 : input[key];
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 8) {
            throw new Error(`Parallel workers: ${key} muss eine ganze Zahl zwischen 1 und 8 sein.`);
        }
        return value;
    };
    return {
        transcriptionBaseUrl: text('transcriptionBaseUrl'),
        transcriptionApiKey: text('transcriptionApiKey'),
        transcriptionModel: text('transcriptionModel'),
        transcriptionWorkers: workers('transcriptionWorkers'),
        llmBaseUrl: text('llmBaseUrl'),
        llmApiKey: text('llmApiKey'),
        llmModel: text('llmModel'),
        llmWorkers: workers('llmWorkers'),
        publicBaseUrl: text('publicBaseUrl').replace(/\/+$/, ''),
        podcastIds: Array.isArray(input.podcastIds)
            ? [...new Set(input.podcastIds.filter((id): id is number => Number.isSafeInteger(id) && Number(id) > 0))].sort((a, b) => a - b)
            : [],
    };
}

export function getAiAdSkippingSettings(): AiAdSkippingSettings {
    const row = dbGet('SELECT value FROM settings WHERE key = ?', [AI_AD_SKIPPING_SETTINGS_KEY]);
    try {
        return normalizeAiAdSkippingSettings(JSON.parse(row?.value || '{}'));
    } catch {
        return normalizeAiAdSkippingSettings(null);
    }
}

export function validateAiSettings(settings: AiAdSkippingSettings, publishing = false) {
    for (const [label, value] of [
        ['Transkriptions-Modell', settings.transcriptionModel], ['LLM-Modell', settings.llmModel],
    ]) {
        if (!value) throw new Error(`Missing AI ad skipping settings: ${label}`);
    }
    for (const [label, value] of [
        ['Transkriptions-URL', settings.transcriptionBaseUrl], ['LLM-URL', settings.llmBaseUrl],
        ...(publishing ? [['öffentliche Server-URL', settings.publicBaseUrl]] : []),
    ]) {
        let url: URL;
        try { url = new URL(value); } catch { throw new Error(`Missing AI ad skipping settings: gültige ${label}`); }
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
            throw new Error(`Missing AI ad skipping settings: gültige ${label} ohne Zugangsdaten, Query oder Fragment`);
        }
    }
}

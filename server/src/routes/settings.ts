import { Router, Request, Response } from 'express';
import { dbGet, dbRun } from '../db/database';
import {
    defaultClientName,
    deviceNameSettingKey,
    normalizeClientType,
    normalizeDeviceId,
    normalizeOptionalString,
    type ClientType,
} from '../services/clientIdentity';
import { updateLiveSyncClientName } from '../services/liveSyncEvents';
import {
    getCompletionThresholdPercent,
    getDefaultPlaybackRate,
    setCompletionThresholdPercent,
    setDefaultPlaybackRate,
} from '../services/playbackSettings';
import {
    debugAiAdSkippingEpisode,
    getProcessedAudioPath,
    processAiAdSkippingEpisode,
    testAiAdSkippingConnection,
} from '../services/aiAdSkipping';

const router = Router();

const DEFAULT_ACCENT_COLOR = '#dc2626';
const DEFAULT_APP_LANGUAGE = 'de';
const MAX_DEVICE_NAME_LENGTH = 60;
const AI_AD_SKIPPING_SETTINGS_KEY = 'ai_ad_skipping_settings';

type AppLanguage = 'de' | 'en';

type AiAdSkippingSettings = {
    transcriptionBaseUrl: string;
    transcriptionApiKey: string;
    transcriptionModel: string;
    llmBaseUrl: string;
    llmApiKey: string;
    llmModel: string;
    podcastIds: number[];
};

const DEFAULT_AI_AD_SKIPPING_SETTINGS: AiAdSkippingSettings = {
    transcriptionBaseUrl: '',
    transcriptionApiKey: '',
    transcriptionModel: '',
    llmBaseUrl: '',
    llmApiKey: '',
    llmModel: '',
    podcastIds: [],
};

function normalizeHexColor(value: string): string | null {
    const trimmed = value.trim();
    const match = trimmed.match(/^#?([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
    if (!match) return null;

    let hex = match[1].toLowerCase();
    if (hex.length === 3) {
        hex = hex.split('').map((char) => `${char}${char}`).join('');
    }

    return `#${hex}`;
}

function normalizeAppLanguage(value: unknown): AppLanguage | null {
    if (typeof value !== 'string') {
        return null;
    }

    const normalized = value.trim().toLowerCase();
    return normalized === 'de' || normalized === 'en' ? normalized : null;
}

function normalizeStringSetting(value: unknown): string {
    return typeof value === 'string' ? value.trim() : '';
}

function normalizePodcastIds(value: unknown): number[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return [...new Set(
        value
            .map((item) => Number(item))
            .filter((item) => Number.isInteger(item) && item > 0)
    )].sort((a, b) => a - b);
}

function normalizeAiAdSkippingSettings(value: unknown): AiAdSkippingSettings {
    if (!value || typeof value !== 'object') {
        return DEFAULT_AI_AD_SKIPPING_SETTINGS;
    }

    const settings = value as Partial<AiAdSkippingSettings>;
    return {
        transcriptionBaseUrl: normalizeStringSetting(settings.transcriptionBaseUrl),
        transcriptionApiKey: normalizeStringSetting(settings.transcriptionApiKey),
        transcriptionModel: normalizeStringSetting(settings.transcriptionModel),
        llmBaseUrl: normalizeStringSetting(settings.llmBaseUrl),
        llmApiKey: normalizeStringSetting(settings.llmApiKey),
        llmModel: normalizeStringSetting(settings.llmModel),
        podcastIds: normalizePodcastIds(settings.podcastIds),
    };
}

function getAiAdSkippingSettings(): AiAdSkippingSettings {
    const stored = dbGet('SELECT value FROM settings WHERE key = ?', [AI_AD_SKIPPING_SETTINGS_KEY]);
    if (!stored?.value) {
        return DEFAULT_AI_AD_SKIPPING_SETTINGS;
    }

    try {
        return normalizeAiAdSkippingSettings(JSON.parse(stored.value));
    } catch {
        return DEFAULT_AI_AD_SKIPPING_SETTINGS;
    }
}

router.get('/appearance', (_req: Request, res: Response) => {
    try {
        const stored = dbGet('SELECT value FROM settings WHERE key = ?', ['accent_color']);
        const normalized = stored?.value ? normalizeHexColor(stored.value) : null;
        res.json({ accentColor: normalized || DEFAULT_ACCENT_COLOR });
    } catch (error) {
        console.error('Failed to load appearance settings:', error);
        res.status(500).json({ error: 'Failed to load appearance settings' });
    }
});

router.put('/appearance', (req: Request, res: Response) => {
    try {
        const { accentColor } = req.body as { accentColor?: string };

        if (!accentColor || typeof accentColor !== 'string') {
            return res.status(400).json({ error: 'Accent color is required' });
        }

        const normalized = normalizeHexColor(accentColor);
        if (!normalized) {
            return res.status(400).json({ error: 'Accent color must be a valid hex value' });
        }

        dbRun(
            'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
            ['accent_color', normalized]
        );

        res.json({ accentColor: normalized });
    } catch (error) {
        console.error('Failed to update appearance settings:', error);
        res.status(500).json({ error: 'Failed to update appearance settings' });
    }
});

router.get('/language', (_req: Request, res: Response) => {
    try {
        const stored = dbGet('SELECT value FROM settings WHERE key = ?', ['app_language']);
        const language = normalizeAppLanguage(stored?.value) ?? DEFAULT_APP_LANGUAGE;
        res.json({ language });
    } catch (error) {
        console.error('Failed to load language settings:', error);
        res.status(500).json({ error: 'Failed to load language settings' });
    }
});

router.put('/language', (req: Request, res: Response) => {
    try {
        const { language } = req.body as { language?: unknown };
        const normalizedLanguage = normalizeAppLanguage(language);

        if (!normalizedLanguage) {
            return res.status(400).json({ error: 'Language must be either "de" or "en"' });
        }

        dbRun(
            'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
            ['app_language', normalizedLanguage]
        );

        res.json({ language: normalizedLanguage });
    } catch (error) {
        console.error('Failed to update language settings:', error);
        res.status(500).json({ error: 'Failed to update language settings' });
    }
});

router.get('/playback', (_req: Request, res: Response) => {
    try {
        res.json({
            completionThresholdPercent: getCompletionThresholdPercent(),
            defaultPlaybackRate: getDefaultPlaybackRate(),
        });
    } catch (error) {
        console.error('Failed to load playback settings:', error);
        res.status(500).json({ error: 'Failed to load playback settings' });
    }
});

router.put('/playback', (req: Request, res: Response) => {
    try {
        const { completionThresholdPercent, defaultPlaybackRate } = req.body as {
            completionThresholdPercent?: unknown;
            defaultPlaybackRate?: unknown;
        };

        if (completionThresholdPercent === undefined && defaultPlaybackRate === undefined) {
            return res.status(400).json({ error: 'At least one playback setting is required' });
        }

        const normalizedCompletionThresholdPercent = completionThresholdPercent === undefined
            ? getCompletionThresholdPercent()
            : setCompletionThresholdPercent(completionThresholdPercent);
        const normalizedDefaultPlaybackRate = defaultPlaybackRate === undefined
            ? getDefaultPlaybackRate()
            : setDefaultPlaybackRate(defaultPlaybackRate);

        res.json({
            completionThresholdPercent: normalizedCompletionThresholdPercent,
            defaultPlaybackRate: normalizedDefaultPlaybackRate,
        });
    } catch (error) {
        if (
            error instanceof Error
            && (error.message.includes('Completion threshold') || error.message.includes('playback rate'))
        ) {
            return res.status(400).json({ error: error.message });
        }

        console.error('Failed to update playback settings:', error);
        res.status(500).json({ error: 'Failed to update playback settings' });
    }
});

router.get('/ai-ad-skipping', (_req: Request, res: Response) => {
    try {
        res.json(getAiAdSkippingSettings());
    } catch (error) {
        console.error('Failed to load AI ad skipping settings:', error);
        res.status(500).json({ error: 'Failed to load AI ad skipping settings' });
    }
});

router.put('/ai-ad-skipping', (req: Request, res: Response) => {
    try {
        const settings = normalizeAiAdSkippingSettings(req.body);
        dbRun(
            'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
            [AI_AD_SKIPPING_SETTINGS_KEY, JSON.stringify(settings)]
        );

        res.json(settings);
    } catch (error) {
        console.error('Failed to update AI ad skipping settings:', error);
        res.status(500).json({ error: 'Failed to update AI ad skipping settings' });
    }
});

router.get('/ai-ad-skipping/audio/:fileName', (req: Request, res: Response) => {
    const filePath = getProcessedAudioPath(req.params.fileName);
    if (!filePath) {
        return res.status(404).json({ error: 'Audio file not found' });
    }

    res.sendFile(filePath, (error) => {
        if (error && !res.headersSent) {
            res.status(404).json({ error: 'Audio file not found' });
        }
    });
});

router.post('/ai-ad-skipping/test-connection', async (req: Request, res: Response) => {
    try {
        const stored = getAiAdSkippingSettings();
        const incoming = req.body && typeof req.body === 'object' ? req.body : {};
        const mergedSettings = {
            ...stored,
            ...incoming,
        };

        const result = await testAiAdSkippingConnection(mergedSettings);
        res.json(result);
    } catch (error) {
        handleAiAdSkippingError(error, res, 'Failed to test AI ad skipping connection');
    }
});

router.post('/ai-ad-skipping/debug-episode', async (req: Request, res: Response) => {
    try {
        const episode = getEpisodeForAiAdSkipping(req.body);
        if (!episode) {
            return res.status(404).json({ error: 'Episode not found' });
        }

        const result = await debugAiAdSkippingEpisode(getAiAdSkippingSettings(), episode);
        res.json(result);
    } catch (error) {
        handleAiAdSkippingError(error, res, 'Failed to debug AI ad skipping episode');
    }
});

router.post('/ai-ad-skipping/process-episode', async (req: Request, res: Response) => {
    try {
        const episode = getEpisodeForAiAdSkipping(req.body);
        if (!episode) {
            return res.status(404).json({ error: 'Episode not found' });
        }

        const publicBaseUrl = `${req.protocol}://${req.get('host')}`;
        const result = await processAiAdSkippingEpisode(getAiAdSkippingSettings(), episode, publicBaseUrl);
        if (result.replaced && result.processedAudioUrl) {
            dbRun(
                'UPDATE episodes SET audio_url = ?, updated_at = ? WHERE id = ?',
                [result.processedAudioUrl, new Date().toISOString(), episode.id]
            );
        }

        res.json(result);
    } catch (error) {
        handleAiAdSkippingError(error, res, 'Failed to process AI ad skipping episode');
    }
});

router.get('/device-name', (req: Request, res: Response) => {
    try {
        const identity = parseDeviceIdentity(req.query.deviceId, req.query.clientType);
        if (!identity) {
            return res.status(400).json({ error: 'Device identity is required' });
        }

        const stored = dbGet('SELECT value FROM settings WHERE key = ?', [
            deviceNameSettingKey(identity.clientType, identity.deviceId),
        ]);
        const customDeviceName = normalizeOptionalString(stored?.value);
        const defaultDeviceName = defaultClientName(identity.clientType, req.get('user-agent'));

        res.json({
            deviceName: customDeviceName ?? defaultDeviceName,
            defaultDeviceName,
            isCustom: !!customDeviceName,
        });
    } catch (error) {
        console.error('Failed to load device name settings:', error);
        res.status(500).json({ error: 'Failed to load device name settings' });
    }
});

router.put('/device-name', (req: Request, res: Response) => {
    try {
        const { deviceId, clientType, deviceName } = req.body as {
            deviceId?: unknown;
            clientType?: unknown;
            deviceName?: unknown;
        };

        const identity = parseDeviceIdentity(deviceId, clientType);
        if (!identity) {
            return res.status(400).json({ error: 'Device identity is required' });
        }

        if (typeof deviceName !== 'string') {
            return res.status(400).json({ error: 'Device name must be a string' });
        }

        const normalizedDeviceName = normalizeOptionalString(deviceName);
        if (normalizedDeviceName && normalizedDeviceName.length > MAX_DEVICE_NAME_LENGTH) {
            return res.status(400).json({ error: `Device name must be at most ${MAX_DEVICE_NAME_LENGTH} characters` });
        }

        const key = deviceNameSettingKey(identity.clientType, identity.deviceId);
        if (normalizedDeviceName) {
            dbRun(
                'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
                [key, normalizedDeviceName]
            );
        } else {
            dbRun('DELETE FROM settings WHERE key = ?', [key]);
        }

        const defaultDeviceName = defaultClientName(identity.clientType, req.get('user-agent'));
        const effectiveDeviceName = normalizedDeviceName ?? defaultDeviceName;
        updateLiveSyncClientName(identity.deviceId, identity.clientType, effectiveDeviceName);

        res.json({
            deviceName: effectiveDeviceName,
            defaultDeviceName,
            isCustom: !!normalizedDeviceName,
        });
    } catch (error) {
        console.error('Failed to update device name settings:', error);
        res.status(500).json({ error: 'Failed to update device name settings' });
    }
});

function getEpisodeForAiAdSkipping(body: unknown): { id: number; title: string; audio_url: string } | null {
    const episodeId = Number((body as { episodeId?: unknown } | null)?.episodeId);
    if (!Number.isInteger(episodeId) || episodeId <= 0) {
        throw new Error('Episode id is required');
    }

    return dbGet('SELECT id, title, audio_url FROM episodes WHERE id = ?', [episodeId]) as {
        id: number;
        title: string;
        audio_url: string;
    } | null;
}

function handleAiAdSkippingError(error: unknown, res: Response, fallbackMessage: string) {
    if (error instanceof Error && error.message === 'Episode id is required') {
        return res.status(400).json({ error: error.message });
    }

    if (error instanceof Error && error.message.startsWith('Missing AI ad skipping settings')) {
        return res.status(400).json({ error: error.message });
    }

    console.error(fallbackMessage, error);
    const message = error instanceof Error ? error.message : fallbackMessage;
    res.status(500).json({ error: message });
}

function parseDeviceIdentity(deviceId: unknown, clientType: unknown): { deviceId: string; clientType: ClientType } | null {
    if (typeof deviceId !== 'string' || deviceId.trim().length === 0) {
        return null;
    }

    if (typeof clientType !== 'string' || clientType.trim().length === 0) {
        return null;
    }

    return {
        deviceId: normalizeDeviceId(deviceId),
        clientType: normalizeClientType(clientType),
    };
}

export default router;

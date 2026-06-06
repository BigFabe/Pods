type AiAdSkippingSettings = {
    transcriptionBaseUrl: string;
    transcriptionApiKey: string;
    llmBaseUrl: string;
    llmApiKey: string;
    llmModel: string;
    podcastIds: number[];
};

type EpisodeForAiAdSkipping = {
    id: number;
    title: string;
    audio_url: string;
};

export type AiAdSkippingDebugResult = {
    episodeId: number;
    transcript: string;
    removedAdStrings: string[];
    message: string;
};

const DEFAULT_TRANSCRIPTION_MODEL = 'whisper-1';
const MAX_AUDIO_BYTES = 250 * 1024 * 1024;
const MAX_TRANSCRIPT_CHARS_FOR_LLM = 120_000;

export async function debugAiAdSkippingEpisode(
    settings: AiAdSkippingSettings,
    episode: EpisodeForAiAdSkipping
): Promise<AiAdSkippingDebugResult> {
    validateSettings(settings);

    const transcript = await transcribeEpisode(settings, episode);
    const removedAdStrings = await detectAdStrings(settings, episode, transcript);

    return {
        episodeId: episode.id,
        transcript,
        removedAdStrings,
        message: removedAdStrings.length > 0
            ? `Found ${removedAdStrings.length} ad string(s). Audio cutting is not applied in debug mode.`
            : 'No ads were detected. Audio cutting is not applied in debug mode.',
    };
}

function validateSettings(settings: AiAdSkippingSettings) {
    const missing: string[] = [];
    if (!settings.transcriptionBaseUrl) missing.push('transcription base URL');
    if (!settings.transcriptionApiKey) missing.push('transcription API key');
    if (!settings.llmBaseUrl) missing.push('LLM base URL');
    if (!settings.llmApiKey) missing.push('LLM API key');
    if (!settings.llmModel) missing.push('LLM model');

    if (missing.length > 0) {
        throw new Error(`Missing AI ad skipping settings: ${missing.join(', ')}`);
    }
}

async function transcribeEpisode(settings: AiAdSkippingSettings, episode: EpisodeForAiAdSkipping): Promise<string> {
    const audioResponse = await fetch(episode.audio_url);
    if (!audioResponse.ok) {
        throw new Error(`Failed to download episode audio (${audioResponse.status})`);
    }

    const contentLength = Number(audioResponse.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_AUDIO_BYTES) {
        throw new Error(`Episode audio is too large for debug transcription (${contentLength} bytes)`);
    }

    const audioBuffer = await audioResponse.arrayBuffer();
    if (audioBuffer.byteLength > MAX_AUDIO_BYTES) {
        throw new Error(`Episode audio is too large for debug transcription (${audioBuffer.byteLength} bytes)`);
    }

    const contentType = audioResponse.headers.get('content-type') || 'audio/mpeg';
    const formData = new FormData();
    formData.append('file', new Blob([audioBuffer], { type: contentType }), audioFileName(episode, contentType));
    formData.append('model', DEFAULT_TRANSCRIPTION_MODEL);
    formData.append('response_format', 'json');

    const transcriptionResponse = await fetch(endpointUrl(settings.transcriptionBaseUrl, '/audio/transcriptions'), {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${settings.transcriptionApiKey}`,
        },
        body: formData,
    });

    if (!transcriptionResponse.ok) {
        throw new Error(`Transcription request failed (${transcriptionResponse.status}): ${await safeErrorText(transcriptionResponse)}`);
    }

    const payload = await transcriptionResponse.json() as { text?: unknown; transcript?: unknown };
    const transcript = typeof payload.text === 'string'
        ? payload.text
        : typeof payload.transcript === 'string'
            ? payload.transcript
            : '';

    if (!transcript.trim()) {
        throw new Error('Transcription response did not contain text');
    }

    return transcript.trim();
}

async function detectAdStrings(
    settings: AiAdSkippingSettings,
    episode: EpisodeForAiAdSkipping,
    transcript: string
): Promise<string[]> {
    const truncatedTranscript = transcript.length > MAX_TRANSCRIPT_CHARS_FOR_LLM
        ? transcript.slice(0, MAX_TRANSCRIPT_CHARS_FOR_LLM)
        : transcript;

    const response = await fetch(endpointUrl(settings.llmBaseUrl, '/chat/completions'), {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${settings.llmApiKey}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            model: settings.llmModel,
            temperature: 0,
            response_format: { type: 'json_object' },
            messages: [
                {
                    role: 'system',
                    content: 'Du findest Werbung/Sponsorings in Podcast-Transkripten. Antworte ausschließlich als JSON-Objekt mit dem Feld "removedAdStrings" als Array von exakten Textausschnitten. Nimm nur Werbung, Sponsoring, Promo-Codes, Eigenwerbung für Produkte/Dienste oder bezahlte Hinweise auf. Keine normalen Podcast-Inhalte entfernen.',
                },
                {
                    role: 'user',
                    content: `Podcast-Folge: ${episode.title}\n\nTranskript:\n${truncatedTranscript}`,
                },
            ],
        }),
    });

    if (!response.ok) {
        throw new Error(`LLM request failed (${response.status}): ${await safeErrorText(response)}`);
    }

    const payload = await response.json() as {
        choices?: Array<{ message?: { content?: unknown } }>;
        removedAdStrings?: unknown;
    };

    if (Array.isArray(payload.removedAdStrings)) {
        return normalizeAdStrings(payload.removedAdStrings);
    }

    const content = payload.choices?.[0]?.message?.content;
    if (typeof content !== 'string') {
        return [];
    }

    return normalizeAdStrings(parseJsonObject(content)?.removedAdStrings);
}

function normalizeAdStrings(value: unknown): string[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return [...new Set(
        value
            .filter((item): item is string => typeof item === 'string')
            .map((item) => item.trim())
            .filter(Boolean)
    )];
}

function parseJsonObject(content: string): { removedAdStrings?: unknown } | null {
    try {
        return JSON.parse(content);
    } catch {
        const match = content.match(/\{[\s\S]*\}/);
        if (!match) {
            return null;
        }

        try {
            return JSON.parse(match[0]);
        } catch {
            return null;
        }
    }
}

function endpointUrl(baseUrl: string, suffix: string): string {
    const trimmedBaseUrl = baseUrl.trim();
    const suffixWithoutSlash = suffix.replace(/^\//, '');

    const url = new URL(trimmedBaseUrl);
    const normalizedPath = url.pathname.replace(/\/+$/, '');
    if (normalizedPath.endsWith(suffix)) {
        return url.toString();
    }

    url.pathname = `${normalizedPath}/${suffixWithoutSlash}`.replace(/\/+/g, '/');
    return url.toString();
}

function audioFileName(episode: EpisodeForAiAdSkipping, contentType: string): string {
    const extension = contentType.includes('mp4') ? 'm4a' : contentType.includes('wav') ? 'wav' : 'mp3';
    return `episode-${episode.id}.${extension}`;
}

async function safeErrorText(response: Response): Promise<string> {
    const text = await response.text().catch(() => '');
    return text.slice(0, 1000);
}

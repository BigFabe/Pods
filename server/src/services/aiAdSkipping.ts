import { spawn } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { createHash } from 'crypto';
import { readResponseWithLimit, safeRemoteFetch } from './safeRemoteFetch';

export type AiAdSkippingSettings = {
    transcriptionBaseUrl: string;
    transcriptionApiKey: string;
    transcriptionModel: string;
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

export type TranscriptSegment = {
    id: number;
    start: number;
    end: number;
    text: string;
};

export type AdSegment = {
    start: number;
    end: number;
    text: string;
};

export type AiAdSkippingDebugResult = {
    episodeId: number;
    transcript: string;
    transcriptSegments?: TranscriptSegment[];
    removedAdStrings: string[];
    removedAdSegments: AdSegment[];
    message: string;
};

export type AiAdSkippingProcessResult = AiAdSkippingDebugResult & {
    processedAudioUrl: string | null;
    replaced: boolean;
};

export type ConnectionTestResult = {
    success: boolean;
    transcription: { ok: boolean; message: string };
    llm: { ok: boolean; message: string };
};

const MAX_AUDIO_BYTES = 250 * 1024 * 1024;
const MAX_TRANSCRIPT_CHARS_FOR_LLM = 120_000;
const MIN_KEEP_RANGE_SECONDS = 0.25;
const PROCESSED_AUDIO_DIR = path.join(__dirname, '../../data/processed-audio');

export async function debugAiAdSkippingEpisode(
    settings: AiAdSkippingSettings,
    episode: EpisodeForAiAdSkipping
): Promise<AiAdSkippingDebugResult> {
    const analysis = await analyzeEpisode(settings, episode);

    return {
        ...analysis,
        message: analysis.removedAdSegments.length > 0
            ? `Found ${analysis.removedAdSegments.length} ad segment(s). Audio cutting is not applied in debug mode.`
            : 'No ads were detected. Audio cutting is not applied in debug mode.',
    };
}

export async function processAiAdSkippingEpisode(
    settings: AiAdSkippingSettings,
    episode: EpisodeForAiAdSkipping,
    publicBaseUrl: string
): Promise<AiAdSkippingProcessResult> {
    const analysis = await analyzeEpisode(settings, episode);

    if (analysis.removedAdSegments.length === 0) {
        return {
            ...analysis,
            processedAudioUrl: null,
            replaced: false,
            message: 'No ads were detected. Audio was not changed.',
        };
    }

    const { audioBuffer, contentType } = await downloadAudio(episode.audio_url);
    const processedAudioUrl = await cutAudioAndStore(audioBuffer, contentType, episode.id, analysis.removedAdSegments, publicBaseUrl);

    return {
        ...analysis,
        processedAudioUrl,
        replaced: true,
        message: `Created processed audio with ${analysis.removedAdSegments.length} removed ad segment(s).`,
    };
}

export function getProcessedAudioPath(fileName: string): string | null {
    if (!fileName.match(/^episode-\d+-[a-f0-9]{16}\.mp3$/)) {
        return null;
    }

    return path.join(PROCESSED_AUDIO_DIR, fileName);
}

async function analyzeEpisode(settings: AiAdSkippingSettings, episode: EpisodeForAiAdSkipping) {
    validateSettings(settings);

    const transcription = await transcribeEpisode(settings, episode);
    const detection = await detectAds(settings, episode, transcription.transcript, transcription.segments);

    return {
        episodeId: episode.id,
        transcript: transcription.transcript,
        transcriptSegments: transcription.segments,
        removedAdStrings: detection.removedAdStrings,
        removedAdSegments: detection.removedAdSegments,
    };
}

function validateSettings(settings: AiAdSkippingSettings) {
    const missing: string[] = [];
    if (!settings.transcriptionBaseUrl) missing.push('transcription base URL');
    if (!settings.transcriptionApiKey) missing.push('transcription API key');
    if (!settings.transcriptionModel) missing.push('transcription model');
    if (!settings.llmBaseUrl) missing.push('LLM base URL');
    if (!settings.llmApiKey) missing.push('LLM API key');
    if (!settings.llmModel) missing.push('LLM model');

    if (missing.length > 0) {
        throw new Error(`Missing AI ad skipping settings: ${missing.join(', ')}`);
    }
}

async function transcribeEpisode(
    settings: AiAdSkippingSettings,
    episode: EpisodeForAiAdSkipping
): Promise<{ transcript: string; segments: TranscriptSegment[] }> {
    const { audioBuffer, contentType } = await downloadAudio(episode.audio_url);

    const formData = new FormData();
    formData.append('file', new Blob([audioBuffer], { type: contentType }), audioFileName(episode, contentType));
    formData.append('model', settings.transcriptionModel.trim());
    formData.append('response_format', 'verbose_json');
    formData.append('timestamp_granularities[]', 'segment');

    let transcriptionResponse: Response;
    try {
        transcriptionResponse = await fetch(endpointUrl(settings.transcriptionBaseUrl, '/audio/transcriptions'), {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${settings.transcriptionApiKey}`,
            },
            body: formData,
            signal: AbortSignal.timeout(400_000),
        });
    } catch (err) {
        if (err instanceof Error && (err.name === 'TimeoutError' || err.message.includes('timeout') || err.message.includes('aborted'))) {
            throw new Error(`Transkription fehlgeschlagen: Zeitüberschreitung beim Aufruf von ${settings.transcriptionModel} (Timeout nach 6.5 Minuten)`);
        }
        throw new Error(`Transkriptions-Verbindung fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (!transcriptionResponse.ok) {
        const errorDetail = await safeErrorText(transcriptionResponse);
        throw new Error(`Transkription fehlgeschlagen (${transcriptionResponse.status}): ${errorDetail || transcriptionResponse.statusText}`);
    }

    const payload = await transcriptionResponse.json() as {
        text?: unknown;
        transcript?: unknown;
        segments?: Array<{ id?: unknown; start?: unknown; end?: unknown; text?: unknown }>;
    };
    const transcript = typeof payload.text === 'string'
        ? payload.text
        : typeof payload.transcript === 'string'
            ? payload.transcript
            : '';

    if (!transcript.trim()) {
        throw new Error('Transkription lieferte keinen Text zurück');
    }

    const segments = Array.isArray(payload.segments)
        ? payload.segments.map((segment, index) => ({
            id: typeof segment.id === 'number' ? segment.id : index,
            start: Number(segment.start),
            end: Number(segment.end),
            text: typeof segment.text === 'string' ? segment.text.trim() : '',
        })).filter((segment) => Number.isFinite(segment.start) && Number.isFinite(segment.end) && segment.end > segment.start)
        : [];

    return { transcript: transcript.trim(), segments };
}

function chunkSegments(segments: TranscriptSegment[], maxDurationSeconds = 900): TranscriptSegment[][] {
    if (segments.length === 0) return [];
    const chunks: TranscriptSegment[][] = [];
    let currentChunk: TranscriptSegment[] = [];
    let chunkStart = segments[0].start;

    for (const seg of segments) {
        if (currentChunk.length > 0 && (seg.end - chunkStart > maxDurationSeconds || currentChunk.length >= 300)) {
            chunks.push(currentChunk);
            currentChunk = [];
            chunkStart = seg.start;
        }
        currentChunk.push(seg);
    }

    if (currentChunk.length > 0) {
        chunks.push(currentChunk);
    }

    return chunks;
}

function chunkText(text: string, maxChars = 25_000): string[] {
    if (text.length <= maxChars) return [text];
    const chunks: string[] = [];
    let cursor = 0;
    while (cursor < text.length) {
        let next = cursor + maxChars;
        if (next < text.length) {
            const splitPoint = text.lastIndexOf('\n', next);
            if (splitPoint > cursor + maxChars * 0.7) {
                next = splitPoint;
            }
        }
        chunks.push(text.slice(cursor, next));
        cursor = next;
    }
    return chunks;
}

async function detectAdsInPrompt(
    settings: AiAdSkippingSettings,
    episodeTitle: string,
    transcriptPrompt: string
): Promise<{ removedAdStrings: string[]; removedAdSegments: AdSegment[] }> {
    let response: Response;
    try {
        response = await fetch(endpointUrl(settings.llmBaseUrl, '/chat/completions'), {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${settings.llmApiKey}`,
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                model: settings.llmModel.trim(),
                temperature: 0,
                response_format: { type: 'json_object' },
                messages: [
                    {
                        role: 'system',
                        content: 'Du findest Werbung/Sponsorings in Podcast-Transkripten. Antworte ausschließlich als JSON-Objekt mit "removedAds": [{"start": number, "end": number, "text": string}] und "removedAdStrings": string[]. Nutze die Zeitstempel aus dem Transkript. Nimm nur Werbung, Sponsoring, Promo-Codes, Eigenwerbung für Produkte/Dienste oder bezahlte Hinweise auf. Keine normalen Podcast-Inhalte entfernen.',
                    },
                    {
                        role: 'user',
                        content: `Podcast-Folge: ${episodeTitle}\n\nTranskript mit Zeitstempeln:\n${transcriptPrompt}`,
                    },
                ],
            }),
            signal: AbortSignal.timeout(180_000),
        });
    } catch (err) {
        if (err instanceof Error && (err.name === 'TimeoutError' || err.message.includes('timeout') || err.message.includes('aborted'))) {
            throw new Error(`LLM-Werbeerkennung fehlgeschlagen: Zeitüberschreitung beim Modell ${settings.llmModel} (Timeout nach 3 Minuten)`);
        }
        throw new Error(`LLM-Verbindung fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (!response.ok) {
        const errorText = await safeErrorText(response);
        throw new Error(`LLM-Anfrage fehlgeschlagen (${response.status}): ${errorText || response.statusText}`);
    }

    const payload = await response.json() as {
        choices?: Array<{ message?: { content?: unknown } }>;
        removedAds?: unknown;
        removedAdStrings?: unknown;
    };
    const parsedContent = typeof payload.choices?.[0]?.message?.content === 'string'
        ? parseJsonObject(payload.choices[0].message.content)
        : null;

    return {
        removedAdStrings: normalizeAdStrings(payload.removedAdStrings ?? parsedContent?.removedAdStrings),
        removedAdSegments: normalizeAdSegments(payload.removedAds ?? parsedContent?.removedAds),
    };
}

async function detectAds(
    settings: AiAdSkippingSettings,
    episode: EpisodeForAiAdSkipping,
    transcript: string,
    segments: TranscriptSegment[]
): Promise<{ removedAdStrings: string[]; removedAdSegments: AdSegment[] }> {
    let results: Array<{ removedAdStrings: string[]; removedAdSegments: AdSegment[] }> = [];

    if (segments.length > 0) {
        const chunks = chunkSegments(segments, 900); // 15 min chunks
        results = await Promise.all(chunks.map(async (chunk) => {
            const chunkText = chunk.map((s) => `[${s.start.toFixed(2)}-${s.end.toFixed(2)}] ${s.text}`).join('\n');
            return detectAdsInPrompt(settings, episode.title, chunkText);
        }));
    } else {
        const chunks = chunkText(transcript, 25_000);
        results = await Promise.all(chunks.map((chunk) => {
            return detectAdsInPrompt(settings, episode.title, chunk);
        }));
    }

    const allRemovedAdStrings: string[] = [];
    const allRemovedAdSegments: AdSegment[] = [];
    for (const r of results) {
        allRemovedAdStrings.push(...r.removedAdStrings);
        allRemovedAdSegments.push(...r.removedAdSegments);
    }

    const uniqueStrings = normalizeAdStrings(allRemovedAdStrings);
    const mergedSegments = mergeSegments(allRemovedAdSegments);

    return {
        removedAdStrings: uniqueStrings.length > 0
            ? uniqueStrings
            : mergedSegments.map((segment) => segment.text).filter(Boolean),
        removedAdSegments: mergedSegments,
    };
}

async function downloadAudio(audioUrl: string): Promise<{ audioBuffer: ArrayBuffer; contentType: string }> {
    let audioResponse: Response;
    try {
        audioResponse = await safeRemoteFetch(audioUrl, {
            headers: { 'User-Agent': 'Pods AI ad skipping/1.0' },
            signal: AbortSignal.timeout(300_000),
        });
    } catch (err) {
        if (err instanceof Error && (err.name === 'TimeoutError' || err.message.includes('timeout') || err.message.includes('aborted'))) {
            throw new Error('Audio-Download fehlgeschlagen: Zeitüberschreitung beim Herunterladen der Episode (Timeout nach 5 Minuten)');
        }
        throw new Error(`Audio-Download fehlgeschlagen: ${err instanceof Error ? err.message : String(err)}`);
    }

    if (!audioResponse.ok) {
        throw new Error(`Audio-Download fehlgeschlagen mit HTTP ${audioResponse.status}`);
    }

    const audioBuffer = await readResponseWithLimit(audioResponse, MAX_AUDIO_BYTES);

    return {
        audioBuffer,
        contentType: audioResponse.headers.get('content-type') || 'audio/mpeg',
    };
}

async function cutAudioAndStore(
    audioBuffer: ArrayBuffer,
    contentType: string,
    episodeId: number,
    adSegments: AdSegment[],
    publicBaseUrl: string
): Promise<string> {
    await fs.mkdir(PROCESSED_AUDIO_DIR, { recursive: true });

    const hash = createHash('sha256')
        .update(Buffer.from(audioBuffer))
        .update(JSON.stringify(adSegments))
        .digest('hex')
        .slice(0, 16);
    const inputPath = path.join(PROCESSED_AUDIO_DIR, `episode-${episodeId}-${hash}.input`);
    const outputFileName = `episode-${episodeId}-${hash}.mp3`;
    const outputPath = path.join(PROCESSED_AUDIO_DIR, outputFileName);

    await fs.writeFile(inputPath, Buffer.from(audioBuffer));
    try {
        await runFfmpeg(inputPath, outputPath, contentType, adSegments);
    } finally {
        await fs.rm(inputPath, { force: true });
    }

    return `${publicBaseUrl.replace(/\/+$/, '')}/api/settings/ai-ad-skipping/audio/${outputFileName}`;
}

async function runFfmpeg(inputPath: string, outputPath: string, _contentType: string, adSegments: AdSegment[]) {
    const sortedAds = mergeSegments(adSegments);
    const args = ['-y', '-i', inputPath];

    const filterParts: string[] = [];
    const labels: string[] = [];
    let cursor = 0;
    let index = 0;

    for (const ad of sortedAds) {
        if (ad.start - cursor >= MIN_KEEP_RANGE_SECONDS) {
            const label = `a${index++}`;
            filterParts.push(`[0:a]atrim=start=${cursor.toFixed(3)}:end=${ad.start.toFixed(3)},asetpts=PTS-STARTPTS[${label}]`);
            labels.push(`[${label}]`);
        }
        cursor = Math.max(cursor, ad.end);
    }

    const tailLabel = `a${index++}`;
    filterParts.push(`[0:a]atrim=start=${cursor.toFixed(3)},asetpts=PTS-STARTPTS[${tailLabel}]`);
    labels.push(`[${tailLabel}]`);

    if (labels.length === 0) {
        throw new Error('No audio would remain after cutting ads');
    }

    filterParts.push(`${labels.join('')}concat=n=${labels.length}:v=0:a=1[out]`);
    args.push('-filter_complex', filterParts.join(';'), '-map', '[out]', '-c:a', 'libmp3lame', '-q:a', '2', outputPath);

    await new Promise<void>((resolve, reject) => {
        const child = spawn('ffmpeg', args);
        let stderr = '';
        child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
        child.on('error', reject);
        child.on('close', (code) => {
            if (code === 0) {
                resolve();
            } else {
                reject(new Error(`ffmpeg failed (${code}): ${stderr.slice(-2000)}`));
            }
        });
    });
}

function mergeSegments(segments: AdSegment[]): AdSegment[] {
    const sorted = segments
        .filter((segment) => Number.isFinite(segment.start) && Number.isFinite(segment.end) && segment.end > segment.start)
        .sort((a, b) => a.start - b.start);
    const merged: AdSegment[] = [];

    for (const segment of sorted) {
        const last = merged[merged.length - 1];
        if (last && segment.start <= last.end + 0.25) {
            last.end = Math.max(last.end, segment.end);
            last.text = [last.text, segment.text].filter(Boolean).join('\n');
        } else {
            merged.push({ ...segment });
        }
    }

    return merged;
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

function normalizeAdSegments(value: unknown): AdSegment[] {
    if (!Array.isArray(value)) {
        return [];
    }

    return value.map((item) => {
        if (!item || typeof item !== 'object') {
            return null;
        }
        const candidate = item as { start?: unknown; end?: unknown; text?: unknown };
        const start = Number(candidate.start);
        const end = Number(candidate.end);
        if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
            return null;
        }
        return {
            start: Math.max(0, start),
            end: Math.max(0, end),
            text: typeof candidate.text === 'string' ? candidate.text.trim() : '',
        };
    }).filter((item): item is AdSegment => item !== null);
}

function parseJsonObject(content: string): { removedAds?: unknown; removedAdStrings?: unknown } | null {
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

function createTestSilentWav(): Buffer {
    const sampleRate = 16000;
    const numSamples = sampleRate; // 1 second
    const buffer = Buffer.alloc(44 + numSamples * 2);
    buffer.write('RIFF', 0);
    buffer.writeUInt32LE(36 + numSamples * 2, 4);
    buffer.write('WAVE', 8);
    buffer.write('fmt ', 12);
    buffer.writeUInt32LE(16, 16);
    buffer.writeUInt16LE(1, 20); // PCM
    buffer.writeUInt16LE(1, 22); // Mono
    buffer.writeUInt32LE(sampleRate, 24);
    buffer.writeUInt32LE(sampleRate * 2, 28);
    buffer.writeUInt16LE(2, 32);
    buffer.writeUInt16LE(16, 34);
    buffer.write('data', 36);
    buffer.writeUInt32LE(numSamples * 2, 40);
    return buffer;
}

export async function testAiAdSkippingConnection(settings: Partial<AiAdSkippingSettings>): Promise<ConnectionTestResult> {
    let transcriptionOk = false;
    let transcriptionMessage = '';
    let llmOk = false;
    let llmMessage = '';

    // 1. Test Transcription
    if (!settings.transcriptionBaseUrl || !settings.transcriptionApiKey || !settings.transcriptionModel) {
        transcriptionMessage = 'Transkriptions-Base-URL, API-Key und Modell sind erforderlich.';
    } else {
        try {
            const silentWav = createTestSilentWav();
            const formData = new FormData();
            formData.append('file', new Blob([silentWav], { type: 'audio/wav' }), 'test.wav');
            formData.append('model', settings.transcriptionModel.trim());

            const res = await fetch(endpointUrl(settings.transcriptionBaseUrl, '/audio/transcriptions'), {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${settings.transcriptionApiKey}`,
                },
                body: formData,
                signal: AbortSignal.timeout(20_000),
            });

            if (!res.ok) {
                const errText = await safeErrorText(res);
                transcriptionMessage = `Fehler (${res.status}): ${errText || res.statusText}`;
            } else {
                transcriptionOk = true;
                transcriptionMessage = `Erfolgreich verbunden (Modell: ${settings.transcriptionModel})`;
            }
        } catch (err) {
            transcriptionMessage = err instanceof Error ? err.message : String(err);
        }
    }

    // 2. Test LLM
    if (!settings.llmBaseUrl || !settings.llmApiKey || !settings.llmModel) {
        llmMessage = 'LLM-Base-URL, API-Key und Modell sind erforderlich.';
    } else {
        try {
            const res = await fetch(endpointUrl(settings.llmBaseUrl, '/chat/completions'), {
                method: 'POST',
                headers: {
                    Authorization: `Bearer ${settings.llmApiKey}`,
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                    model: settings.llmModel.trim(),
                    messages: [{ role: 'user', content: 'Ping' }],
                    max_tokens: 5,
                }),
                signal: AbortSignal.timeout(20_000),
            });

            if (!res.ok) {
                const errText = await safeErrorText(res);
                llmMessage = `Fehler (${res.status}): ${errText || res.statusText}`;
            } else {
                llmOk = true;
                llmMessage = `Erfolgreich verbunden (Modell: ${settings.llmModel})`;
            }
        } catch (err) {
            llmMessage = err instanceof Error ? err.message : String(err);
        }
    }

    return {
        success: transcriptionOk && llmOk,
        transcription: { ok: transcriptionOk, message: transcriptionMessage },
        llm: { ok: llmOk, message: llmMessage },
    };
}

async function safeErrorText(response: Response): Promise<string> {
    const text = await response.text().catch(() => '');
    return text.slice(0, 1000);
}

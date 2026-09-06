import Parser from 'rss-parser';
import { logError } from './serverLogger';
import { safeRemoteFetch, readResponseWithLimit } from './safeRemoteFetch';
import { mapConcurrent } from './mapConcurrent';

interface PodcastFeed {
    title: string;
    description: string;
    image?: string;
    author?: string;
    episodes: Episode[];
}

interface Episode {
    guid: string;
    title: string;
    description: string;
    audioUrl: string;
    imageUrl?: string;
    duration?: number;
    fileSizeBytes?: number;
    pubDate?: Date;
    chaptersJson?: string;
}

interface EpisodeChapter {
    startTime: number;
    title: string;
}

const parser = new Parser({
    customFields: {
        item: [
            ['itunes:duration', 'duration'],
            ['itunes:author', 'author'],
            ['itunes:image', 'itunesImage'],
            ['content:encoded', 'contentEncoded'],
            ['podcast:chapters', 'podcastChapters'],
            ['psc:chapters', 'pscChapters'],
            ['psc:chapter', 'pscChapter'],
        ]
    }
});

const APPLE_IMAGE_SIZE_PATTERN = /\/\d{2,4}x\d{2,4}bb(?:-\d+)?(?=\.)/i;

function cleanFeedImageUrl(url: string | null | undefined): string | undefined {
    if (!url) return undefined;
    try {
        const parsed = new URL(url.trim());
        const hostname = parsed.hostname.toLowerCase();
        if (hostname === 'imgix.net' || hostname.endsWith('.imgix.net')) {
            parsed.searchParams.delete('max-w');
            parsed.searchParams.delete('max-h');
            parsed.searchParams.set('w', '1200');
            parsed.searchParams.set('h', '1200');
            parsed.searchParams.set('fit', 'crop');
            parsed.searchParams.set('auto', 'format,compress');
            return parsed.toString();
        }
        if (hostname === 'mzstatic.com' || hostname.endsWith('.mzstatic.com')) {
            parsed.pathname = parsed.pathname.replace(APPLE_IMAGE_SIZE_PATTERN, '/1200x1200bb');
            return parsed.toString();
        }
        return parsed.toString();
    } catch {
        return url;
    }
}

export async function parsePodcastFeed(feedUrl: string): Promise<PodcastFeed> {
    const startedAt = Date.now();
    try {
        const response = await safeRemoteFetch(feedUrl, {
            headers: { 'User-Agent': 'Pods feed reader/1.0', Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml' },
        });
        if (!response.ok) {
            await response.body?.cancel();
            throw new Error(`Feed request failed (HTTP ${response.status})`);
        }
        const xml = Buffer.from(await readResponseWithLimit(response, 20 * 1024 * 1024)).toString('utf8');
        const feed = await parser.parseString(xml);

        const episodes = (
            await mapConcurrent(
                feed.items.filter(item => item.enclosure?.url), 4, async item => {
                    // Extract episode image - can be in various formats
                    let episodeImage: string | undefined;
                    const itunesImage = (item as any).itunesImage;
                    if (itunesImage) {
                        // Can be string or object with href attribute
                        episodeImage = typeof itunesImage === 'string'
                            ? itunesImage
                            : itunesImage.href || itunesImage.$?.href;
                    }

                    const description = extractEpisodeDescription(item);
                    const chapters = await extractChapters(item, description);

                    return {
                        guid: item.guid || item.enclosure!.url || item.link || '',
                        title: item.title || 'Untitled',
                        description,
                        audioUrl: item.enclosure?.url || '',
                        imageUrl: cleanFeedImageUrl(episodeImage),
                        duration: parseDuration(item.duration),
                        fileSizeBytes: parseFileSize(item.enclosure?.length),
                        pubDate: item.pubDate && Number.isFinite(Date.parse(item.pubDate)) ? new Date(item.pubDate) : undefined,
                        chaptersJson: chapters.length > 0 ? JSON.stringify(chapters) : undefined,
                    };
                }
            )
        ).filter(ep => /^https?:\/\//i.test(ep.audioUrl)); // Only include episodes with audio

        return {
            title: feed.title || 'Unknown Podcast',
            description: feed.description || '',
            image: cleanFeedImageUrl(feed.image?.url || feed.itunes?.image),
            author: feed.itunes?.author || feed.author,
            episodes
        };
    } catch (error) {
        logError('feed_parse_failed', error, {
            feedUrl,
            durationMs: Date.now() - startedAt,
        });
        throw new Error('Failed to parse podcast feed');
    }
}

async function extractChapters(item: any, description: string): Promise<EpisodeChapter[]> {
    const feedChapters = normalizeChapters(await extractFeedChapters(item));
    if (feedChapters.length > 0) {
        return feedChapters;
    }
    return normalizeChapters(extractDescriptionChapters(description));
}

async function extractFeedChapters(item: any): Promise<EpisodeChapter[]> {
    const inlineChapters = parseInlineChapterCandidates(item);
    if (inlineChapters.length > 0) {
        return inlineChapters;
    }

    const chaptersUrl = extractChaptersUrl(item);
    if (!chaptersUrl) {
        return [];
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
        const response = await safeRemoteFetch(chaptersUrl, {
            signal: controller.signal,
            headers: {
                Accept: 'application/json, application/json+chapters, */*',
            },
        });

        if (!response.ok) {
            await response.body?.cancel();
            return [];
        }

        const payload = JSON.parse(Buffer.from(await readResponseWithLimit(response, 1024 * 1024)).toString('utf8'));
        return parseJsonChapterPayload(payload);
    } catch {
        return [];
    } finally {
        clearTimeout(timeoutId);
    }
}

function parseInlineChapterCandidates(item: any): EpisodeChapter[] {
    const candidates = [
        item?.pscChapter,
        item?.pscChapters,
        item?.['psc:chapter'],
        item?.['psc:chapters'],
        item?.podcastChapters,
        item?.['podcast:chapters'],
    ];

    const chapters: EpisodeChapter[] = [];

    for (const candidate of candidates) {
        chapters.push(...parseInlineChapters(candidate));
    }

    return chapters;
}

function parseInlineChapters(value: any): EpisodeChapter[] {
    if (!value) return [];

    if (Array.isArray(value)) {
        return value.flatMap(parseInlineChapters);
    }

    if (typeof value === 'string') {
        return parseInlineChapterString(value);
    }

    if (typeof value === 'object') {
        const direct = parseInlineChapterObject(value);
        if (direct.length > 0) {
            return direct;
        }

        const nestedValues = Object.values(value as Record<string, unknown>);
        return nestedValues.flatMap(parseInlineChapters);
    }

    return [];
}

function parseInlineChapterObject(chapterLike: Record<string, any>): EpisodeChapter[] {
    const objects = Array.isArray(chapterLike.chapter)
        ? chapterLike.chapter
        : chapterLike.chapter
            ? [chapterLike.chapter]
            : [chapterLike];

    const chapters: EpisodeChapter[] = [];

    for (const obj of objects) {
        if (!obj || typeof obj !== 'object') continue;

        const attrs = obj.$ ?? obj;
        const startRaw = attrs.start ?? attrs.time ?? attrs.startTime;
        const titleRaw = attrs.title ?? attrs.name;
        const startTime = parseTimestamp(startRaw);
        const title = typeof titleRaw === 'string' ? titleRaw.trim() : '';

        if (startTime !== null && title.length > 0) {
            chapters.push({ startTime, title });
        }
    }

    return chapters;
}

function parseInlineChapterString(raw: string): EpisodeChapter[] {
    const chapters: EpisodeChapter[] = [];

    const tagPattern = /<(?:psc:)?chapter\b([^>]*)>/gi;
    let tagMatch: RegExpExecArray | null;
    while ((tagMatch = tagPattern.exec(raw)) !== null) {
        const attrs = tagMatch[1];
        const startMatch = attrs.match(/\bstart\s*=\s*['\"]([^'\"]+)['\"]/i);
        const titleMatch = attrs.match(/\btitle\s*=\s*['\"]([^'\"]+)['\"]/i);
        const startTime = parseTimestamp(startMatch?.[1]);
        const title = titleMatch?.[1]?.trim() ?? '';
        if (startTime !== null && title.length > 0) {
            chapters.push({ startTime, title });
        }
    }

    return chapters;
}

function extractChaptersUrl(item: any): string | null {
    const candidates = [
        item?.podcastChapters,
        item?.['podcast:chapters'],
        item?.pscChapters,
        item?.['psc:chapters'],
    ];

    for (const candidate of candidates) {
        const url = extractUrlFromCandidate(candidate);
        if (url) {
            return url;
        }
    }

    return null;
}

function extractUrlFromCandidate(candidate: any): string | null {
    if (!candidate) return null;

    if (typeof candidate === 'string') {
        const directUrl = candidate.trim();
        if (/^https?:\/\//i.test(directUrl)) {
            return directUrl;
        }
        const match = candidate.match(/\burl\s*=\s*['\"]([^'\"]+)['\"]/i);
        return match?.[1] ?? null;
    }

    if (typeof candidate === 'object') {
        const attrs = candidate.$ ?? candidate;
        const url = attrs.url ?? attrs.href;
        if (typeof url === 'string' && url.trim().length > 0) {
            return url.trim();
        }
    }

    return null;
}

function parseJsonChapterPayload(payload: any): EpisodeChapter[] {
    const chapterItems = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.chapters)
            ? payload.chapters
            : [];

    return chapterItems
        .map((chapter: any) => {
            const startTime = parseTimestamp(chapter?.start ?? chapter?.startTime ?? chapter?.time);
            const title = typeof chapter?.title === 'string'
                ? chapter.title.trim()
                : typeof chapter?.name === 'string'
                    ? chapter.name.trim()
                    : '';

            if (startTime === null || title.length === 0) {
                return null;
            }

            return { startTime, title } as EpisodeChapter;
        })
        .filter((chapter: EpisodeChapter | null): chapter is EpisodeChapter => chapter !== null);
}

function extractDescriptionChapters(description: string): EpisodeChapter[] {
    const plainText = htmlToPlainText(description);
    const lines = plainText
        .split('\n')
        .map(line => line.trim())
        .filter(line => line.length > 0)
        .slice(0, 400);

    const chapters: EpisodeChapter[] = [];
    const linePattern = /^[-*•\s]*((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\s*(?:[-–—:|]\s*)?(.+)$/;

    for (const line of lines) {
        const match = line.match(linePattern);
        if (!match) continue;

        const startTime = parseTimestamp(match[1]);
        const title = match[2]?.trim() ?? '';

        if (startTime === null || title.length === 0) continue;
        chapters.push({ startTime, title });
    }

    return chapters;
}

function htmlToPlainText(input: string): string {
    return decodeHtmlEntities(
        input
            .replace(/<br\s*\/?\s*>/gi, '\n')
            .replace(/<\/p>/gi, '\n')
            .replace(/<\/li>/gi, '\n')
            .replace(/<[^>]+>/g, ' ')
    );
}

function decodeHtmlEntities(input: string): string {
    return input
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'")
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>');
}

function parseTimestamp(raw: unknown): number | null {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
        return raw;
    }

    if (typeof raw !== 'string') {
        return null;
    }

    const input = raw.trim();
    if (!input) return null;

    if (/^\d+(?:[.,]\d+)?$/.test(input)) {
        const value = Number(input.replace(',', '.'));
        return Number.isFinite(value) ? value : null;
    }

    const isoMatch = input.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/i);
    if (isoMatch) {
        const hours = Number(isoMatch[1] ?? 0);
        const minutes = Number(isoMatch[2] ?? 0);
        const seconds = Number(isoMatch[3] ?? 0);
        return (hours * 3600) + (minutes * 60) + seconds;
    }

    const hmsParts = input.split(':');
    if (hmsParts.length === 2 || hmsParts.length === 3) {
        const normalized = hmsParts.map(p => Number(p.replace(',', '.')));
        if (normalized.some(n => !Number.isFinite(n) || n < 0)) {
            return null;
        }

        if (normalized.length === 2) {
            return (normalized[0] * 60) + normalized[1];
        }

        return (normalized[0] * 3600) + (normalized[1] * 60) + normalized[2];
    }

    const unitsMatch = input.match(/^(?:(\d+)h)?\s*(?:(\d+)m)?\s*(?:(\d+(?:\.\d+)?)s)?$/i);
    if (unitsMatch) {
        const hours = Number(unitsMatch[1] ?? 0);
        const minutes = Number(unitsMatch[2] ?? 0);
        const seconds = Number(unitsMatch[3] ?? 0);
        if (hours > 0 || minutes > 0 || seconds > 0) {
            return (hours * 3600) + (minutes * 60) + seconds;
        }
    }

    return null;
}

function normalizeChapters(chapters: EpisodeChapter[]): EpisodeChapter[] {
    const deduped = new Map<string, EpisodeChapter>();

    for (const chapter of chapters) {
        if (!Number.isFinite(chapter.startTime) || chapter.startTime < 0) continue;
        const title = chapter.title.trim();
        if (title.length === 0) continue;
        const roundedStart = Math.round(chapter.startTime * 1000) / 1000;
        const key = `${roundedStart}::${title.toLowerCase()}`;
        if (!deduped.has(key)) {
            deduped.set(key, { startTime: roundedStart, title });
        }
    }

    return [...deduped.values()].sort((a, b) => a.startTime - b.startTime);
}

function parseDuration(duration?: string): number | undefined {
    const seconds = parseTimestamp(duration);
    return seconds !== null && Number.isFinite(seconds) && seconds > 0 ? Math.round(seconds) : undefined;
}

function parseFileSize(length?: string | number): number | undefined {
    if (length === undefined || length === null) return undefined;
    const bytes = typeof length === 'number' ? length : parseInt(length, 10);
    return Number.isFinite(bytes) && bytes > 0 ? bytes : undefined;
}

function extractEpisodeDescription(item: any): string {
    const candidates = [
        item.contentEncoded,
        item['content:encoded'],
        item.content,
        item.description,
        item.itunes?.summary,
        item.contentSnippet,
    ];

    for (const candidate of candidates) {
        if (typeof candidate === 'string' && candidate.trim().length > 0) {
            return candidate;
        }
    }

    return '';
}

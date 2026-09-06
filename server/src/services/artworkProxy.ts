import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import sharp from 'sharp';
import { readResponseWithLimit, safeRemoteFetch } from './safeRemoteFetch';

const CACHE_DIR = path.join(__dirname, '../../data/artwork-cache');
const RAW_CACHE_DIR = path.join(CACHE_DIR, 'raw');
const CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days
const CACHE_EXT = '.webp';
const DEFAULT_ARTWORK_SIZE = 320;
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const APPLE_IMAGE_SIZE_PATTERN = /\/\d{2,4}x\d{2,4}bb(?:-\d+)?(?=\.)/i;

const STANDARD_SIZES = [48, 96, 160, 320, 480, 640, 800, 1200];

// Configure sharp
sharp.concurrency(4);
sharp.cache({ memory: 64, files: 50, items: 200 });

export type ArtworkPayload = {
    buffer: Buffer;
    contentType: string;
    cacheHit: boolean;
    cacheKey: string;
};

const inflightResizedRequests = new Map<string, Promise<ArtworkPayload>>();
const inflightSourceDownloads = new Map<string, Promise<Buffer>>();

export function quantizeArtworkSize(size: number): number {
    if (!Number.isFinite(size) || size <= 48) {
        return 48;
    }
    for (const s of STANDARD_SIZES) {
        if (size <= s) return s;
    }
    return 1200;
}

export function normalizeSourceUrl(sourceUrl: string): string {
    const parsedUrl = new URL(sourceUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error('Unsupported artwork URL protocol');
    }

    parsedUrl.hash = '';

    const hostname = parsedUrl.hostname.toLowerCase();
    if ((hostname === 'mzstatic.com' || hostname.endsWith('.mzstatic.com'))) {
        parsedUrl.pathname = parsedUrl.pathname.replace(APPLE_IMAGE_SIZE_PATTERN, '/1200x1200bb');
    }

    if ((hostname === 'imgix.net' || hostname.endsWith('.imgix.net'))) {
        parsedUrl.searchParams.delete('max-w');
        parsedUrl.searchParams.delete('max-h');
        parsedUrl.searchParams.set('w', '1200');
        parsedUrl.searchParams.set('h', '1200');
        parsedUrl.searchParams.set('fit', 'crop');
        parsedUrl.searchParams.set('auto', 'format,compress');
    }

    return parsedUrl.toString();
}

export function buildCacheKey(sourceUrl: string, size: number): string {
    return createHash('sha256').update(`${size}:${sourceUrl}`).digest('hex');
}

function getCacheFilePath(cacheKey: string): string {
    return path.join(CACHE_DIR, `${cacheKey}${CACHE_EXT}`);
}

async function readCachedArtwork(cacheKey: string): Promise<ArtworkPayload | null> {
    const cacheFilePath = getCacheFilePath(cacheKey);

    try {
        const stats = await fs.stat(cacheFilePath);
        if (Date.now() - stats.mtimeMs > CACHE_TTL_MS) {
            await fs.unlink(cacheFilePath).catch(() => undefined);
            return null;
        }

        const buffer = await fs.readFile(cacheFilePath);
        return {
            buffer,
            contentType: 'image/webp',
            cacheHit: true,
            cacheKey,
        };
    } catch {
        return null;
    }
}

async function fetchSourceBuffer(sourceUrl: string): Promise<Buffer> {
    const response = await safeRemoteFetch(sourceUrl, {
        headers: {
            Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
            'User-Agent': 'Pods artwork proxy/1.0',
        },
    });

    if (!response.ok) {
        await response.body?.cancel();
        throw new Error(`Artwork request failed with status ${response.status}`);
    }

    const sourceBuffer = Buffer.from(await readResponseWithLimit(response, MAX_SOURCE_BYTES));
    if (sourceBuffer.length === 0) {
        throw new Error('Artwork response body was empty');
    }

    return sourceBuffer;
}

async function getSourceBuffer(normalizedSourceUrl: string): Promise<Buffer> {
    const rawKey = createHash('sha256').update(normalizedSourceUrl).digest('hex');
    const rawFilePath = path.join(RAW_CACHE_DIR, `${rawKey}.bin`);

    // Check disk cache for raw source image
    try {
        const stats = await fs.stat(rawFilePath);
        if (Date.now() - stats.mtimeMs < CACHE_TTL_MS && stats.size > 0) {
            return await fs.readFile(rawFilePath);
        }
    } catch {
        // Not on disk
    }

    // Check in-flight downloads for this source URL
    const pending = inflightSourceDownloads.get(rawKey);
    if (pending) {
        return pending;
    }

    const downloadPromise = (async () => {
        try {
            await fs.mkdir(RAW_CACHE_DIR, { recursive: true });
            const buffer = await downloadQueue.run(() => fetchSourceBuffer(normalizedSourceUrl));
            await fs.writeFile(rawFilePath, buffer).catch(() => undefined);
            return buffer;
        } finally {
            inflightSourceDownloads.delete(rawKey);
        }
    })();

    inflightSourceDownloads.set(rawKey, downloadPromise);
    return downloadPromise;
}

class ConcurrencyQueue {
    private running = 0;
    private queue: Array<() => void> = [];

    constructor(private maxConcurrent: number) {}

    async run<T>(fn: () => Promise<T>): Promise<T> {
        if (this.running >= this.maxConcurrent) {
            await new Promise<void>((resolve) => this.queue.push(resolve));
        }
        this.running++;
        try {
            return await fn();
        } finally {
            this.running--;
            if (this.queue.length > 0) {
                const next = this.queue.shift();
                next?.();
            }
        }
    }
}

const renderQueue = new ConcurrencyQueue(3);
const downloadQueue = new ConcurrencyQueue(4);

async function renderArtwork(sourceBuffer: Buffer, size: number): Promise<Buffer> {
    return renderQueue.run(() =>
        sharp(sourceBuffer, { animated: false, limitInputPixels: 40_000_000 })
            .rotate()
            .resize({
                width: size,
                height: size,
                fit: 'cover',
                withoutEnlargement: true,
            })
            .webp({ quality: 80, effort: 3 })
            .toBuffer()
    );
}

export async function getArtwork(sourceUrl: string, preferredSize: number): Promise<ArtworkPayload> {
    const size = quantizeArtworkSize(preferredSize || DEFAULT_ARTWORK_SIZE);
    const normalizedSourceUrl = normalizeSourceUrl(sourceUrl);
    const cacheKey = buildCacheKey(normalizedSourceUrl, size);

    const cachedArtwork = await readCachedArtwork(cacheKey);
    if (cachedArtwork) {
        return cachedArtwork;
    }

    const inflight = inflightResizedRequests.get(cacheKey);
    if (inflight) {
        return inflight;
    }

    const request = (async () => {
        await fs.mkdir(CACHE_DIR, { recursive: true });
        const sourceBuffer = await getSourceBuffer(normalizedSourceUrl);
        const resizedBuffer = await renderArtwork(sourceBuffer, size);
        await fs.writeFile(getCacheFilePath(cacheKey), resizedBuffer).catch(() => undefined);

        return {
            buffer: resizedBuffer,
            contentType: 'image/webp',
            cacheHit: false,
            cacheKey,
        };
    })().finally(() => {
        inflightResizedRequests.delete(cacheKey);
    });

    inflightResizedRequests.set(cacheKey, request);
    return request;
}

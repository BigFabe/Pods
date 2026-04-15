import { createHash } from 'crypto';
import { promises as dns } from 'dns';
import { promises as fs } from 'fs';
import net from 'net';
import path from 'path';
import sharp from 'sharp';

const CACHE_DIR = path.join(__dirname, '../../data/artwork-cache');
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CACHE_EXT = '.webp';
const DEFAULT_ARTWORK_SIZE = 320;
const MIN_ARTWORK_SIZE = 32;
const MAX_ARTWORK_SIZE = 1600;
const MAX_SOURCE_BYTES = 20 * 1024 * 1024;
const APPLE_IMAGE_SIZE_PATTERN = /\/\d{2,4}x\d{2,4}bb(?:-\d+)?(?=\.)/i;

type ArtworkPayload = {
    buffer: Buffer;
    contentType: string;
    cacheHit: boolean;
};

const inflightRequests = new Map<string, Promise<ArtworkPayload>>();

function clampArtworkSize(size: number): number {
    if (!Number.isFinite(size)) {
        return DEFAULT_ARTWORK_SIZE;
    }

    return Math.min(Math.max(Math.round(size), MIN_ARTWORK_SIZE), MAX_ARTWORK_SIZE);
}

function isBlockedHostname(hostname: string): boolean {
    const normalizedHostname = hostname.toLowerCase();
    return normalizedHostname === 'localhost'
        || normalizedHostname.endsWith('.local')
        || normalizedHostname.endsWith('.internal');
}

function isPrivateIpv4(address: string): boolean {
    const octets = address.split('.').map((part) => Number(part));
    if (octets.length !== 4 || octets.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
        return true;
    }

    const [first, second] = octets;

    return first === 0
        || first === 10
        || first === 127
        || (first === 100 && second >= 64 && second <= 127)
        || (first === 169 && second === 254)
        || (first === 172 && second >= 16 && second <= 31)
        || (first === 192 && second === 0)
        || (first === 192 && second === 168)
        || (first === 198 && (second === 18 || second === 19));
}

function isPrivateIpv6(address: string): boolean {
    const normalizedAddress = address.toLowerCase();

    if (normalizedAddress === '::1' || normalizedAddress === '::') {
        return true;
    }

    if (normalizedAddress.startsWith('fe80:') || normalizedAddress.startsWith('fc') || normalizedAddress.startsWith('fd')) {
        return true;
    }

    if (normalizedAddress.startsWith('::ffff:')) {
        return isPrivateIpv4(normalizedAddress.slice('::ffff:'.length));
    }

    return false;
}

function isPublicIpAddress(address: string): boolean {
    if (net.isIPv4(address)) {
        return !isPrivateIpv4(address);
    }

    if (net.isIPv6(address)) {
        return !isPrivateIpv6(address);
    }

    return false;
}

async function assertPublicHostname(hostname: string) {
    if (isBlockedHostname(hostname)) {
        throw new Error('Blocked artwork host');
    }

    if (net.isIP(hostname)) {
        if (!isPublicIpAddress(hostname)) {
            throw new Error('Artwork host resolves to a private address');
        }
        return;
    }

    const resolvedAddresses = await dns.lookup(hostname, { all: true, verbatim: true });
    if (resolvedAddresses.length === 0) {
        throw new Error('Artwork host did not resolve');
    }

    if (resolvedAddresses.some(({ address }) => !isPublicIpAddress(address))) {
        throw new Error('Artwork host resolves to a private address');
    }
}

function normalizeSourceUrl(sourceUrl: string, size: number): string {
    const parsedUrl = new URL(sourceUrl);
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
        throw new Error('Unsupported artwork URL protocol');
    }

    parsedUrl.hash = '';

    const hostname = parsedUrl.hostname.toLowerCase();
    if (hostname.includes('mzstatic.com')) {
        parsedUrl.pathname = parsedUrl.pathname.replace(APPLE_IMAGE_SIZE_PATTERN, `/${size}x${size}bb`);
    }

    if (hostname.includes('imgix.net')) {
        parsedUrl.searchParams.delete('max-w');
        parsedUrl.searchParams.delete('max-h');
        parsedUrl.searchParams.set('w', String(size));
        parsedUrl.searchParams.set('h', String(size));
        parsedUrl.searchParams.set('fit', 'crop');
        parsedUrl.searchParams.set('auto', 'format,compress');
    }

    return parsedUrl.toString();
}

function buildCacheKey(sourceUrl: string, size: number): string {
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
        };
    } catch {
        return null;
    }
}

async function fetchSourceBuffer(sourceUrl: string): Promise<Buffer> {
    const response = await fetch(sourceUrl, {
        redirect: 'follow',
        headers: {
            Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
            'User-Agent': 'Pods artwork proxy/1.0',
        },
    });

    if (!response.ok) {
        throw new Error(`Artwork request failed with status ${response.status}`);
    }

    const contentLength = Number(response.headers.get('content-length') || NaN);
    if (Number.isFinite(contentLength) && contentLength > MAX_SOURCE_BYTES) {
        throw new Error('Artwork response exceeds source size limit');
    }

    const sourceBuffer = Buffer.from(await response.arrayBuffer());
    if (sourceBuffer.length === 0) {
        throw new Error('Artwork response body was empty');
    }

    if (sourceBuffer.length > MAX_SOURCE_BYTES) {
        throw new Error('Artwork response exceeds source size limit');
    }

    return sourceBuffer;
}

async function renderArtwork(sourceBuffer: Buffer, size: number): Promise<Buffer> {
    return sharp(sourceBuffer, { animated: false, failOn: 'none' })
        .rotate()
        .resize({
            width: size,
            height: size,
            fit: 'cover',
            withoutEnlargement: true,
        })
        .webp({ quality: 82, effort: 4 })
        .toBuffer();
}

async function createArtworkPayload(sourceUrl: string, size: number, cacheKey: string): Promise<ArtworkPayload> {
    await assertPublicHostname(new URL(sourceUrl).hostname);
    await fs.mkdir(CACHE_DIR, { recursive: true });

    const sourceBuffer = await fetchSourceBuffer(sourceUrl);
    const resizedBuffer = await renderArtwork(sourceBuffer, size);
    await fs.writeFile(getCacheFilePath(cacheKey), resizedBuffer);

    return {
        buffer: resizedBuffer,
        contentType: 'image/webp',
        cacheHit: false,
    };
}

export async function getArtwork(sourceUrl: string, preferredSize: number): Promise<ArtworkPayload> {
    const size = clampArtworkSize(preferredSize);
    const normalizedSourceUrl = normalizeSourceUrl(sourceUrl, size);
    const cacheKey = buildCacheKey(normalizedSourceUrl, size);
    const cachedArtwork = await readCachedArtwork(cacheKey);
    if (cachedArtwork) {
        return cachedArtwork;
    }

    const inflightRequest = inflightRequests.get(cacheKey);
    if (inflightRequest) {
        return inflightRequest;
    }

    const request = createArtworkPayload(normalizedSourceUrl, size, cacheKey)
        .finally(() => {
            inflightRequests.delete(cacheKey);
        });

    inflightRequests.set(cacheKey, request);
    return request;
}

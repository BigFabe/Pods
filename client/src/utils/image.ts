const ARTWORK_PROXY_PATH = '/api/podcasts/artwork';
const STANDARD_SIZES = [48, 96, 160, 320, 480, 640, 800, 1200];

function clampImageSize(size: number): number {
    if (!Number.isFinite(size) || size <= 48) {
        return 48;
    }
    for (const s of STANDARD_SIZES) {
        if (size <= s) return s;
    }
    return 1200;
}

function normalizeImageUrl(imageUrl: string | null | undefined): string | undefined {
    if (!imageUrl) {
        return undefined;
    }

    const trimmed = imageUrl.trim();
    if (!trimmed) {
        return undefined;
    }

    if (
        trimmed.startsWith('/')
        || trimmed.startsWith('./')
        || trimmed.startsWith('../')
        || trimmed.startsWith('data:')
        || trimmed.startsWith('blob:')
    ) {
        return trimmed;
    }

    try {
        const parsedUrl = new URL(trimmed);

        if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            return undefined;
        }

        return parsedUrl.toString();
    } catch {
        return undefined;
    }
}

function buildArtworkProxyUrl(sourceUrl: string, preferredSize: number): string {
    const size = clampImageSize(preferredSize);
    return `${ARTWORK_PROXY_PATH}?url=${encodeURIComponent(sourceUrl)}&size=${size}&v=2`;
}

export function getOptimizedImageUrl(imageUrl: string | null | undefined, preferredSize: number): string | undefined {
    const normalized = normalizeImageUrl(imageUrl);
    if (!normalized) {
        return undefined;
    }

    if (!normalized.startsWith('http://') && !normalized.startsWith('https://')) {
        return normalized;
    }

    return buildArtworkProxyUrl(normalized, preferredSize);
}

export function getOptimizedImageSrcSet(
    imageUrl: string | null | undefined,
    preferredSizes: number[]
): string | undefined {
    const normalized = normalizeImageUrl(imageUrl);
    if (!normalized || !normalized.startsWith('http://') && !normalized.startsWith('https://')) {
        return undefined;
    }

    const uniqueSizes = [...new Set(preferredSizes.map(clampImageSize))].sort((left, right) => left - right);
    if (uniqueSizes.length === 0) {
        return undefined;
    }

    return uniqueSizes
        .map((size) => `${buildArtworkProxyUrl(normalized, size)} ${size}w`)
        .join(', ');
}

export function getOriginalImageUrl(proxyOrOriginalUrl: string | null | undefined): string | undefined {
    if (!proxyOrOriginalUrl) return undefined;
    try {
        if (proxyOrOriginalUrl.includes(ARTWORK_PROXY_PATH)) {
            const parsed = new URL(proxyOrOriginalUrl, typeof window !== 'undefined' ? window.location.origin : 'http://localhost');
            const source = parsed.searchParams.get('url');
            if (source) return source;
        }
    } catch {}
    return proxyOrOriginalUrl;
}

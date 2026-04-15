const ARTWORK_PROXY_PATH = '/api/podcasts/artwork';

function clampImageSize(size: number): number {
    if (!Number.isFinite(size)) {
        return 300;
    }

    return Math.min(Math.max(Math.round(size), 32), 2000);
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
    return `${ARTWORK_PROXY_PATH}?url=${encodeURIComponent(sourceUrl)}&size=${size}`;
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

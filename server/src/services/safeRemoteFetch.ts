import { promises as dns } from 'dns';
import net from 'net';

const DEFAULT_MAX_REDIRECTS = 5;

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
        || (first === 198 && (second === 18 || second === 19))
        || first >= 224;
}

function isPrivateIpv6(address: string): boolean {
    const normalizedAddress = address.toLowerCase().split('%')[0];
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
    if (net.isIPv4(address)) return !isPrivateIpv4(address);
    if (net.isIPv6(address)) return !isPrivateIpv6(address);
    return false;
}

const DNS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const dnsCache = new Map<string, { addresses: string[]; expiresAt: number }>();
const inflightDns = new Map<string, Promise<string[]>>();
const DEFAULT_TIMEOUT_MS = 25_000; // 25 seconds

async function lookupCachedDns(hostname: string): Promise<string[]> {
    const cached = dnsCache.get(hostname);
    if (cached && cached.expiresAt > Date.now()) {
        return cached.addresses;
    }

    const pending = inflightDns.get(hostname);
    if (pending) {
        return pending;
    }

    const queryPromise = (async () => {
        try {
            const addresses = await dns.resolve4(hostname);
            dnsCache.set(hostname, { addresses, expiresAt: Date.now() + DNS_CACHE_TTL_MS });
            return addresses;
        } catch {
            // Fallback to dns.lookup if resolve4 fails (e.g. IPv6-only or local DNS config)
            try {
                const res = await dns.lookup(hostname, { all: true });
                const addresses = res.map(r => r.address);
                dnsCache.set(hostname, { addresses, expiresAt: Date.now() + DNS_CACHE_TTL_MS });
                return addresses;
            } catch {
                return [];
            }
        } finally {
            inflightDns.delete(hostname);
        }
    })();

    inflightDns.set(hostname, queryPromise);
    return queryPromise;
}

async function assertPublicHttpUrl(url: URL): Promise<void> {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('Unsupported remote URL protocol');
    }
    if (url.username || url.password) {
        throw new Error('Remote URL credentials are not allowed');
    }
    if (isBlockedHostname(url.hostname)) {
        throw new Error('Blocked remote host');
    }

    if (net.isIP(url.hostname)) {
        if (!isPublicIpAddress(url.hostname)) {
            throw new Error('Remote host resolves to a private address');
        }
        return;
    }

    const addresses = await lookupCachedDns(url.hostname);
    if (addresses.length === 0 || addresses.some((address) => !isPublicIpAddress(address))) {
        throw new Error('Remote host resolves to a private address');
    }
}

export async function safeRemoteFetch(
    sourceUrl: string,
    init: RequestInit = {},
    maxRedirects = DEFAULT_MAX_REDIRECTS
): Promise<Response> {
    let currentUrl = new URL(sourceUrl);
    const signal = init.signal || AbortSignal.timeout(DEFAULT_TIMEOUT_MS);

    for (let redirectCount = 0; ; redirectCount += 1) {
        await assertPublicHttpUrl(currentUrl);
        const response = await fetch(currentUrl, { ...init, signal, redirect: 'manual' });
        if (![301, 302, 303, 307, 308].includes(response.status)) {
            return response;
        }

        response.body?.cancel().catch(() => undefined);
        if (redirectCount >= maxRedirects) {
            throw new Error('Remote request exceeded redirect limit');
        }
        const location = response.headers.get('location');
        if (!location) {
            throw new Error('Remote redirect did not include a location');
        }
        currentUrl = new URL(location, currentUrl);
    }
}

export async function readResponseWithLimit(response: Response, maxBytes: number): Promise<ArrayBuffer> {
    const contentLength = Number(response.headers.get('content-length') || NaN);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        throw new Error(`Remote response exceeds size limit (${contentLength} bytes)`);
    }
    if (!response.body) {
        return new ArrayBuffer(0);
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            totalBytes += value.byteLength;
            if (totalBytes > maxBytes) {
                await reader.cancel();
                throw new Error(`Remote response exceeds size limit (${totalBytes} bytes)`);
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }

    const result = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return result.buffer;
}

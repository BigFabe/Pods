import dns from 'node:dns';
import net from 'node:net';
import { createWriteStream } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import ipaddr from 'ipaddr.js';
import { Agent } from 'undici';

const DEFAULT_TIMEOUT_MS = 25_000;

export function isPublicIpAddress(address: string): boolean {
    try {
        // process also normalizes IPv4-mapped IPv6, including hexadecimal notation.
        return ipaddr.process(address).range() === 'unicast';
    } catch {
        return false;
    }
}

function assertHttpUrl(url: URL) {
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Unsupported remote URL protocol');
    if (url.username || url.password) throw new Error('Remote URL credentials are not allowed');
    const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
    if (hostname === 'localhost' || /\.(localhost|local|internal)$/.test(hostname)) {
        throw new Error('Blocked remote host');
    }
    // Literal addresses bypass the connector's DNS lookup.
    if (net.isIP(hostname) && !isPublicIpAddress(hostname)) throw new Error('Remote host resolves to a private address');
}

// Validate the very addresses used by the socket, not a separate DNS preflight.
// Keep the system resolver (including Tailscale/split DNS) and normal TLS hostname verification.
export const publicLookup: NonNullable<import('node:net').TcpNetConnectOpts['lookup']> = (hostname, options, callback) => {
    dns.lookup(hostname, { all: true, verbatim: false }, (error, addresses) => {
        if (error) return callback(error, [], 0);
        if (!addresses.length || addresses.some(({ address }) => !isPublicIpAddress(address))) {
            return callback(new Error('Remote host resolves to a private address'), [], 0);
        }
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
    });
};

const publicAgent = new Agent({ connect: { lookup: publicLookup }, connections: 4 });

export async function safeRemoteFetch(sourceUrl: string, init: RequestInit = {}, maxRedirects = 5): Promise<Response> {
    let currentUrl = new URL(sourceUrl);
    const signal = init.signal || AbortSignal.timeout(DEFAULT_TIMEOUT_MS);
    const headers = new Headers(init.headers);
    for (let redirects = 0; ; redirects++) {
        assertHttpUrl(currentUrl);
        // Node ships a separate undici-types version; its Dispatcher type is not nominally compatible.
        const options: RequestInit = { ...init, headers, signal, redirect: 'manual', dispatcher: publicAgent as unknown as RequestInit['dispatcher'] };
        const response = await fetch(currentUrl, options);
        if (![301, 302, 303, 307, 308].includes(response.status)) return response;
        await response.body?.cancel();
        if (redirects >= maxRedirects) throw new Error('Remote request exceeded redirect limit');
        const location = response.headers.get('location');
        if (!location) throw new Error('Remote redirect did not include a location');
        const nextUrl = new URL(location, currentUrl);
        if (nextUrl.origin !== currentUrl.origin) {
            headers.delete('authorization');
            headers.delete('cookie');
            headers.delete('proxy-authorization');
        }
        currentUrl = nextUrl;
    }
}

export async function streamResponseWithLimit(response: Response, file: string, maxBytes: number): Promise<void> {
    if (Number(response.headers.get('content-length')) > maxBytes) {
        await response.body?.cancel();
        throw new Error('Remote response exceeds size limit');
    }
    if (!response.body) throw new Error('Remote response body is empty');
    let bytes = 0;
    const limiter = new Transform({
        transform(chunk, _encoding, callback) {
            bytes += chunk.length;
            callback(bytes > maxBytes ? new Error('Remote response exceeds size limit') : null, chunk);
        },
    });
    await pipeline(Readable.fromWeb(response.body), limiter, createWriteStream(file));
}

export async function readResponseWithLimit(response: Response, maxBytes: number): Promise<ArrayBuffer> {
    const contentLength = Number(response.headers.get('content-length') || NaN);
    if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        await response.body?.cancel();
        throw new Error(`Remote response exceeds size limit (${contentLength} bytes)`);
    }
    if (!response.body) return new ArrayBuffer(0);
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

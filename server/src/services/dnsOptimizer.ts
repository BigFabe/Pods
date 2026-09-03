import dns from 'dns';

const DNS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const dnsCache = new Map<string, { address: string; expiresAt: number }>();
const inflightDns = new Map<string, Promise<string>>();

export function initDnsOptimizer() {
    if (typeof dns.setDefaultResultOrder === 'function') {
        dns.setDefaultResultOrder('ipv4first');
    }

    try {
        dns.setServers(['1.1.1.1', '8.8.8.8', '1.0.0.1']);
    } catch {
        // Fall back to system defaults if custom servers cannot be set
    }

    const originalLookup = dns.lookup.bind(dns);

    // Override dns.lookup so all internal Node modules (fetch, http, https, undici)
    // bypass Alpine Linux search-domain timeouts and IPv6 dead-ends for external domains
    dns.lookup = function (
        hostname: string,
        options: any,
        callback: (err: NodeJS.ErrnoException | null, address: any, family?: number) => void
    ) {
        if (typeof options === 'function') {
            callback = options;
            options = {};
        }

        // Local or container hostnames (e.g. 'meilisearch', 'localhost') use system resolver
        if (
            !hostname
            || !hostname.includes('.')
            || hostname.endsWith('.internal')
            || hostname.endsWith('.local')
        ) {
            return originalLookup(hostname, options, callback);
        }

        // Check in-memory cache
        const now = Date.now();
        const cached = dnsCache.get(hostname);
        if (cached && cached.expiresAt > now) {
            if (options?.all) {
                return callback(null, [{ address: cached.address, family: 4 }]);
            }
            return callback(null, cached.address, 4);
        }

        // Check in-flight lookup
        let pending = inflightDns.get(hostname);
        if (!pending) {
            pending = (async () => {
                try {
                    const addresses = await dns.promises.resolve4(hostname);
                    const ip = addresses[0];
                    if (ip) {
                        dnsCache.set(hostname, { address: ip, expiresAt: Date.now() + DNS_CACHE_TTL_MS });
                        return ip;
                    }
                    throw new Error(`No IPv4 address for ${hostname}`);
                } catch {
                    // Fallback to original lookup
                    return new Promise<string>((resolve, reject) => {
                        originalLookup(hostname, { family: 4 }, (err: any, addr: any) => {
                            if (err) return reject(err);
                            const ip = typeof addr === 'string' ? addr : (Array.isArray(addr) ? addr[0]?.address : addr?.address);
                            if (ip) {
                                dnsCache.set(hostname, { address: ip, expiresAt: Date.now() + DNS_CACHE_TTL_MS });
                                resolve(ip);
                            } else {
                                reject(new Error(`Lookup failed for ${hostname}`));
                            }
                        });
                    });
                } finally {
                    inflightDns.delete(hostname);
                }
            })();
            inflightDns.set(hostname, pending);
        }

        pending
            .then((ip) => {
                if (options?.all) {
                    callback(null, [{ address: ip, family: 4 }]);
                } else {
                    callback(null, ip, 4);
                }
            })
            .catch(() => {
                originalLookup(hostname, options, callback);
            });
    } as typeof dns.lookup;
}

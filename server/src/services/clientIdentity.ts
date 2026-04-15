export type ClientType = 'web' | 'android' | 'unknown';

export function normalizeClientType(value: unknown): ClientType {
    if (typeof value !== 'string') {
        return 'unknown';
    }

    const normalized = value.trim().toLowerCase();
    if (normalized === 'web' || normalized === 'android') {
        return normalized;
    }

    return 'unknown';
}

export function normalizeDeviceId(value: unknown): string {
    if (typeof value !== 'string') {
        return 'unknown-device';
    }

    const normalized = value.trim();
    return normalized.length > 0 ? normalized : 'unknown-device';
}

export function normalizeOptionalString(value: unknown): string | null {
    if (typeof value !== 'string') {
        return null;
    }

    const normalized = value.trim();
    return normalized.length > 0 ? normalized : null;
}

export function deviceNameSettingKey(clientType: ClientType, deviceId: string): string {
    return `device_name:${clientType}:${deviceId}`;
}

export function defaultClientName(clientType: ClientType, userAgent?: string): string {
    if (clientType === 'android') {
        return 'Android App';
    }

    if (clientType === 'web') {
        const browser = detectBrowser(userAgent);
        return browser ? `Web ${browser}` : 'Web Browser';
    }

    return 'Unbekannter Client';
}

function detectBrowser(userAgent?: string): string | null {
    if (!userAgent) {
        return null;
    }

    const ua = userAgent.toLowerCase();
    if (ua.includes('firefox/')) return 'Firefox';
    if (ua.includes('edg/')) return 'Edge';
    if (ua.includes('opr/') || ua.includes('opera/')) return 'Opera';
    if (ua.includes('chrome/')) return 'Chrome';
    if (ua.includes('safari/')) return 'Safari';
    return null;
}

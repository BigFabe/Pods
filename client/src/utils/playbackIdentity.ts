const DEVICE_ID_STORAGE_KEY = 'podcast-playback-device-id';

export function getPlaybackDeviceId(): string {
    if (typeof window === 'undefined') {
        return 'web-unknown-device';
    }

    const existingDeviceId = window.localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existingDeviceId) {
        return existingDeviceId;
    }

    const newDeviceId = createRandomId();
    window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, newDeviceId);
    return newDeviceId;
}

export function createPlaybackSessionId(): string {
    return createRandomId();
}

function createRandomId(): string {
    if (typeof window !== 'undefined' && typeof window.crypto?.randomUUID === 'function') {
        return window.crypto.randomUUID();
    }

    return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

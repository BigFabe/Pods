import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

const LEGACY_OFFLINE_CACHE_CLEANUP_KEY = 'legacy-offline-cache-cleanup-v1';

async function clearLegacyOfflineCaches() {
    if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((registration) => registration.unregister()));
    }

    if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((cacheName) => caches.delete(cacheName)));
    }
}

async function clearLegacyOfflineCachesOnce() {
    try {
        if (localStorage.getItem(LEGACY_OFFLINE_CACHE_CLEANUP_KEY) === 'done') {
            return;
        }

        await clearLegacyOfflineCaches();
        localStorage.setItem(LEGACY_OFFLINE_CACHE_CLEANUP_KEY, 'done');
    } catch (error) {
        console.error('Failed to clear legacy offline caches:', error);
    }
}

void clearLegacyOfflineCachesOnce();

document.documentElement.classList.toggle('browser-firefox', /firefox/i.test(navigator.userAgent));

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);

import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

// Register PWA Service Worker
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        import('virtual:pwa-register').then(({ registerSW }) => {
            registerSW({
                immediate: true,
                onNeedRefresh() {
                    if (confirm('Neue Version verfügbar. Jetzt aktualisieren?')) {
                        window.location.reload();
                    }
                },
                onOfflineReady() {
                    console.log('App bereit für Offline-Nutzung');
                }
            });
        }).catch(err => {
            console.log('PWA nicht verfügbar:', err);
        });
    });
}

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>
);

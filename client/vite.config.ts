import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
    plugins: [
        react(),
        VitePWA({
            registerType: 'autoUpdate',
            includeAssets: ['favicon.ico', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'],
            manifest: {
                name: 'Podsi',
                short_name: 'Podcasts',
                description: 'Your personal podcast player with cloud sync and background playback',
                theme_color: '#6366f1',
                background_color: '#09090b',
                display: 'standalone',
                display_override: ['standalone', 'minimal-ui'],
                orientation: 'portrait',
                start_url: '/',
                scope: '/',
                id: '/',
                lang: 'de-DE',
                dir: 'ltr',
                prefer_related_applications: false,
                icons: [
                    {
                        src: '/icon-192.png',
                        sizes: '192x192',
                        type: 'image/png',
                        purpose: 'any'
                    },
                    {
                        src: '/icon-192.png',
                        sizes: '192x192',
                        type: 'image/png',
                        purpose: 'maskable'
                    },
                    {
                        src: '/icon-512.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'any'
                    },
                    {
                        src: '/icon-512.png',
                        sizes: '512x512',
                        type: 'image/png',
                        purpose: 'maskable'
                    }
                ],
                categories: ['entertainment', 'music', 'podcasts'],
                shortcuts: [
                    {
                        name: 'Meine Podcasts',
                        short_name: 'Bibliothek',
                        description: 'Deine Podcast-Bibliothek öffnen',
                        url: '/',
                        icons: [{ src: '/icon-192.png', sizes: '192x192' }]
                    },
                    {
                        name: 'Neue Folgen',
                        short_name: 'Neu',
                        description: 'Neueste Episoden anzeigen',
                        url: '/recents',
                        icons: [{ src: '/icon-192.png', sizes: '192x192' }]
                    },
                    {
                        name: 'Weiterhören',
                        short_name: 'Weiter',
                        description: 'Begonnene Episoden fortsetzen',
                        url: '/continue',
                        icons: [{ src: '/icon-192.png', sizes: '192x192' }]
                    },
                    {
                        name: 'Podcast hinzufügen',
                        short_name: 'Hinzufügen',
                        description: 'Neuen Podcast abonnieren',
                        url: '/add',
                        icons: [{ src: '/icon-192.png', sizes: '192x192' }]
                    }
                ],
                launch_handler: {
                    client_mode: ['navigate-existing', 'auto']
                },
                handle_links: 'preferred',
                edge_side_panel: {
                    preferred_width: 400
                },
                screenshots: [
                    {
                        src: '/icon-512.png',
                        sizes: '512x512',
                        type: 'image/png',
                        form_factor: 'narrow',
                        label: 'Podsi Home'
                    }
                ]
            },
            workbox: {
                globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
                navigateFallback: '/index.html',
                navigateFallbackDenylist: [/^\/api/],
                cleanupOutdatedCaches: true,
                clientsClaim: true,
                skipWaiting: true,
                runtimeCaching: [
                    {
                        // API calls - Network first with cache fallback
                        urlPattern: /\/api\//,
                        handler: 'NetworkFirst',
                        options: {
                            cacheName: 'api-cache',
                            networkTimeoutSeconds: 10,
                            expiration: {
                                maxEntries: 100,
                                maxAgeSeconds: 24 * 60 * 60 // 1 day
                            },
                            cacheableResponse: {
                                statuses: [0, 200]
                            }
                        }
                    },
                    {
                        // Audio files - Cache first for offline listening
                        urlPattern: /\.(mp3|m4a|aac|ogg|wav)(\?.*)?$/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'audio-cache',
                            expiration: {
                                maxEntries: 100,
                                maxAgeSeconds: 30 * 24 * 60 * 60 // 30 days
                            },
                            rangeRequests: true,
                            cacheableResponse: {
                                statuses: [0, 200, 206]
                            }
                        }
                    },
                    {
                        // Podcast cover images
                        urlPattern: /\.(jpg|jpeg|png|webp|gif|svg)(\?.*)?$/i,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'image-cache',
                            expiration: {
                                maxEntries: 200,
                                maxAgeSeconds: 30 * 24 * 60 * 60
                            },
                            cacheableResponse: {
                                statuses: [0, 200]
                            }
                        }
                    },
                    {
                        // Google Fonts
                        urlPattern: /^https:\/\/fonts\.googleapis\.com/,
                        handler: 'StaleWhileRevalidate',
                        options: {
                            cacheName: 'google-fonts-stylesheets'
                        }
                    },
                    {
                        urlPattern: /^https:\/\/fonts\.gstatic\.com/,
                        handler: 'CacheFirst',
                        options: {
                            cacheName: 'google-fonts-webfonts',
                            expiration: {
                                maxEntries: 30,
                                maxAgeSeconds: 365 * 24 * 60 * 60 // 1 year
                            },
                            cacheableResponse: {
                                statuses: [0, 200]
                            }
                        }
                    }
                ]
            },
            devOptions: {
                enabled: true
            }
        })
    ],
    server: {
        port: 3000,
        host: true, // Enable network access for mobile testing
        proxy: {
            '/api': {
                target: 'http://localhost:3001',
                changeOrigin: true
            }
        }
    }
});

import axios from 'axios';

const API_BASE_URL = '/api';

const api = axios.create({
    baseURL: API_BASE_URL,
    headers: {
        'Content-Type': 'application/json'
    }
});

// Podcasts API
export const podcastsApi = {
    getAll: () =>
        api.get('/podcasts'),

    getById: (podcastId: number) =>
        api.get(`/podcasts/${podcastId}`),

    subscribe: (feedUrl: string) =>
        api.post('/podcasts/subscribe', { feedUrl }),

    unsubscribe: (podcastId: number) =>
        api.delete(`/podcasts/${podcastId}`),

    getEpisodes: (podcastId: number) =>
        api.get(`/podcasts/${podcastId}/episodes`),

    getRecent: (limit: number = 20) =>
        api.get(`/podcasts/recent?limit=${limit}`),

    getContinueListening: (limit: number = 10) =>
        api.get(`/podcasts/continue-listening?limit=${limit}`),

    getCompleted: (limit: number = 20) =>
        api.get(`/podcasts/completed?limit=${limit}`),

    refreshFeed: (podcastId: number) =>
        api.post(`/podcasts/${podcastId}/refresh`),

    // Listen Later
    getListenLater: (limit: number = 20) =>
        api.get(`/podcasts/listen-later?limit=${limit}`),

    addToListenLater: (episodeId: number) =>
        api.post(`/podcasts/listen-later/${episodeId}`),

    removeFromListenLater: (episodeId: number) =>
        api.delete(`/podcasts/listen-later/${episodeId}`),

    isInListenLater: (episodeId: number) =>
        api.get(`/podcasts/listen-later/${episodeId}/status`)
};

// Progress API
export const progressApi = {
    save: (episodeId: number, currentTime: number, duration: number, completed: boolean) =>
        api.post('/progress/save', { episodeId, currentTime, duration, completed }),

    get: (episodeId: number) =>
        api.get(`/progress/${episodeId}`),

    reset: (episodeId: number) =>
        api.delete(`/progress/${episodeId}`)
};

export default api;

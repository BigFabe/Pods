import axios from 'axios';
import type { Episode } from '../types/episode';

const API_BASE_URL = '/api';

export interface PodcastSearchResult {
    title: string;
    author: string;
    feedUrl: string;
    image: string | null;
    isSubscribed: boolean;
    subscribedPodcastId: number | null;
}

export interface ChartOption {
    value: string;
    label: string;
}

export interface PodcastChartResult {
    rank: number;
    podcastId: number;
    title: string;
    author: string;
    description: string | null;
    feedUrl: string | null;
    image: string | null;
    category: string | null;
    isSubscribed: boolean;
    subscribedPodcastId: number | null;
}

export interface PodcastChartsResponse {
    country: string;
    category: string;
    limit: number;
    fetchedAt: string;
    results: PodcastChartResult[];
}

export interface PodcastChartsOptionsResponse {
    countries: ChartOption[];
    categories: ChartOption[];
}

export interface PodcastPreview {
    id: number | null;
    feed_url: string;
    title: string;
    description: string;
    image_url: string | null;
    author: string;
    isSubscribed: boolean;
    subscribedPodcastId: number | null;
}

export interface PodcastPreviewResponse {
    podcast: PodcastPreview;
    episodes: Episode[];
}

export interface EpisodeSearchResponse {
    query: string;
    estimatedTotalHits: number;
    limit: number;
    offset: number;
    results: Episode[];
}

export interface AppearanceSettings {
    accentColor: string;
}

export interface LanguageSettings {
    language: 'de' | 'en';
}

export interface PlaybackSettings {
    completionThresholdPercent: number;
    defaultPlaybackRate: number;
}

export interface AiAdSkippingSettings {
    transcriptionBaseUrl: string;
    transcriptionApiKey: string;
    transcriptionModel: string;
    llmBaseUrl: string;
    llmApiKey: string;
    llmModel: string;
    podcastIds: number[];
}

export interface ConnectionTestResult {
    success: boolean;
    transcription: { ok: boolean; message: string };
    llm: { ok: boolean; message: string };
}

export interface TranscriptSegment {
    id: number;
    start: number;
    end: number;
    text: string;
}

export interface AiAdSkippingDebugResult {
    episodeId: number;
    transcript: string;
    transcriptSegments?: TranscriptSegment[];
    removedAdStrings: string[];
    removedAdSegments: Array<{ start: number; end: number; text: string }>;
    message: string;
}

export interface AiAdSkippingProcessResult extends AiAdSkippingDebugResult {
    processedAudioUrl: string | null;
    replaced: boolean;
}

export interface DeviceNameSettings {
    deviceName: string;
    defaultDeviceName: string;
    isCustom: boolean;
}

export interface ListeningHeatmapDay {
    date: string;
    listenedSeconds: number;
}

export interface ListeningHeatmapBestDay {
    date: string;
    listenedSeconds: number;
}

export interface ListeningHeatmapSummary {
    totalListenedSeconds: number;
    activeDays: number;
    averageActiveDaySeconds: number;
    currentStreak: number;
    longestStreak: number;
    bestDay: ListeningHeatmapBestDay | null;
}

export interface ListeningHeatmapResponse {
    generatedAt: string;
    timeZone: string;
    days: number;
    rangeStart: string;
    rangeEnd: string;
    maxListenedSeconds: number;
    heatmap: ListeningHeatmapDay[];
    summary: ListeningHeatmapSummary;
}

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

    update: (podcastId: number, data: { auto_add_listen_later?: boolean | number }) =>
        api.patch(`/podcasts/${podcastId}`, data),

    subscribe: (feedUrl: string) =>
        api.post('/podcasts/subscribe', { feedUrl }),

    preview: async (feedUrl: string): Promise<PodcastPreviewResponse> => {
        const response = await api.get('/podcasts/preview', { params: { feedUrl } });
        return response.data;
    },

    unsubscribe: (podcastId: number) =>
        api.delete(`/podcasts/${podcastId}`),

    getEpisodes: (podcastId: number) =>
        api.get(`/podcasts/${podcastId}/episodes`),

    getRecent: (limit: number = 20, offset: number = 0) =>
        api.get('/podcasts/recent', { params: { limit, offset } }),

    getContinueListening: (limit: number = 10) =>
        api.get(`/podcasts/continue-listening?limit=${limit}`),

    getCompleted: (limit: number = 20) =>
        api.get(`/podcasts/completed?limit=${limit}`),

    refreshFeed: (podcastId: number) =>
        api.post(`/podcasts/${podcastId}/refresh`),

    search: async (query: string, limit: number = 10): Promise<PodcastSearchResult[]> => {
        const response = await api.get('/podcasts/search', { params: { query, limit } });
        return response.data.results || [];
    },

    getCharts: async (country: string, category: string, limit: number = 25): Promise<PodcastChartsResponse> => {
        const response = await api.get('/podcasts/charts', { params: { country, category, limit } });
        return response.data;
    },

    getChartOptions: async (): Promise<PodcastChartsOptionsResponse> => {
        const response = await api.get('/podcasts/charts/options');
        return response.data;
    },

    searchEpisodes: async (query: string, limit: number = 20, offset: number = 0): Promise<EpisodeSearchResponse> => {
        const response = await api.get('/search/episodes', { params: { q: query, limit, offset } });
        return response.data;
    },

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
type ProgressSaveOptions = {
    clientUpdatedAt?: string;
    deviceId?: string;
    sessionId?: string;
};

type ProgressResetOptions = {
    clientUpdatedAt?: string;
};

export const progressApi = {
    save: (episodeId: number, currentTime: number, duration: number, completed: boolean, options?: ProgressSaveOptions) =>
        api.post('/progress/save', { episodeId, currentTime, duration, completed, ...options }),

    get: (episodeId: number) =>
        api.get(`/progress/${episodeId}`),

    reset: (episodeId: number, options?: ProgressResetOptions) =>
        api.delete(`/progress/${episodeId}`, { params: options })
};

export const appearanceApi = {
    get: async (): Promise<AppearanceSettings> => {
        const response = await api.get('/settings/appearance');
        return response.data;
    },

    update: (accentColor: string) =>
        api.put('/settings/appearance', { accentColor })
};

export const languageSettingsApi = {
    get: async (): Promise<LanguageSettings> => {
        const response = await api.get('/settings/language');
        return response.data;
    },

    update: async (language: LanguageSettings['language']): Promise<LanguageSettings> => {
        const response = await api.put('/settings/language', { language });
        return response.data;
    }
};

export const playbackSettingsApi = {
    get: async (): Promise<PlaybackSettings> => {
        const response = await api.get('/settings/playback');
        return response.data;
    },

    update: async (settings: Partial<PlaybackSettings>): Promise<PlaybackSettings> => {
        const response = await api.put('/settings/playback', settings);
        return response.data;
    }
};

export const aiAdSkippingSettingsApi = {
    get: async (): Promise<AiAdSkippingSettings> => {
        const response = await api.get('/settings/ai-ad-skipping');
        return response.data;
    },

    update: async (settings: AiAdSkippingSettings): Promise<AiAdSkippingSettings> => {
        const response = await api.put('/settings/ai-ad-skipping', settings);
        return response.data;
    },

    debugEpisode: async (episodeId: number): Promise<AiAdSkippingDebugResult> => {
        const response = await api.post('/settings/ai-ad-skipping/debug-episode', { episodeId });
        return response.data;
    },

    processEpisode: async (episodeId: number): Promise<AiAdSkippingProcessResult> => {
        const response = await api.post('/settings/ai-ad-skipping/process-episode', { episodeId });
        return response.data;
    },

    testConnection: async (settings: Partial<AiAdSkippingSettings>): Promise<ConnectionTestResult> => {
        const response = await api.post('/settings/ai-ad-skipping/test-connection', settings);
        return response.data;
    }
};

export const deviceSettingsApi = {
    get: async (deviceId: string, clientType: 'web' | 'android' = 'web'): Promise<DeviceNameSettings> => {
        const response = await api.get('/settings/device-name', { params: { deviceId, clientType } });
        return response.data;
    },

    update: async (deviceId: string, deviceName: string, clientType: 'web' | 'android' = 'web'): Promise<DeviceNameSettings> => {
        const response = await api.put('/settings/device-name', { deviceId, deviceName, clientType });
        return response.data;
    }
};

export const statsApi = {
    getListeningHeatmap: async (days: number = 365, timeZone?: string): Promise<ListeningHeatmapResponse> => {
        const response = await api.get('/stats/listening-heatmap', {
            params: {
                days,
                timeZone,
            },
        });

        return response.data;
    },
};

export default api;

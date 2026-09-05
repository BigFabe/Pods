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
    transcriptionWorkers: number;
    llmBaseUrl: string;
    llmApiKey: string;
    llmModel: string;
    llmWorkers: number;
    publicBaseUrl: string;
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

export interface AiAdJob {
    id: number;
    podcast_id: number;
    episode_id: number | null;
    kind: 'publish' | 'debug';
    title: string;
    podcast_title: string;
    status: 'queued' | 'running' | 'failed' | 'published' | 'done';
    stage: string;
    error: string | null;
    attempts: number;
    updated_at: string;
}

export interface AiAdJobDetail {
    id: number;
    status: AiAdJob['status'];
    stage: string;
    error: string | null;
    result: AiAdSkippingDebugResult | null;
    audio: { audioUrl: string; duration: number; fileSizeBytes: number; chaptersJson: string | null } | null;
}

export interface DeviceNameSettings {
    deviceName: string;
    defaultDeviceName: string;
    isCustom: boolean;
}

export interface BlockedAdsPodcastStat {
    podcastId: number;
    podcastTitle: string;
    podcastImageUrl: string;
    totalBlockedSeconds: number;
    episodeCount: number;
    adSegmentsCount: number;
}

export interface BlockedAdsStatsResponse {
    totalBlockedSeconds: number;
    totalEpisodesCount: number;
    totalSegmentsCount: number;
    podcasts: BlockedAdsPodcastStat[];
}

export interface PodcastListeningStat {
    podcastId: number;
    podcastTitle: string;
    podcastImageUrl: string;
    totalListenedSeconds: number;
    episodesCount: number;
}

export interface PodcastListeningStatsResponse {
    totalListenedSeconds: number;
    totalPodcastsCount: number;
    totalEpisodesCount: number;
    podcasts: PodcastListeningStat[];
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

    update: (podcastId: number, data: { auto_add_listen_later?: boolean | number; auto_ad_skipping?: boolean }) =>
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

export interface JingleInfo {
    exists: boolean;
    fileName?: string;
    duration?: number;
}

export const aiAdSkippingSettingsApi = {
    get: async (): Promise<AiAdSkippingSettings> => {
        const response = await api.get('/settings/ai-ad-skipping');
        return response.data;
    },

    update: async (settings: AiAdSkippingSettings): Promise<AiAdSkippingSettings> => {
        const response = await api.put('/settings/ai-ad-skipping', settings);
        return response.data;
    },

    debugEpisode: async (episodeId: number): Promise<{ jobId: number }> => {
        const response = await api.post('/settings/ai-ad-skipping/debug-episode', { episodeId });
        return response.data;
    },

    jobs: async (signal?: AbortSignal): Promise<AiAdJob[]> => {
        return (await api.get('/settings/ai-ad-skipping/jobs', { signal, timeout: 15000 })).data;
    },

    job: async (id: number, signal?: AbortSignal): Promise<AiAdJobDetail> => {
        return (await api.get(`/settings/ai-ad-skipping/jobs/${id}`, { signal, timeout: 15000 })).data;
    },

    jobByEpisode: async (episodeId: number, signal?: AbortSignal): Promise<AiAdJobDetail | null> => {
        try {
            return (await api.get(`/settings/ai-ad-skipping/episodes/${episodeId}/job`, { signal, timeout: 15000 })).data;
        } catch (err: unknown) {
            const axiosErr = err as { response?: { status?: number } };
            if (axiosErr?.response?.status === 404) return null;
            throw err;
        }
    },

    retryJob: async (id: number): Promise<void> => {
        await api.post(`/settings/ai-ad-skipping/jobs/${id}/retry`);
    },

    getJingle: async (): Promise<JingleInfo> => {
        const response = await api.get('/settings/ai-ad-skipping/jingle');
        return response.data;
    },

    uploadJingle: async (file: File): Promise<{ success: boolean; fileName: string; duration: number }> => {
        const response = await api.post('/settings/ai-ad-skipping/jingle', file, {
            headers: {
                'Content-Type': file.type || 'application/octet-stream',
                'X-File-Name': encodeURIComponent(file.name),
            },
        });
        return response.data;
    },

    deleteJingle: async (): Promise<void> => {
        await api.delete('/settings/ai-ad-skipping/jingle');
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

    getBlockedAdsStats: async (): Promise<BlockedAdsStatsResponse> => {
        const response = await api.get('/stats/blocked-ads');
        return response.data;
    },

    getPodcastListeningStats: async (): Promise<PodcastListeningStatsResponse> => {
        const response = await api.get('/stats/podcast-listening');
        return response.data;
    },
};

export default api;

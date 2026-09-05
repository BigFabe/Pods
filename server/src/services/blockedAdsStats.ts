import { dbAll } from '../db/database';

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

export function getBlockedAdsStats(): BlockedAdsStatsResponse {
    const jobs = dbAll(`
        SELECT j.id, j.podcast_id, j.episode_id, j.result_json, p.title as podcast_title, p.image_url as podcast_image_url
        FROM ai_ad_jobs j
        JOIN podcasts p ON p.id = j.podcast_id
        WHERE j.kind = 'publish' AND j.status = 'published' AND j.result_json IS NOT NULL
    `) as Array<{
        id: number;
        podcast_id: number;
        episode_id: number | null;
        result_json: string | null;
        podcast_title: string | null;
        podcast_image_url: string | null;
    }>;

    const podcastMap = new Map<number, {
        podcastId: number;
        podcastTitle: string;
        podcastImageUrl: string;
        totalBlockedSeconds: number;
        adSegmentsCount: number;
        episodeIds: Set<string>;
    }>();

    let totalBlockedSeconds = 0;
    let totalSegmentsCount = 0;
    const globalEpisodeKeys = new Set<string>();

    for (const job of jobs) {
        let result: { removedAdSegments?: Array<{ start: number; end: number }> } = {};
        try {
            result = JSON.parse(job.result_json || '{}');
        } catch {
            continue;
        }

        const segments = result.removedAdSegments || [];
        const jobSeconds = segments.reduce((acc, s) => acc + Math.max(0, (s.end - s.start)), 0);
        if (jobSeconds <= 0 && segments.length === 0) continue;

        totalBlockedSeconds += jobSeconds;
        totalSegmentsCount += segments.length;

        const epKey = `${job.podcast_id}-${job.episode_id || job.id}`;
        globalEpisodeKeys.add(epKey);

        let entry = podcastMap.get(job.podcast_id);
        if (!entry) {
            entry = {
                podcastId: job.podcast_id,
                podcastTitle: job.podcast_title || 'Unbekannter Podcast',
                podcastImageUrl: job.podcast_image_url || '',
                totalBlockedSeconds: 0,
                adSegmentsCount: 0,
                episodeIds: new Set(),
            };
            podcastMap.set(job.podcast_id, entry);
        }

        entry.totalBlockedSeconds += jobSeconds;
        entry.adSegmentsCount += segments.length;
        entry.episodeIds.add(epKey);
    }

    const podcasts: BlockedAdsPodcastStat[] = Array.from(podcastMap.values())
        .map(entry => ({
            podcastId: entry.podcastId,
            podcastTitle: entry.podcastTitle,
            podcastImageUrl: entry.podcastImageUrl,
            totalBlockedSeconds: Math.round(entry.totalBlockedSeconds),
            episodeCount: entry.episodeIds.size,
            adSegmentsCount: entry.adSegmentsCount,
        }))
        .sort((a, b) => b.totalBlockedSeconds - a.totalBlockedSeconds);

    return {
        totalBlockedSeconds: Math.round(totalBlockedSeconds),
        totalEpisodesCount: globalEpisodeKeys.size,
        totalSegmentsCount,
        podcasts,
    };
}

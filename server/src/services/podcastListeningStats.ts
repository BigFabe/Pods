import { dbAll } from '../db/database';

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

export function getPodcastListeningStats(): PodcastListeningStatsResponse {
    const rows = dbAll(`
        WITH ep_activity AS (
            SELECT episode_id, SUM(listened_seconds) as act_sec
            FROM listening_activity_events
            GROUP BY episode_id
        ),
        ep_listen AS (
            SELECT 
                e.id as episode_id,
                e.podcast_id,
                MAX(
                    COALESCE(ea.act_sec, 0),
                    CASE WHEN prog.completed = 1 THEN COALESCE(prog.duration, 0) ELSE COALESCE(prog.current_time, 0) END
                ) as listened_sec
            FROM episodes e
            LEFT JOIN ep_activity ea ON ea.episode_id = e.id
            LEFT JOIN progress prog ON prog.episode_id = e.id
            WHERE ea.act_sec > 0 OR prog.current_time > 30 OR prog.completed = 1
        )
        SELECT 
            p.id as podcast_id,
            p.title as podcast_title,
            p.image_url as podcast_image_url,
            ROUND(SUM(el.listened_sec)) as total_listened_seconds,
            COUNT(DISTINCT el.episode_id) as episodes_count
        FROM ep_listen el
        JOIN podcasts p ON p.id = el.podcast_id
        WHERE el.listened_sec > 0
        GROUP BY p.id
        ORDER BY total_listened_seconds DESC
    `) as Array<{
        podcast_id: number;
        podcast_title: string | null;
        podcast_image_url: string | null;
        total_listened_seconds: number;
        episodes_count: number;
    }>;

    let grandTotalSeconds = 0;
    let grandTotalEpisodes = 0;

    const podcasts: PodcastListeningStat[] = rows.map(r => {
        const sec = Math.round(r.total_listened_seconds || 0);
        grandTotalSeconds += sec;
        grandTotalEpisodes += (r.episodes_count || 0);
        return {
            podcastId: r.podcast_id,
            podcastTitle: r.podcast_title || 'Unbekannter Podcast',
            podcastImageUrl: r.podcast_image_url || '',
            totalListenedSeconds: sec,
            episodesCount: r.episodes_count || 0,
        };
    });

    return {
        totalListenedSeconds: grandTotalSeconds,
        totalPodcastsCount: podcasts.length,
        totalEpisodesCount: grandTotalEpisodes,
        podcasts,
    };
}

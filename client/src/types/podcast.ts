export interface PodcastSummary {
    id: number;
    title: string;
    description: string;
    image_url: string;
    author: string;
    auto_add_listen_later?: boolean | number;
    auto_ad_skipping?: boolean;
    episode_count?: number;
    latest_episode_pub_date?: string | null;
}

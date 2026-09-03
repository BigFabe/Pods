export interface PodcastSummary {
    id: number;
    title: string;
    description: string;
    image_url: string;
    author: string;
    auto_add_listen_later?: boolean | number;
}

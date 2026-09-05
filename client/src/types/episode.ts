// Shared Episode type used across the application

export interface Episode {
    id: number;
    title: string;
    description: string;
    audio_url: string;
    image_url?: string;
    chapters_json?: string;
    podcast_id?: number;
    podcast_title?: string;
    podcast_image?: string;
    duration: number;
    pub_date: string;
    current_time?: number;
    progress_duration?: number;
    completed?: boolean;
    listen_later_added?: string | null;
    is_ad_free?: boolean | number;
}

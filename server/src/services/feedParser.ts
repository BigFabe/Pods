import Parser from 'rss-parser';

interface PodcastFeed {
    title: string;
    description: string;
    image?: string;
    author?: string;
    episodes: Episode[];
}

interface Episode {
    guid: string;
    title: string;
    description: string;
    audioUrl: string;
    imageUrl?: string;
    duration?: number;
    pubDate?: Date;
}

const parser = new Parser({
    customFields: {
        item: [
            ['itunes:duration', 'duration'],
            ['itunes:author', 'author'],
            ['itunes:image', 'itunesImage'],
        ]
    }
});

export async function parsePodcastFeed(feedUrl: string): Promise<PodcastFeed> {
    try {
        const feed = await parser.parseURL(feedUrl);

        const episodes: Episode[] = feed.items.map(item => {
            // Extract episode image - can be in various formats
            let episodeImage: string | undefined;
            const itunesImage = (item as any).itunesImage;
            if (itunesImage) {
                // Can be string or object with href attribute
                episodeImage = typeof itunesImage === 'string'
                    ? itunesImage
                    : itunesImage.href || itunesImage.$?.href;
            }

            return {
                guid: item.guid || item.link || '',
                title: item.title || 'Untitled',
                description: item.contentSnippet || item.content || '',
                audioUrl: item.enclosure?.url || '',
                imageUrl: episodeImage,
                duration: parseDuration(item.duration),
                pubDate: item.pubDate ? new Date(item.pubDate) : undefined
            };
        }).filter(ep => ep.audioUrl); // Only include episodes with audio

        return {
            title: feed.title || 'Unknown Podcast',
            description: feed.description || '',
            image: feed.image?.url || feed.itunes?.image,
            author: feed.itunes?.author || feed.author,
            episodes
        };
    } catch (error) {
        console.error('Error parsing feed:', error);
        throw new Error('Failed to parse podcast feed');
    }
}

function parseDuration(duration?: string): number | undefined {
    if (!duration) return undefined;

    // Handle HH:MM:SS or MM:SS format
    const parts = duration.split(':').map(Number);
    if (parts.length === 3) {
        return parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
        return parts[0] * 60 + parts[1];
    }

    // Handle seconds as number
    const seconds = parseInt(duration);
    return isNaN(seconds) ? undefined : seconds;
}

/**
 * Parse OPML file and extract podcast feed URLs
 */
export interface PodcastFeed {
    title: string;
    feedUrl: string;
    description?: string;
}

export function parseOPML(opmlContent: string): PodcastFeed[] {
    const parser = new DOMParser();
    const doc = parser.parseFromString(opmlContent, 'text/xml');

    // Check for parsing errors
    const parserError = doc.querySelector('parsererror');
    if (parserError) {
        throw new Error('Invalid OPML file format');
    }

    const feeds: PodcastFeed[] = [];

    // OPML files have <outline> elements with podcast feed information
    // Standard attributes: text, xmlUrl, type="rss"
    const outlines = doc.querySelectorAll('outline[type="rss"], outline[xmlUrl]');

    outlines.forEach((outline) => {
        const feedUrl = outline.getAttribute('xmlUrl');
        const title = outline.getAttribute('text') || outline.getAttribute('title');

        if (feedUrl && title) {
            feeds.push({
                title: title,
                feedUrl: feedUrl,
                description: outline.getAttribute('description') || undefined
            });
        }
    });

    if (feeds.length === 0) {
        throw new Error('No podcast feeds found in OPML file');
    }

    return feeds;
}

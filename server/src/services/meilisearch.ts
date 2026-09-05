import { Meilisearch, type Index } from 'meilisearch';

export const EPISODE_SEARCH_INDEX_UID = process.env.MEILI_INDEX_EPISODES || 'episodes';
export type MeiliIndex = Index;

let client: Meilisearch | null = null;

export async function getMeiliClient(): Promise<Meilisearch> {
    client ??= new Meilisearch({
        host: process.env.MEILI_HOST || 'http://127.0.0.1:7700',
        apiKey: process.env.MEILI_API_KEY || process.env.MEILI_MASTER_KEY || undefined,
        timeout: 15_000,
    });
    return client;
}

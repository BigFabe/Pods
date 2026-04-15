const meiliHost = process.env.MEILI_HOST || 'http://127.0.0.1:7700';
const meiliApiKey = process.env.MEILI_API_KEY || process.env.MEILI_MASTER_KEY || '';

export const EPISODE_SEARCH_INDEX_UID = process.env.MEILI_INDEX_EPISODES || 'episodes';

type MeiliTask = {
    taskUid: number;
};

export type MeiliIndex = {
    updateSettings: (settings: Record<string, unknown>) => Promise<MeiliTask>;
    addDocuments: (documents: unknown[], options?: { primaryKey: string }) => Promise<MeiliTask>;
    deleteDocuments: (ids: number[]) => Promise<MeiliTask>;
    deleteAllDocuments: () => Promise<MeiliTask>;
    getDocuments: <T extends { id: number }>(params: {
        fields: string[];
        limit: number;
        offset: number;
    }) => Promise<{ results: T[]; total: number }>;
    search: <T extends { id: number }>(query: string, params: Record<string, unknown>) => Promise<{
        hits: T[];
        estimatedTotalHits?: number;
    }>;
};

type MeiliClient = {
    getIndex: (indexUid: string) => Promise<MeiliIndex>;
    createIndex: (indexUid: string, options?: { primaryKey: string }) => Promise<MeiliTask>;
    tasks: {
        waitForTask: (taskUid: number, options?: { timeout: number; interval: number }) => Promise<unknown>;
    };
};

let meiliClientPromise: Promise<MeiliClient> | null = null;

export async function getMeiliClient(): Promise<MeiliClient> {
    if (!meiliClientPromise) {
        meiliClientPromise = new Function(
            'host',
            'apiKey',
            'return import("meilisearch").then(({ Meilisearch }) => new Meilisearch({ host, apiKey: apiKey || undefined }));',
        )(meiliHost, meiliApiKey) as Promise<MeiliClient>;

        meiliClientPromise = meiliClientPromise.catch((error) => {
            meiliClientPromise = null;
            throw error;
        });
    }

    return meiliClientPromise;
}

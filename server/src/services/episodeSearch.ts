import { dbAll } from '../db/database';
import { EPISODE_SEARCH_INDEX_UID, getMeiliClient, type MeiliIndex } from './meilisearch';
import {
    createSearchableText,
    matchSearchLiteral,
    matchesSearchExpression,
    parseSearchQuery,
    type SearchLiteral,
    type SearchSort,
    type SearchableText,
} from './searchSyntax';
import { logError, logInfo, logWarn } from './serverLogger';

type EpisodeSearchDocument = {
    id: number;
    title: string;
    podcastId: number;
    podcastTitle: string;
    pubDate: string | null;
    pubDateTs: number;
    listenedAt: string | null;
    listenedAtTs: number;
    imageUrl: string | null;
};

type EpisodeSearchRow = {
    id: number;
    title: string;
    podcastId: number;
    podcastTitle: string;
    pubDate: string | null;
    listenedAt: string | null;
    imageUrl: string | null;
};

type EpisodeSearchCacheEntry = EpisodeSearchDocument & {
    searchableTitle: SearchableText;
};

type EpisodeHydratedRow = {
    id: number;
    podcast_id: number;
    guid: string;
    title: string;
    description: string | null;
    audio_url: string;
    image_url: string | null;
    chapters_json: string | null;
    duration: number | null;
    pub_date: string | null;
    current_time: number | null;
    progress_duration: number | null;
    completed: number | null;
    podcast_title: string;
    podcast_image: string | null;
};

export class EpisodeSearchUnavailableError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'EpisodeSearchUnavailableError';
    }
}

const MEILI_PAGE_SIZE = 1000;
const SEARCH_BOOTSTRAP_RETRY_MS = 15000;

let ensureEpisodeIndexPromise: Promise<MeiliIndex> | null = null;
let bootstrapScheduled = false;
let episodeSearchCache: EpisodeSearchCacheEntry[] | null = null;

function isIndexNotFoundError(error: unknown): boolean {
    if (typeof error !== 'object' || error === null) {
        return false;
    }

    const directCode = 'code' in error ? (error as { code?: string }).code : undefined;
    const causeCode = 'cause' in error && typeof (error as { cause?: unknown }).cause === 'object' && (error as { cause?: { code?: string } }).cause !== null
        ? (error as { cause?: { code?: string } }).cause?.code
        : undefined;
    const responseStatus = 'response' in error && typeof (error as { response?: unknown }).response === 'object' && (error as { response?: { status?: number } }).response !== null
        ? (error as { response?: { status?: number } }).response?.status
        : undefined;

    return directCode === 'index_not_found' || causeCode === 'index_not_found' || responseStatus === 404;
}

function normalizeTimestamp(value: string | null): number {
    if (!value) {
        return 0;
    }

    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : 0;
}

function toEpisodeSearchDocument(row: EpisodeSearchRow): EpisodeSearchDocument {
    return {
        id: row.id,
        title: row.title,
        podcastId: row.podcastId,
        podcastTitle: row.podcastTitle,
        pubDate: row.pubDate,
        pubDateTs: normalizeTimestamp(row.pubDate),
        listenedAt: row.listenedAt,
        listenedAtTs: normalizeTimestamp(row.listenedAt),
        imageUrl: row.imageUrl,
    };
}

function getEpisodeSearchRows(whereClause?: string, params: unknown[] = []): EpisodeSearchRow[] {
    const where = whereClause ? `WHERE ${whereClause}` : '';
    return dbAll(
        `SELECT
            e.id,
            e.title,
            e.podcast_id AS podcastId,
            p.title AS podcastTitle,
            e.pub_date AS pubDate,
            prog.last_updated AS listenedAt,
            COALESCE(e.image_url, p.image_url) AS imageUrl
         FROM episodes e
         JOIN podcasts p ON p.id = e.podcast_id
         LEFT JOIN progress prog ON prog.episode_id = e.id
         ${where}`,
        params,
    ) as EpisodeSearchRow[];
}

function toEpisodeSearchCacheEntry(document: EpisodeSearchDocument): EpisodeSearchCacheEntry {
    return {
        ...document,
        searchableTitle: createSearchableText(document.title),
    };
}

function getEpisodeSearchCache(): EpisodeSearchCacheEntry[] {
    if (!episodeSearchCache) {
        episodeSearchCache = getEpisodeSearchRows().map((row) => toEpisodeSearchCacheEntry(toEpisodeSearchDocument(row)));
    }

    return episodeSearchCache;
}

function replaceEpisodeSearchCacheEntriesForPodcastId(podcastId: number, documents: EpisodeSearchDocument[]) {
    if (!episodeSearchCache) {
        return;
    }

    const nextEntries = documents.map(toEpisodeSearchCacheEntry);
    episodeSearchCache = [
        ...episodeSearchCache.filter((entry) => entry.podcastId !== podcastId),
        ...nextEntries,
    ];
}

function removeEpisodeSearchCacheEntries(ids: number[]) {
    if (!episodeSearchCache || ids.length === 0) {
        return;
    }

    const idSet = new Set(ids);
    episodeSearchCache = episodeSearchCache.filter((entry) => !idSet.has(entry.id));
}

function setEpisodeSearchCacheEntries(documents: EpisodeSearchDocument[]) {
    episodeSearchCache = documents.map(toEpisodeSearchCacheEntry);
}

function getSearchLiteralKey(literal: SearchLiteral): string {
    switch (literal.type) {
        case 'range':
            return `${literal.type}:${literal.min}:${literal.max}`;
        case 'term':
        case 'phrase':
            return `${literal.type}:${literal.normalized}`;
    }
}

function dedupePositiveLiterals(literals: SearchLiteral[]): SearchLiteral[] {
    const seen = new Set<string>();
    return literals.filter((literal) => {
        const key = getSearchLiteralKey(literal);
        if (seen.has(key)) {
            return false;
        }

        seen.add(key);
        return true;
    });
}

function getEpisodeSearchScore(entry: EpisodeSearchCacheEntry, positiveLiterals: SearchLiteral[]) {
    let score = 0;
    let matchedPositiveLiterals = 0;
    let phraseMatches = 0;
    let exactWordMatches = 0;
    let earliestPosition = Number.POSITIVE_INFINITY;

    for (const literal of positiveLiterals) {
        const match = matchSearchLiteral(literal, entry.searchableTitle);
        if (!match.matched) {
            continue;
        }

        score += match.score;
        matchedPositiveLiterals += 1;
        earliestPosition = Math.min(earliestPosition, match.position);

        if (literal.type === 'phrase') {
            phraseMatches += 1;
        }

        if (match.kind === 'exactWord') {
            exactWordMatches += 1;
        }
    }

    if (matchedPositiveLiterals > 1) {
        score += matchedPositiveLiterals * 12;
    }

    if (phraseMatches > 0) {
        score += phraseMatches * 25;
    }

    if (exactWordMatches > 0) {
        score += exactWordMatches * 10;
    }

    return {
        score,
        matchedPositiveLiterals,
        phraseMatches,
        exactWordMatches,
        earliestPosition,
    };
}

function compareByRelevance(
    left: { entry: EpisodeSearchCacheEntry; ranking: ReturnType<typeof getEpisodeSearchScore> },
    right: { entry: EpisodeSearchCacheEntry; ranking: ReturnType<typeof getEpisodeSearchScore> },
): number {
    if (right.ranking.score !== left.ranking.score) {
        return right.ranking.score - left.ranking.score;
    }

    if (right.ranking.matchedPositiveLiterals !== left.ranking.matchedPositiveLiterals) {
        return right.ranking.matchedPositiveLiterals - left.ranking.matchedPositiveLiterals;
    }

    if (right.ranking.phraseMatches !== left.ranking.phraseMatches) {
        return right.ranking.phraseMatches - left.ranking.phraseMatches;
    }

    if (right.ranking.exactWordMatches !== left.ranking.exactWordMatches) {
        return right.ranking.exactWordMatches - left.ranking.exactWordMatches;
    }

    if (left.ranking.earliestPosition !== right.ranking.earliestPosition) {
        return left.ranking.earliestPosition - right.ranking.earliestPosition;
    }

    if (right.entry.pubDateTs !== left.entry.pubDateTs) {
        return right.entry.pubDateTs - left.entry.pubDateTs;
    }

    return right.entry.id - left.entry.id;
}

function compareRankedMatches(
    sortBy: SearchSort,
    left: { entry: EpisodeSearchCacheEntry; ranking: ReturnType<typeof getEpisodeSearchScore> },
    right: { entry: EpisodeSearchCacheEntry; ranking: ReturnType<typeof getEpisodeSearchScore> },
): number {
    if (sortBy === 'latest') {
        if (right.entry.pubDateTs !== left.entry.pubDateTs) {
            return right.entry.pubDateTs - left.entry.pubDateTs;
        }

        return compareByRelevance(left, right);
    }

    if (sortBy === 'listened') {
        if (right.entry.listenedAtTs !== left.entry.listenedAtTs) {
            return right.entry.listenedAtTs - left.entry.listenedAtTs;
        }

        if (right.entry.pubDateTs !== left.entry.pubDateTs) {
            return right.entry.pubDateTs - left.entry.pubDateTs;
        }

        return compareByRelevance(left, right);
    }

    return compareByRelevance(left, right);
}

async function waitForTask(taskUid: number) {
    const client = await getMeiliClient();
    await client.tasks.waitForTask(taskUid, {
        timeout: 20000,
        interval: 100,
    });
}

async function configureEpisodeIndex(index: MeiliIndex) {
    const settingsTask = await index.updateSettings({
        searchableAttributes: ['title'],
        filterableAttributes: ['podcastId'],
        sortableAttributes: ['pubDateTs'],
        typoTolerance: {
            enabled: true,
        },
        pagination: {
            maxTotalHits: 1000,
        },
        rankingRules: [
            'words',
            'typo',
            'proximity',
            'attribute',
            'sort',
            'exactness',
        ],
    });

    await waitForTask(settingsTask.taskUid);
}

async function ensureEpisodeSearchIndex(): Promise<MeiliIndex> {
    if (!ensureEpisodeIndexPromise) {
        ensureEpisodeIndexPromise = (async () => {
            try {
                const client = await getMeiliClient();
                let index: MeiliIndex;

                try {
                    index = await client.getIndex(EPISODE_SEARCH_INDEX_UID);
                } catch (error) {
                    if (!isIndexNotFoundError(error)) {
                        throw error;
                    }

                    const createTask = await client.createIndex(EPISODE_SEARCH_INDEX_UID, {
                        primaryKey: 'id',
                    });
                    await waitForTask(createTask.taskUid);
                    index = await client.getIndex(EPISODE_SEARCH_INDEX_UID);
                }

                await configureEpisodeIndex(index);
                return index;
            } catch (error) {
                ensureEpisodeIndexPromise = null;
                throw new EpisodeSearchUnavailableError(
                    error instanceof Error ? error.message : 'Episode search index is unavailable',
                );
            }
        })();
    }

    return ensureEpisodeIndexPromise;
}

async function getIndexedEpisodeIds(index: MeiliIndex): Promise<number[]> {
    const ids: number[] = [];
    let offset = 0;
    let total = Number.POSITIVE_INFINITY;

    while (offset < total) {
        const page = await index.getDocuments<{ id: number }>({
            fields: ['id'],
            limit: MEILI_PAGE_SIZE,
            offset,
        });

        ids.push(...page.results.map((document: { id: number }) => document.id));
        total = typeof page.total === 'number' ? page.total : offset + page.results.length;
        offset += page.results.length;

        if (page.results.length === 0) {
            break;
        }
    }

    return ids;
}

async function hydrateEpisodesByIds(ids: number[]): Promise<EpisodeHydratedRow[]> {
    if (ids.length === 0) {
        return [];
    }

    const placeholders = ids.map(() => '?').join(',');
    return dbAll(
        `SELECT
            e.*,
            p.title AS podcast_title,
            p.image_url AS podcast_image,
            prog.current_time,
            prog.duration AS progress_duration,
            prog.completed
         FROM episodes e
         JOIN podcasts p ON p.id = e.podcast_id
         LEFT JOIN progress prog ON prog.episode_id = e.id
         WHERE e.id IN (${placeholders})`,
        ids,
    ) as EpisodeHydratedRow[];
}

function sortByIdOrder(rows: EpisodeHydratedRow[], ids: number[]): EpisodeHydratedRow[] {
    const byId = new Map(rows.map((row) => [row.id, row]));
    return ids
        .map((id) => byId.get(id))
        .filter((row): row is EpisodeHydratedRow => row !== undefined);
}

export async function searchEpisodes(query: string, limit: number, offset: number) {
    const trimmedQuery = query.trim();
    const safeLimit = Math.min(Math.max(Math.trunc(limit), 1), 50);
    const safeOffset = Math.max(Math.trunc(offset), 0);

    if (!trimmedQuery) {
        return {
            query: '',
            estimatedTotalHits: 0,
            limit: safeLimit,
            offset: safeOffset,
            results: [],
        };
    }

    const parsedQuery = parseSearchQuery(trimmedQuery);
    const positiveLiterals = dedupePositiveLiterals(parsedQuery.positiveLiterals);
    const cache = getEpisodeSearchCache();
    if (parsedQuery.sortBy === 'listened') {
        const timestamps = new Map(dbAll('SELECT episode_id, last_updated FROM progress')
            .map(row => [row.episode_id, row.last_updated as string]));
        for (const entry of cache) {
            entry.listenedAt = timestamps.get(entry.id) ?? null;
            entry.listenedAtTs = normalizeTimestamp(entry.listenedAt);
        }
    }

    const rankedMatches = cache
        .filter((entry) => matchesSearchExpression(parsedQuery.expression, entry.searchableTitle))
        .map((entry) => ({
            entry,
            ranking: getEpisodeSearchScore(entry, positiveLiterals),
        }))
        .sort((left, right) => compareRankedMatches(parsedQuery.sortBy, left, right));

    const totalHits = rankedMatches.length;
    const ids = rankedMatches
        .slice(safeOffset, safeOffset + safeLimit)
        .map(({ entry }) => entry.id);

    if (ids.length === 0) {
        return {
            query: trimmedQuery,
            estimatedTotalHits: totalHits,
            limit: safeLimit,
            offset: safeOffset,
            results: [],
        };
    }

    const rows = await hydrateEpisodesByIds(ids);
    const orderedRows = sortByIdOrder(rows, ids);
    const orderedIds = new Set(orderedRows.map((row) => row.id));
    const missingIds = ids.filter((id: number) => !orderedIds.has(id));

    if (missingIds.length > 0) {
        removeEpisodeSearchCacheEntries(missingIds);
        void deleteEpisodesByIds(missingIds).catch((error) => {
            logWarn('episode_search_stale_cleanup_failed', {
                ids: missingIds,
                error: error instanceof Error ? error.message : String(error),
            });
        });
    }

    return {
        query: trimmedQuery,
        estimatedTotalHits: totalHits,
        limit: safeLimit,
        offset: safeOffset,
        results: orderedRows,
    };
}

export async function upsertEpisodesByPodcastId(podcastId: number) {
    const documents = getEpisodeSearchRows('e.podcast_id = ?', [podcastId]).map(toEpisodeSearchDocument);
    if (documents.length === 0) {
        return 0;
    }

    replaceEpisodeSearchCacheEntriesForPodcastId(podcastId, documents);

    try {
        const index = await ensureEpisodeSearchIndex();
        const task = await index.addDocuments(documents, {
            primaryKey: 'id',
        });
        await waitForTask(task.taskUid);
    } catch (error) {
        logWarn('episode_search_index_sync_skipped', {
            operation: 'upsert',
            podcastId,
            documents: documents.length,
            error: error instanceof Error ? error.message : String(error),
        });
    }

    return documents.length;
}

export async function deleteEpisodesByIds(ids: number[]) {
    const uniqueIds = [...new Set(ids.filter((id) => Number.isFinite(id)))];
    if (uniqueIds.length === 0) {
        return 0;
    }

    removeEpisodeSearchCacheEntries(uniqueIds);

    try {
        const index = await ensureEpisodeSearchIndex();
        const task = await index.deleteDocuments(uniqueIds);
        await waitForTask(task.taskUid);
    } catch (error) {
        logWarn('episode_search_index_sync_skipped', {
            operation: 'delete',
            ids: uniqueIds,
            error: error instanceof Error ? error.message : String(error),
        });
    }

    return uniqueIds.length;
}

export async function reindexAllEpisodes() {
    const rows = getEpisodeSearchRows();
    const documents = rows.map(toEpisodeSearchDocument);
    const databaseIds = new Set(documents.map((document) => document.id));

    setEpisodeSearchCacheEntries(documents);

    try {
        const index = await ensureEpisodeSearchIndex();

        if (documents.length === 0) {
            const clearTask = await index.deleteAllDocuments();
            await waitForTask(clearTask.taskUid);
            return 0;
        }

        const addTask = await index.addDocuments(documents, {
            primaryKey: 'id',
        });
        await waitForTask(addTask.taskUid);

        const indexedIds = await getIndexedEpisodeIds(index);
        const staleIds = indexedIds.filter((id) => !databaseIds.has(id));
        if (staleIds.length > 0) {
            const deleteTask = await index.deleteDocuments(staleIds);
            await waitForTask(deleteTask.taskUid);
        }
    } catch (error) {
        logWarn('episode_search_index_sync_skipped', {
            operation: 'reindex',
            documents: documents.length,
            error: error instanceof Error ? error.message : String(error),
        });
    }

    return documents.length;
}

async function bootstrapEpisodeSearchIndex() {
    const startedAt = Date.now();
    try {
        const documentCount = await reindexAllEpisodes();
        logInfo('episode_search_bootstrap_completed', {
            documents: documentCount,
            durationMs: Date.now() - startedAt,
        });
    } catch (error) {
        logError('episode_search_bootstrap_failed', error);
        bootstrapScheduled = false;
        scheduleEpisodeSearchBootstrap(SEARCH_BOOTSTRAP_RETRY_MS);
    }
}

export function scheduleEpisodeSearchBootstrap(delayMs = 0) {
    if (bootstrapScheduled) {
        return;
    }

    bootstrapScheduled = true;
    setTimeout(() => {
        bootstrapScheduled = false;
        void bootstrapEpisodeSearchIndex();
    }, delayMs);
}

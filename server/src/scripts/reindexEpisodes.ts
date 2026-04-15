import dotenv from 'dotenv';
import { initDatabase } from '../db/database';
import { reindexAllEpisodes } from '../services/episodeSearch';

dotenv.config();

async function main() {
    initDatabase();
    const count = await reindexAllEpisodes();
    console.log(`Reindexed ${count} episodes into Meilisearch.`);
}

main().catch((error) => {
    console.error('Failed to reindex episodes:', error);
    process.exit(1);
});

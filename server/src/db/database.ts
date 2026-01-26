import Database from 'better-sqlite3';
import path from 'path';

const dbPath = path.join(__dirname, '../../data/podcast.db');

const db = new Database(dbPath);

// Helper to sanitize parameters for SQLite
function sanitizeParams(params: any[]): any[] {
  return params.map(p => {
    if (p === undefined) return null;
    if (p instanceof Date) return p.toISOString();
    return p;
  });
}

// Synchronous database methods using better-sqlite3
export function dbRun(sql: string, params: any[] = []): { lastID: number; changes: number } {
  const stmt = db.prepare(sql);
  const result = stmt.run(...sanitizeParams(params));
  return { lastID: Number(result.lastInsertRowid), changes: result.changes };
}

export function dbGet(sql: string, params: any[] = []): any {
  const stmt = db.prepare(sql);
  return stmt.get(...sanitizeParams(params));
}

export function dbAll(sql: string, params: any[] = []): any[] {
  const stmt = db.prepare(sql);
  return stmt.all(...sanitizeParams(params));
}

// Initialize database schema
export function initDatabase() {
  dbRun(`
    CREATE TABLE IF NOT EXISTS podcasts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      feed_url TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      image_url TEXT,
      author TEXT,
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS episodes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      podcast_id INTEGER NOT NULL,
      guid TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      audio_url TEXT NOT NULL,
      image_url TEXT,
      duration INTEGER,
      pub_date DATETIME,
      FOREIGN KEY (podcast_id) REFERENCES podcasts(id),
      UNIQUE(podcast_id, guid)
    )
  `);

  // Add image_url column to existing episodes table if it doesn't exist
  try {
    dbRun(`ALTER TABLE episodes ADD COLUMN image_url TEXT`);
  } catch (e) {
    // Column already exists, ignore
  }

  // Add timestamp columns for delta sync
  try {
    dbRun(`ALTER TABLE episodes ADD COLUMN created_at DATETIME DEFAULT CURRENT_TIMESTAMP`);
  } catch (e) {
    // Column already exists, ignore
  }

  try {
    dbRun(`ALTER TABLE episodes ADD COLUMN updated_at DATETIME DEFAULT CURRENT_TIMESTAMP`);
  } catch (e) {
    // Column already exists, ignore
  }

  dbRun(`
    CREATE TABLE IF NOT EXISTS progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER NOT NULL UNIQUE,
      current_time REAL DEFAULT 0,
      duration REAL,
      completed BOOLEAN DEFAULT 0,
      last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (episode_id) REFERENCES episodes(id)
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS listen_later (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER NOT NULL UNIQUE,
      added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (episode_id) REFERENCES episodes(id)
    )
  `);

  // Create indexes for performance
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_podcast_id ON episodes(podcast_id)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_pub_date ON episodes(pub_date DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_created_at ON episodes(created_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_updated_at ON episodes(updated_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_progress_episode_id ON progress(episode_id)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_progress_last_updated ON progress(last_updated DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_listen_later_episode_id ON listen_later(episode_id)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_listen_later_added_at ON listen_later(added_at DESC)`);

  // Backfill timestamp columns for existing episodes
  dbRun(`UPDATE episodes SET created_at = CURRENT_TIMESTAMP WHERE created_at IS NULL`);
  dbRun(`UPDATE episodes SET updated_at = pub_date WHERE updated_at IS NULL AND pub_date IS NOT NULL`);
  dbRun(`UPDATE episodes SET updated_at = CURRENT_TIMESTAMP WHERE updated_at IS NULL`);

  console.log('Database initialized successfully');
}

// Batch insert episodes in a transaction for better performance
export function dbInsertEpisodesBatch(podcastId: number, episodes: Array<{
  guid: string;
  title: string;
  description?: string;
  audioUrl: string;
  imageUrl?: string;
  duration?: number;
  pubDate?: Date;
}>): number {
  const insert = db.prepare(`
    INSERT INTO episodes (podcast_id, guid, title, description, audio_url, image_url, duration, pub_date, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
    ON CONFLICT(podcast_id, guid) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      audio_url = excluded.audio_url,
      image_url = excluded.image_url,
      duration = excluded.duration,
      pub_date = excluded.pub_date,
      updated_at = CURRENT_TIMESTAMP
  `);

  const insertMany = db.transaction((eps: typeof episodes) => {
    let inserted = 0;
    for (const ep of eps) {
      const result = insert.run(
        podcastId,
        ep.guid,
        ep.title,
        ep.description || null,
        ep.audioUrl,
        ep.imageUrl || null,
        ep.duration || null,
        ep.pubDate ? ep.pubDate.toISOString() : null
      );
      if (result.changes > 0) inserted++;
    }
    return inserted;
  });

  return insertMany(episodes);
}

export default db;

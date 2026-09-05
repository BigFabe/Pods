import Database from 'better-sqlite3';
import path from 'path';

const dbPath = process.env.PODCAST_DB_PATH || path.join(__dirname, '../../data/podcast.db');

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
      auto_add_listen_later INTEGER DEFAULT 0,
      last_updated DATETIME DEFAULT (STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now'))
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
      chapters_json TEXT,
      duration INTEGER,
      file_size_bytes INTEGER,
      pub_date DATETIME,
      created_at DATETIME DEFAULT (STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at DATETIME DEFAULT (STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now')),
      FOREIGN KEY (podcast_id) REFERENCES podcasts(id),
      UNIQUE(podcast_id, guid)
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER NOT NULL UNIQUE,
      current_time REAL DEFAULT 0,
      duration REAL,
      completed BOOLEAN DEFAULT 0,
      last_updated DATETIME DEFAULT (STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now')),
      last_client_updated_at DATETIME,
      source_device_id TEXT,
      source_session_id TEXT,
      FOREIGN KEY (episode_id) REFERENCES episodes(id)
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS listen_later (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER NOT NULL UNIQUE,
      added_at DATETIME DEFAULT (STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now')),
      FOREIGN KEY (episode_id) REFERENCES episodes(id)
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS deleted_podcasts (
      podcast_id INTEGER PRIMARY KEY,
      deleted_at DATETIME NOT NULL
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS deleted_episodes (
      episode_id INTEGER PRIMARY KEY,
      podcast_id INTEGER NOT NULL,
      deleted_at DATETIME NOT NULL
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS deleted_progress (
      episode_id INTEGER PRIMARY KEY,
      deleted_at DATETIME NOT NULL
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS deleted_listen_later (
      episode_id INTEGER PRIMARY KEY,
      deleted_at DATETIME NOT NULL
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS listening_activity_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      episode_id INTEGER NOT NULL,
      listened_seconds REAL NOT NULL,
      recorded_at DATETIME NOT NULL,
      source_device_id TEXT,
      source_session_id TEXT,
      FOREIGN KEY (episode_id) REFERENCES episodes(id)
    )
  `);

  dbRun(`
    CREATE TABLE IF NOT EXISTS processed_sync_mutations (
      mutation_id TEXT PRIMARY KEY,
      entity_type TEXT NOT NULL,
      episode_id INTEGER NOT NULL,
      operation TEXT NOT NULL,
      server_updated_at DATETIME NOT NULL,
      payload_json TEXT NOT NULL
    )
  `);

  // Staged episodes are deliberately NOT in episodes: no API, search or sync can publish them early.
  dbRun(`CREATE TABLE IF NOT EXISTS ai_ad_jobs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    podcast_id INTEGER NOT NULL,
    guid TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'publish',
    episode_id INTEGER,
    episode_json TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued',
    stage TEXT NOT NULL DEFAULT 'queued',
    attempts INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    result_json TEXT,
    artifact_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(podcast_id, guid, kind)
  )`);
  dbRun('CREATE INDEX IF NOT EXISTS idx_ai_ad_jobs_status ON ai_ad_jobs(status, id)');

  // SQLite cannot ADD a nonconstant default to a populated table. Add nullable
  // timestamps, then backfill below; never swallow unrelated migration errors.
  const additions: Record<string, Record<string, string>> = {
    podcasts: { auto_add_listen_later: 'INTEGER DEFAULT 0' },
    episodes: { image_url: 'TEXT', chapters_json: 'TEXT', file_size_bytes: 'INTEGER', created_at: 'DATETIME', updated_at: 'DATETIME' },
    progress: { last_client_updated_at: 'DATETIME', source_device_id: 'TEXT', source_session_id: 'TEXT' },
  };
  db.transaction(() => {
    for (const [table, columns] of Object.entries(additions)) {
      const existing = new Set(dbAll(`PRAGMA table_info(${table})`).map(row => row.name));
      for (const [column, type] of Object.entries(columns)) {
        if (!existing.has(column)) dbRun(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      }
    }
  })();

  // Delta queries use julianday to support timestamps written by older clients.
  // Plain text-column indexes cannot serve these expressions.
  for (const [table, column] of [
    ['podcasts', 'last_updated'], ['episodes', 'updated_at'], ['progress', 'last_updated'],
    ['listen_later', 'added_at'], ['deleted_podcasts', 'deleted_at'], ['deleted_episodes', 'deleted_at'],
    ['deleted_progress', 'deleted_at'], ['deleted_listen_later', 'deleted_at'],
  ]) dbRun(`CREATE INDEX IF NOT EXISTS idx_${table}_sync_time ON ${table}(julianday(${column}))`);

  // Create indexes for performance
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_podcast_id ON episodes(podcast_id)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_podcast_pub_date ON episodes(podcast_id, pub_date DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_pub_date ON episodes(pub_date DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_created_at ON episodes(created_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_episodes_updated_at ON episodes(updated_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_progress_episode_id ON progress(episode_id)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_progress_last_updated ON progress(last_updated DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_listen_later_episode_id ON listen_later(episode_id)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_listen_later_added_at ON listen_later(added_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_deleted_podcasts_deleted_at ON deleted_podcasts(deleted_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_deleted_episodes_deleted_at ON deleted_episodes(deleted_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_deleted_progress_deleted_at ON deleted_progress(deleted_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_deleted_listen_later_deleted_at ON deleted_listen_later(deleted_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_processed_sync_mutations_entity_episode ON processed_sync_mutations(entity_type, episode_id)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_processed_sync_mutations_server_updated_at ON processed_sync_mutations(server_updated_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_listening_activity_recorded_at ON listening_activity_events(recorded_at DESC)`);
  dbRun(`CREATE INDEX IF NOT EXISTS idx_listening_activity_episode_id ON listening_activity_events(episode_id)`);

  // Backfill timestamp columns for existing episodes
  dbRun(`UPDATE episodes SET created_at = STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE created_at IS NULL`);
  dbRun(`UPDATE episodes SET updated_at = pub_date WHERE updated_at IS NULL AND pub_date IS NOT NULL`);
  dbRun(`UPDATE episodes SET updated_at = STRFTIME('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE updated_at IS NULL`);

  console.log('Database initialized successfully');
}

// Batch insert episodes in a transaction for better performance
export type FeedEpisode = {
  guid: string;
  title: string;
  description?: string;
  audioUrl: string;
  imageUrl?: string;
  chaptersJson?: string;
  duration?: number;
  fileSizeBytes?: number;
  pubDate?: Date;
};

export function dbInsertEpisodesBatch(podcastId: number, episodes: FeedEpisode[]): number {
  // Use ISO format timestamps for consistency with delta sync
  const insert = db.prepare(`
    INSERT INTO episodes (podcast_id, guid, title, description, audio_url, image_url, chapters_json, duration, file_size_bytes, pub_date, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(podcast_id, guid) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      audio_url = excluded.audio_url,
      image_url = excluded.image_url,
      chapters_json = excluded.chapters_json,
      duration = excluded.duration,
      file_size_bytes = excluded.file_size_bytes,
      pub_date = excluded.pub_date,
      updated_at = CASE
        WHEN episodes.title IS NOT excluded.title
          OR episodes.description IS NOT excluded.description
          OR episodes.audio_url IS NOT excluded.audio_url
          OR episodes.image_url IS NOT excluded.image_url
          OR episodes.chapters_json IS NOT excluded.chapters_json
          OR episodes.duration IS NOT excluded.duration
          OR episodes.file_size_bytes IS NOT excluded.file_size_bytes
          OR episodes.pub_date IS NOT excluded.pub_date
        THEN ?
        ELSE episodes.updated_at
      END
  `);

  const insertMany = db.transaction((eps: typeof episodes) => {
    let inserted = 0;
    let selected = false;
    try {
      selected = JSON.parse(dbGet('SELECT value FROM settings WHERE key = ?', ['ai_ad_skipping_settings'])?.value || '{}')
        .podcastIds?.includes(podcastId) === true;
    } catch { /* Unconfigured podcasts are delivered normally. */ }
    for (const source of eps) {
      const now = new Date().toISOString();
      const job = dbGet("SELECT * FROM ai_ad_jobs WHERE podcast_id = ? AND guid = ? AND kind = 'publish' LIMIT 1", [podcastId, source.guid]);
      const existing = dbGet('SELECT id, audio_url, duration, chapters_json, file_size_bytes FROM episodes WHERE podcast_id = ? AND guid = ?', [podcastId, source.guid]);
      if (job && job.kind === 'publish' && job.status !== 'published') continue;
      if (!job && !existing && selected) {
        dbRun(`INSERT INTO ai_ad_jobs (podcast_id, guid, episode_json, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?)`, [podcastId, source.guid, JSON.stringify(source), now, now]);
        continue;
      }
      // Keep the published media timeline immutable across feed refreshes (also when selection is disabled).
      const publishedMedia = existing?.audio_url?.includes('/api/settings/ai-ad-skipping/audio/') ? {
        audioUrl: existing.audio_url, duration: existing.duration, chaptersJson: existing.chapters_json, fileSizeBytes: existing.file_size_bytes,
      } : job?.artifact_json ? JSON.parse(job.artifact_json) : null;
      const ep: FeedEpisode = publishedMedia ? { ...source, ...publishedMedia } : source;
      const result = insert.run(
        podcastId,
        ep.guid,
        ep.title,
        ep.description || null,
        ep.audioUrl,
        ep.imageUrl || null,
        ep.chaptersJson || null,
        ep.duration || null,
        ep.fileSizeBytes || null,
        ep.pubDate ? ep.pubDate.toISOString() : null,
        now, // created_at
        now, // updated_at for INSERT
        now  // updated_at for UPDATE CASE
      );
      if (result.changes > 0) inserted++;
    }
    return inserted;
  });

  return insertMany(episodes);
}

export default db;

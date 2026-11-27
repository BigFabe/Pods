package com.podcastclient.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase
import com.podcastclient.data.local.dao.EpisodeDao
import com.podcastclient.data.local.dao.ListenLaterDao
import com.podcastclient.data.local.dao.PodcastDao
import com.podcastclient.data.local.dao.ProgressDao
import com.podcastclient.data.local.dao.SyncOutboxDao
import com.podcastclient.data.local.entity.EpisodeEntity
import com.podcastclient.data.local.entity.ListenLaterEntity
import com.podcastclient.data.local.entity.PodcastEntity
import com.podcastclient.data.local.entity.ProgressEntity
import com.podcastclient.data.local.entity.SyncOutboxEntity

@Database(
    entities = [
        PodcastEntity::class,
        EpisodeEntity::class,
        ProgressEntity::class,
        ListenLaterEntity::class,
        SyncOutboxEntity::class
    ],
    version = 2,
    exportSchema = false
)
abstract class PodcastDatabase : RoomDatabase() {
    abstract fun podcastDao(): PodcastDao
    abstract fun episodeDao(): EpisodeDao
    abstract fun progressDao(): ProgressDao
    abstract fun listenLaterDao(): ListenLaterDao
    abstract fun syncOutboxDao(): SyncOutboxDao

    companion object {
        val MIGRATION_1_2 = object : Migration(1, 2) {
            override fun migrate(db: SupportSQLiteDatabase) {
                db.execSQL("ALTER TABLE podcasts ADD COLUMN auto_add_listen_later INTEGER NOT NULL DEFAULT 0")
            }
        }

        @Volatile
        private var INSTANCE: PodcastDatabase? = null

        fun getInstance(context: Context): PodcastDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    PodcastDatabase::class.java,
                    "podcast_client.db"
                )
                    .addMigrations(MIGRATION_1_2)
                    .fallbackToDestructiveMigration(dropAllTables = true)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}
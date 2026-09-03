package com.podcastclient.data.local.dao

import androidx.room.Dao
import androidx.room.Delete
import androidx.room.Query
import androidx.room.Upsert
import com.podcastclient.data.local.entity.PodcastEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface PodcastDao {
    /**
     * Do not use INSERT OR REPLACE here. Podcasts are parents of episodes with
     * ON DELETE CASCADE, and SQLite implements REPLACE by deleting the old row.
     */
    @Upsert
    suspend fun upsertAll(podcasts: List<PodcastEntity>)

    @Query("SELECT * FROM podcasts ORDER BY last_updated DESC")
    fun observeAll(): Flow<List<PodcastEntity>>

    @Query("SELECT * FROM podcasts WHERE id = :id")
    suspend fun getById(id: Int): PodcastEntity?

    @Query("SELECT * FROM podcasts WHERE id = :id")
    fun observeById(id: Int): Flow<PodcastEntity?>

    @Query("UPDATE podcasts SET auto_add_listen_later = :enabled WHERE id = :id")
    suspend fun updateAutoAddListenLater(id: Int, enabled: Boolean)

    @Query("SELECT * FROM podcasts WHERE feed_url = :feedUrl LIMIT 1")
    suspend fun getByFeedUrl(feedUrl: String): PodcastEntity?

    @Delete
    suspend fun delete(podcast: PodcastEntity)

    @Query("DELETE FROM podcasts WHERE id = :id")
    suspend fun deleteById(id: Int)

    @Query("DELETE FROM podcasts")
    suspend fun clearAll()
}
package com.podcastclient.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Transaction
import com.podcastclient.data.local.entity.ProgressEntity
import kotlinx.coroutines.flow.Flow
import java.time.Instant
import java.time.OffsetDateTime

@Dao
interface ProgressDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(progress: ProgressEntity)

    @Query("SELECT * FROM progress WHERE episode_id = :episodeId")
    suspend fun getById(episodeId: Int): ProgressEntity?

    @Query("SELECT * FROM progress WHERE episode_id = :episodeId")
    fun observeById(episodeId: Int): Flow<ProgressEntity?>

    @Query("SELECT * FROM progress WHERE dirty = 1")
    suspend fun getDirty(): List<ProgressEntity>

    // A delayed ACK must not clear or overwrite progress recorded during its upload.
    @Transaction
    suspend fun reconcileUpload(sent: ProgressEntity?, acknowledged: ProgressEntity) {
        if (getById(acknowledged.episodeId) == sent) upsert(acknowledged)
    }

    @Transaction
    suspend fun applyServerProgress(incoming: ProgressEntity) {
        val local = getById(incoming.episodeId)
        if (local == incoming || local?.dirty == true) return
        if (timestamp(local?.lastUpdated) > timestamp(incoming.lastUpdated)) return
        upsert(incoming)
    }

    @Transaction
    suspend fun applyServerDeletion(episodeId: Int, deletedAt: String?) {
        // Retain the reset timestamp so an older in-flight delta cannot resurrect progress.
        applyServerProgress(ProgressEntity(episodeId, 0.0, 0.0, false, deletedAt, dirty = false))
    }

    @Query("DELETE FROM progress WHERE episode_id = :episodeId")
    suspend fun deleteByEpisodeId(episodeId: Int)

    @Query("DELETE FROM progress WHERE episode_id IN (SELECT id FROM episodes WHERE podcast_id = :podcastId)")
    suspend fun deleteByPodcast(podcastId: Int)

    @Query("DELETE FROM progress")
    suspend fun clearAll()

}

private fun timestamp(value: String?): Instant =
    runCatching { OffsetDateTime.parse(value).toInstant() }.getOrDefault(Instant.MIN)

package com.podcastclient.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.podcastclient.data.local.entity.ProgressEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface ProgressDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(progress: ProgressEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<ProgressEntity>)

    @Query("SELECT * FROM progress WHERE episode_id = :episodeId")
    suspend fun getById(episodeId: Int): ProgressEntity?

    @Query("SELECT * FROM progress WHERE episode_id = :episodeId")
    fun observeById(episodeId: Int): Flow<ProgressEntity?>

    @Query("SELECT * FROM progress WHERE dirty = 1")
    suspend fun getDirty(): List<ProgressEntity>

    @Query("UPDATE progress SET dirty = 0 WHERE episode_id = :episodeId")
    suspend fun markSynced(episodeId: Int)

    @Query("DELETE FROM progress WHERE episode_id = :episodeId")
    suspend fun deleteByEpisodeId(episodeId: Int)

    @Query("DELETE FROM progress")
    suspend fun clearAll()

    @Query("SELECT episode_id FROM progress WHERE current_time > 0 AND (completed IS NULL OR completed = 0)")
    suspend fun getInProgressEpisodeIds(): List<Int>
}
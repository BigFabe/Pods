package com.podcastclient.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.podcastclient.data.local.entity.ListenLaterEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface ListenLaterDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<ListenLaterEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: ListenLaterEntity)

    @Query("DELETE FROM listen_later WHERE episode_id = :episodeId")
    suspend fun deleteByEpisodeId(episodeId: Int)

    @Query("DELETE FROM listen_later WHERE episode_id IN (SELECT id FROM episodes WHERE podcast_id = :podcastId)")
    suspend fun deleteByPodcast(podcastId: Int)

    @Query("DELETE FROM listen_later")
    suspend fun clearAll()

    @Query("SELECT EXISTS(SELECT 1 FROM listen_later WHERE episode_id = :episodeId)")
    fun observeStatus(episodeId: Int): Flow<Boolean>
}
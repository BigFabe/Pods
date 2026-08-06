package com.podcastclient.data.local.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.podcastclient.data.local.EpisodeWithProgress
import com.podcastclient.data.local.EpisodeWithProgressAndPodcast
import com.podcastclient.data.local.entity.EpisodeEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface EpisodeDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(episodes: List<EpisodeEntity>)

    @Query("DELETE FROM episodes WHERE id = :id")
    suspend fun deleteById(id: Int)

    @Query("DELETE FROM episodes WHERE podcast_id = :podcastId")
    suspend fun deleteByPodcast(podcastId: Int)

    @Query("DELETE FROM episodes")
    suspend fun clearAll()

    @Query("SELECT COUNT(*) FROM episodes")
    suspend fun count(): Int

    @Query(
        """
        SELECT e.*, p.current_time AS progress_current_time, p.duration AS progress_duration, p.completed AS completed,
               EXISTS(SELECT 1 FROM listen_later ll WHERE ll.episode_id = e.id) AS in_listen_later
        FROM episodes e
        LEFT JOIN progress p ON p.episode_id = e.id
        WHERE e.podcast_id = :podcastId
        ORDER BY e.pub_date DESC
        """
    )
    fun observeByPodcast(podcastId: Int): Flow<List<EpisodeWithProgress>>

    @Query(
        """
        SELECT e.*, p.current_time AS progress_current_time, p.duration AS progress_duration, p.completed AS completed,
               EXISTS(SELECT 1 FROM listen_later ll WHERE ll.episode_id = e.id) AS in_listen_later,
               pod.title AS podcast_title, pod.image_url AS podcast_image
        FROM episodes e
        LEFT JOIN progress p ON p.episode_id = e.id
        LEFT JOIN podcasts pod ON pod.id = e.podcast_id
        WHERE e.pub_date IS NOT NULL
        ORDER BY e.pub_date DESC
        LIMIT :limit
        """
    )
    fun observeRecent(limit: Int): Flow<List<EpisodeWithProgressAndPodcast>>

    @Query(
        """
        SELECT e.*, p.current_time AS progress_current_time, p.duration AS progress_duration, p.completed AS completed,
               EXISTS(SELECT 1 FROM listen_later ll WHERE ll.episode_id = e.id) AS in_listen_later,
               pod.title AS podcast_title, pod.image_url AS podcast_image
        FROM episodes e
        LEFT JOIN progress p ON p.episode_id = e.id
        LEFT JOIN podcasts pod ON pod.id = e.podcast_id
        WHERE p.current_time IS NOT NULL AND p.current_time > 0
          AND (p.completed IS NULL OR p.completed = 0)
        ORDER BY p.last_updated DESC
        LIMIT :limit
        """
    )
    fun observeContinueListening(limit: Int): Flow<List<EpisodeWithProgressAndPodcast>>

    @Query(
        """
        SELECT e.*, p.current_time AS progress_current_time, p.duration AS progress_duration, p.completed AS completed,
               EXISTS(SELECT 1 FROM listen_later ll WHERE ll.episode_id = e.id) AS in_listen_later,
               pod.title AS podcast_title, pod.image_url AS podcast_image
        FROM episodes e
        LEFT JOIN progress p ON p.episode_id = e.id
        LEFT JOIN podcasts pod ON pod.id = e.podcast_id
        WHERE p.completed = 1
        ORDER BY p.last_updated DESC
        LIMIT :limit
        """
    )
    fun observeCompleted(limit: Int): Flow<List<EpisodeWithProgressAndPodcast>>

    @Query(
        """
        SELECT e.*, p.current_time AS progress_current_time, p.duration AS progress_duration, p.completed AS completed,
               1 AS in_listen_later,
               pod.title AS podcast_title, pod.image_url AS podcast_image
        FROM episodes e
        INNER JOIN listen_later ll ON ll.episode_id = e.id
        LEFT JOIN progress p ON p.episode_id = e.id
        LEFT JOIN podcasts pod ON pod.id = e.podcast_id
        WHERE (p.completed IS NULL OR p.completed = 0)
        ORDER BY ll.added_at DESC
        LIMIT :limit
        """
    )
    fun observeListenLater(limit: Int): Flow<List<EpisodeWithProgressAndPodcast>>

    @Query(
        """
        SELECT e.*, p.current_time AS progress_current_time, p.duration AS progress_duration, p.completed AS completed,
               EXISTS(SELECT 1 FROM listen_later ll WHERE ll.episode_id = e.id) AS in_listen_later,
               pod.title AS podcast_title, pod.image_url AS podcast_image
        FROM episodes e
        LEFT JOIN progress p ON p.episode_id = e.id
        LEFT JOIN podcasts pod ON pod.id = e.podcast_id
        WHERE e.id = :id
        """
    )
    suspend fun getByIdWithPodcast(id: Int): EpisodeWithProgressAndPodcast?
}
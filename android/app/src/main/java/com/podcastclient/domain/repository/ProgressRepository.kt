package com.podcastclient.domain.repository

import com.podcastclient.domain.model.Progress
import kotlinx.coroutines.flow.Flow

interface ProgressRepository {
    suspend fun getProgress(episodeId: Int): Progress?
    fun getProgressFlow(episodeId: Int): Flow<Progress?>
    suspend fun saveProgress(
        episodeId: Int,
        currentTime: Double,
        duration: Double,
        completed: Boolean = false,
        playbackSessionId: String? = null
    )
    suspend fun syncUnsyncedProgress()

    /** Fetch latest progress from server for a specific episode */
    suspend fun fetchProgressFromServer(episodeId: Int): Progress?

    /** Fetch progress for all in-progress episodes from server */
    suspend fun syncAllProgressFromServer()

    /** Reset progress for an episode (set to 0 and sync with server) */
    suspend fun resetProgress(episodeId: Int)

    /** Mark episode as completed and sync with server */
    suspend fun markAsCompleted(episodeId: Int, duration: Double)
}

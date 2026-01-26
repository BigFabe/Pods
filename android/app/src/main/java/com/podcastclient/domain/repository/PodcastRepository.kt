package com.podcastclient.domain.repository

import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.model.Podcast
import kotlinx.coroutines.flow.Flow

interface PodcastRepository {
    fun getPodcasts(): Flow<List<Podcast>>
    suspend fun getPodcast(id: Int): Podcast?
    suspend fun subscribe(feedUrl: String): Podcast
    suspend fun unsubscribe(id: Int)
    suspend fun refreshPodcast(id: Int)
    suspend fun refreshAll()
    fun getEpisodes(podcastId: Int): Flow<List<Episode>>
    suspend fun getEpisode(id: Int): Episode?
    fun getRecentEpisodes(limit: Int = 20): Flow<List<Episode>>
    fun getContinueListening(limit: Int = 10): Flow<List<Episode>>
    fun getListenLater(limit: Int = 20): Flow<List<Episode>>
    fun getCompleted(limit: Int = 20): Flow<List<Episode>>
    suspend fun addToListenLater(episodeId: Int)
    suspend fun removeFromListenLater(episodeId: Int)
    fun isInListenLater(episodeId: Int): Flow<Boolean>
    suspend fun syncFromServer(forceFullSync: Boolean = false)
}

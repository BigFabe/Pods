package com.podcastclient.domain.repository

import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.model.Podcast
import com.podcastclient.domain.model.PodcastChartOptions
import com.podcastclient.domain.model.PodcastCharts
import com.podcastclient.domain.model.PodcastSearchResult
import kotlinx.coroutines.flow.Flow

interface PodcastRepository {
    fun getPodcasts(): Flow<List<Podcast>>
    suspend fun getPodcast(id: Int): Podcast?
    fun observePodcast(id: Int): Flow<Podcast?>
    suspend fun updateAutoAddListenLater(id: Int, enabled: Boolean)
    suspend fun subscribe(feedUrl: String): Podcast
    suspend fun search(query: String, limit: Int = 10): List<PodcastSearchResult>
    suspend fun getChartOptions(): PodcastChartOptions
    suspend fun getCharts(country: String, category: String, limit: Int = 25): PodcastCharts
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
    suspend fun syncFromServer(
        forceFullSync: Boolean = false,
        onProgress: ((current: Int, total: Int, etaSeconds: Int?) -> Unit)? = null
    )
}

package com.podcastclient.data.repository

import androidx.room.withTransaction
import com.podcastclient.data.local.PodcastDatabase
import com.podcastclient.data.local.toDomain
import com.podcastclient.data.local.toEntity
import com.podcastclient.data.local.dao.EpisodeDao
import com.podcastclient.data.local.dao.ListenLaterDao
import com.podcastclient.data.local.dao.PodcastDao
import com.podcastclient.data.local.dao.ProgressDao
import com.podcastclient.data.local.entity.ListenLaterEntity
import com.podcastclient.data.remote.api.PodcastApiService
import com.podcastclient.data.remote.dto.SubscribeRequest
import com.podcastclient.data.remote.dto.UpdatePodcastRequest
import com.podcastclient.domain.model.ChartOption
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.model.Podcast
import com.podcastclient.domain.model.PodcastChartOptions
import com.podcastclient.domain.model.PodcastCharts
import com.podcastclient.domain.model.PodcastChartResult
import com.podcastclient.domain.model.PodcastSearchResult
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.util.AppLogger
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class PodcastRepositoryImpl @Inject constructor(
    private val database: PodcastDatabase,
    private val podcastDao: PodcastDao,
    private val episodeDao: EpisodeDao,
    private val progressDao: ProgressDao,
    private val listenLaterDao: ListenLaterDao,
    private val api: PodcastApiService,
    private val settingsRepository: SettingsRepository,
    private val syncManager: SyncManager,
    private val logger: AppLogger
) : PodcastRepository {

    private val syncMutex = Mutex()

    private companion object {
        const val TAG = "PodcastRepository"
        const val INITIAL_SYNC_CURSOR = "1970-01-01T00:00:00.000Z"
        const val CURRENT_EPISODE_CACHE_VERSION = 1
    }

    override fun getPodcasts(): Flow<List<Podcast>> =
        podcastDao.observeAll().map { list -> list.map { it.toDomain() } }.flowOn(kotlinx.coroutines.Dispatchers.Default)

    override suspend fun getPodcast(id: Int): Podcast? = podcastDao.getById(id)?.toDomain()

    override fun observePodcast(id: Int): Flow<Podcast?> =
        podcastDao.observeById(id).map { it?.toDomain() }

    override suspend fun updateAutoAddListenLater(id: Int, enabled: Boolean) = syncMutex.withLock {
        api.updatePodcast(id, UpdatePodcastRequest(autoAddListenLater = enabled))
        podcastDao.updateAutoAddListenLater(id, enabled)
    }

    override suspend fun subscribe(feedUrl: String): Podcast {
        val response = api.subscribe(SubscribeRequest(feedUrl.trim()))
        val podcast = response.podcast.toEntity()
        podcastDao.upsertAll(listOf(podcast))
        // Pull anything the server already has for this podcast in the background.
        runCatching { syncFromServer(forceFullSync = false) }
            .onFailure { logger.w(TAG, "Post-subscribe sync failed (will retry later): ${it.message}") }
        return podcast.toDomain()
    }

    override suspend fun search(query: String, limit: Int): List<PodcastSearchResult> {
        val response = api.search(query, limit)
        return response.results.map {
            PodcastSearchResult(
                title = it.title,
                author = it.author,
                feedUrl = it.feedUrl,
                imageUrl = it.image
            )
        }
    }

    override suspend fun getChartOptions(): PodcastChartOptions {
        val response = api.chartsOptions()
        return PodcastChartOptions(
            countries = response.countries.map { ChartOption(it.value, it.label) },
            categories = response.categories.map { ChartOption(it.value, it.label) }
        )
    }

    override suspend fun getCharts(country: String, category: String, limit: Int): PodcastCharts {
        val response = api.charts(country, category, limit)
        return PodcastCharts(
            country = response.country,
            category = response.category,
            limit = response.limit,
            fetchedAt = response.fetchedAt,
            results = response.results.map {
                PodcastChartResult(
                    rank = it.rank,
                    podcastId = it.podcastId,
                    title = it.title,
                    author = it.author,
                    description = it.description,
                    feedUrl = it.feedUrl,
                    imageUrl = it.image,
                    category = it.category,
                    isSubscribed = it.isSubscribed
                )
            }
        )
    }

    override suspend fun unsubscribe(id: Int) = syncMutex.withLock {
        api.unsubscribe(id)
        database.withTransaction {
            progressDao.deleteByPodcast(id)
            listenLaterDao.deleteByPodcast(id)
            podcastDao.deleteById(id)
        }
    }

    override suspend fun refreshPodcast(id: Int) {
        api.refreshPodcast(id)
        syncFromServer(forceFullSync = false)
    }

    override suspend fun refreshAll() {
        api.refreshAll()
        syncFromServer(forceFullSync = false)
    }

    override fun getEpisodes(podcastId: Int): Flow<List<Episode>> =
        episodeDao.observeByPodcast(podcastId).map { list -> list.map { it.toDomain() } }.flowOn(kotlinx.coroutines.Dispatchers.Default)

    override suspend fun getEpisode(id: Int): Episode? =
        episodeDao.getByIdWithPodcast(id)?.toDomain()

    override fun getRecentEpisodes(limit: Int): Flow<List<Episode>> =
        episodeDao.observeRecent(limit).map { list -> list.map { it.toDomain() } }.flowOn(kotlinx.coroutines.Dispatchers.Default)

    override fun getContinueListening(limit: Int): Flow<List<Episode>> =
        episodeDao.observeContinueListening(limit).map { list -> list.map { it.toDomain() } }.flowOn(kotlinx.coroutines.Dispatchers.Default)

    override fun getListenLater(limit: Int): Flow<List<Episode>> =
        episodeDao.observeListenLater(limit).map { list -> list.map { it.toDomain() } }.flowOn(kotlinx.coroutines.Dispatchers.Default)

    override fun getCompleted(limit: Int): Flow<List<Episode>> =
        episodeDao.observeCompleted(limit).map { list -> list.map { it.toDomain() } }.flowOn(kotlinx.coroutines.Dispatchers.Default)

    override suspend fun addToListenLater(episodeId: Int) = syncMutex.withLock {
        val mutationId = UUID.randomUUID().toString()
        val ack = api.addListenLater(episodeId, mutationId)
        if (ack.present) listenLaterDao.upsert(ListenLaterEntity(episodeId, ack.addedAt))
        else listenLaterDao.deleteByEpisodeId(episodeId)
    }

    override suspend fun removeFromListenLater(episodeId: Int) = syncMutex.withLock {
        val mutationId = UUID.randomUUID().toString()
        val ack = api.removeListenLater(episodeId, mutationId)
        if (ack.present) listenLaterDao.upsert(ListenLaterEntity(episodeId, ack.addedAt))
        else listenLaterDao.deleteByEpisodeId(episodeId)
    }

    override fun isInListenLater(episodeId: Int): Flow<Boolean> =
        listenLaterDao.observeStatus(episodeId)

    override suspend fun syncFromServer(
        forceFullSync: Boolean,
        onProgress: ((current: Int, total: Int, etaSeconds: Int?) -> Unit)?
    ) = syncMutex.withLock {
        val needsEpisodeCacheRepair =
            settingsRepository.getEpisodeCacheVersion() < CURRENT_EPISODE_CACHE_VERSION
        val rebuildEpisodeCache = forceFullSync || needsEpisodeCacheRepair

        if (rebuildEpisodeCache) {
            logger.i(
                TAG,
                "Starting paginated episode-cache rebuild " +
                    "(forced=$forceFullSync, repair=$needsEpisodeCacheRepair)"
            )
        }

        applyDeltaSync(
            since = if (rebuildEpisodeCache) INITIAL_SYNC_CURSOR else settingsRepository.getSyncCursor(),
            onProgress = onProgress
        )
        syncManager.markSynced()
    }

    private suspend fun applyDeltaSync(
        since: String,
        onProgress: ((current: Int, total: Int, etaSeconds: Int?) -> Unit)? = null
    ) {
        var offset = 0
        var afterId: Int? = 0
        var until: String? = null
        var lastTimestamp: String
        var syncedEpisodeRows = 0
        var expectedEpisodeRows = 0
        val startTime = System.currentTimeMillis()

        // Podcast rows from older server versions may not have a usable last_updated value
        // and are therefore invisible to a timestamp delta. Fetch the small podcast list
        // explicitly on a fresh install; episodes remain paginated below.
        if (since == INITIAL_SYNC_CURSOR) {
            podcastDao.upsertAll(api.listPodcasts().map { it.toEntity() })
        }

        while (true) {
            val page = api.deltaSync(since = since, until = until, episodeLimit = 500, episodeOffset = offset, episodeAfterId = afterId)
            lastTimestamp = page.serverTimestamp
            syncedEpisodeRows += page.episodes.modified.size
            if (offset == 0) {
                expectedEpisodeRows = page.episodes.totalModified
            }

            // Apply each page atomically; the cursor advances only after all pages succeed.
            database.withTransaction {
                // Podcasts/progress/listen-later deltas only arrive on the first page.
                if (offset == 0) {
                    podcastDao.upsertAll(page.podcasts.modified.map { it.toEntity() })
                    page.podcasts.deleted.forEach {
                        progressDao.deleteByPodcast(it.id)
                        listenLaterDao.deleteByPodcast(it.id)
                        podcastDao.deleteById(it.id)
                    }
                    page.progress.modified.forEach { progressDao.applyServerProgress(it.toEntity(dirty = false)) }
                    page.progress.deleted.forEach { progressDao.applyServerDeletion(it.episodeId, it.deletedAt) }
                    listenLaterDao.upsertAll(page.listenLater.modified.map { it.toEntity() })
                    page.listenLater.deleted.forEach { listenLaterDao.deleteByEpisodeId(it.episodeId) }
                    until = page.serverTimestamp
                }

                episodeDao.upsertAll(page.episodes.modified.map { it.toEntity() })
                page.episodes.deleted.forEach {
                    progressDao.deleteByEpisodeId(it.id)
                    listenLaterDao.deleteByEpisodeId(it.id)
                    episodeDao.deleteById(it.id)
                }
            }

            val total = if (expectedEpisodeRows > 0) expectedEpisodeRows else syncedEpisodeRows
            val elapsedMs = System.currentTimeMillis() - startTime
            val etaSeconds = if (syncedEpisodeRows > 0 && total > syncedEpisodeRows && elapsedMs > 800) {
                val rate = syncedEpisodeRows.toDouble() / (elapsedMs / 1000.0)
                val remaining = total - syncedEpisodeRows
                (remaining / rate).toInt().coerceAtLeast(1)
            } else if (syncedEpisodeRows >= total && total > 0) {
                0
            } else null

            onProgress?.invoke(syncedEpisodeRows, total, etaSeconds)

            if (!page.episodes.hasMore || page.episodes.nextOffset == null) break
            check(page.episodes.nextOffset > offset) { "Server returned a non-advancing episode cursor" }
            offset = page.episodes.nextOffset
            // Older servers omit nextAfterId and continue to use their offset protocol.
            afterId = page.episodes.nextAfterId
        }

        settingsRepository.setSyncCursor(lastTimestamp)
        // Set this only after every page succeeded. Interrupted repairs therefore retry
        // from the epoch instead of accepting a partially rebuilt episode cache.
        settingsRepository.setEpisodeCacheVersion(CURRENT_EPISODE_CACHE_VERSION)

        if (since == INITIAL_SYNC_CURSOR) {
            logger.i(
                TAG,
                "Episode-cache rebuild complete: received=$syncedEpisodeRows, " +
                    "expected=$expectedEpisodeRows, local=${episodeDao.count()}"
            )
        }
    }

}
package com.podcastclient.data.repository

import com.podcastclient.data.local.dao.ProgressDao
import com.podcastclient.data.local.toDomain
import com.podcastclient.data.local.toEntity
import com.podcastclient.data.local.entity.ProgressEntity
import com.podcastclient.data.remote.api.ProgressApiService
import com.podcastclient.data.remote.dto.SaveProgressRequest
import com.podcastclient.domain.model.Progress
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.util.AppLogger
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.concurrent.ConcurrentHashMap
import kotlinx.coroutines.flow.map
import java.time.OffsetDateTime
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class ProgressRepositoryImpl @Inject constructor(
    private val progressDao: ProgressDao,
    private val api: ProgressApiService,
    private val settingsRepository: SettingsRepository,
    private val logger: AppLogger
) : ProgressRepository {

    private companion object {
        const val TAG = "ProgressRepository"
    }

    // On cold start Room may contain writes from a previous process.
    private val retry = MutableStateFlow(true)
    override val needsRetry = retry.asStateFlow()
    private val retryMutex = Mutex()
    private val uploading = ConcurrentHashMap.newKeySet<ProgressEntity>()

    override suspend fun getProgress(episodeId: Int): Progress? =
        progressDao.getById(episodeId)?.toDomain()

    override fun getProgressFlow(episodeId: Int): Flow<Progress?> =
        progressDao.observeById(episodeId).map { it?.toDomain() }

    override suspend fun saveProgress(
        episodeId: Int,
        currentTime: Double,
        duration: Double,
        completed: Boolean,
        playbackSessionId: String?
    ) {
        val clientUpdatedAt = OffsetDateTime.now().toString()
        // Persist locally first (dirty) so the data survives even if the upload fails.
        val entity = ProgressEntity(
            episodeId = episodeId,
            currentTime = currentTime,
            duration = duration,
            completed = completed,
            lastUpdated = clientUpdatedAt,
            dirty = true
        )
        uploading.add(entity)
        try {
            progressDao.upsert(entity)
            upload(entity, playbackSessionId)
        } catch (e: Exception) {
            retry.value = true
            throw e
        } finally {
            uploading.remove(entity)
        }
    }

    override suspend fun syncUnsyncedProgress() = retryMutex.withLock {
        if (!retry.value) return@withLock
        // Clear first so failures during this pass can request another one.
        retry.value = false
        try {
            for (entry in progressDao.getDirty()) {
                if (entry in uploading) {
                    retry.value = true
                } else if (progressDao.getById(entry.episodeId) == entry) {
                    upload(entry, null)
                }
            }
        } catch (e: Exception) {
            retry.value = true
            throw e
        }
    }

    private suspend fun upload(entry: ProgressEntity, sessionId: String?) {
        try {
            val ack = api.saveProgress(
                SaveProgressRequest(
                    episodeId = entry.episodeId,
                    currentTime = entry.currentTime,
                    duration = entry.duration,
                    clientMutationId = UUID.randomUUID().toString(),
                    clientUpdatedAt = entry.lastUpdated ?: OffsetDateTime.now().toString(),
                    deviceId = settingsRepository.getOrCreateDeviceId(),
                    sessionId = sessionId
                )
            )
            progressDao.reconcileUpload(
                entry,
                ProgressEntity(
                    episodeId = entry.episodeId,
                    currentTime = ack.currentTime,
                    duration = ack.duration,
                    completed = ack.completed,
                    lastUpdated = ack.lastUpdated ?: entry.lastUpdated,
                    dirty = false
                )
            )
        } catch (e: Exception) {
            retry.value = true
            if (e is CancellationException) throw e
            logger.w(TAG, "Failed to upload progress for episode ${entry.episodeId}: ${e.message}")
        }
    }

    override suspend fun fetchProgressFromServer(episodeId: Int): Progress? {
        return runCatching {
            val row = api.getProgress(episodeId) ?: return null
            val entity = row.toEntity(dirty = false)
            progressDao.applyServerProgress(entity)
            progressDao.getById(episodeId)?.toDomain()
        }.onFailure {
            if (it is CancellationException) throw it
            logger.w(TAG, "Failed fetching progress for episode $episodeId: ${it.message}")
        }.getOrNull()
    }

    override suspend fun resetProgress(episodeId: Int) {
        val clientUpdatedAt = OffsetDateTime.now().toString()
        val mutationId = UUID.randomUUID().toString()
        val before = progressDao.getById(episodeId)
        val ack = api.resetProgress(episodeId, clientMutationId = mutationId, clientUpdatedAt = clientUpdatedAt)
        progressDao.reconcileUpload(before, ProgressEntity(
            episodeId, ack.currentTime, ack.duration, ack.completed,
            ack.lastUpdated ?: clientUpdatedAt, dirty = false
        ))
    }

    override suspend fun markAsCompleted(episodeId: Int, duration: Double) {
        saveProgress(
            episodeId = episodeId,
            currentTime = duration,
            duration = duration,
            completed = true,
            playbackSessionId = null
        )
    }

    private fun ProgressEntity.toDomain(): Progress = Progress(
        episodeId = episodeId,
        currentTime = currentTime,
        duration = duration,
        completed = completed,
        lastUpdated = lastUpdated
    )
}
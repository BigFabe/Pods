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
        progressDao.upsert(entity)

        runCatching {
            val deviceId = settingsRepository.getOrCreateDeviceId()
            val ack = api.saveProgress(
                SaveProgressRequest(
                    episodeId = episodeId,
                    currentTime = currentTime,
                    duration = duration,
                    clientMutationId = UUID.randomUUID().toString(),
                    clientUpdatedAt = clientUpdatedAt,
                    deviceId = deviceId,
                    sessionId = playbackSessionId
                )
            )
            // Reconcile with the server's authoritative values.
            progressDao.reconcileUpload(entity,
                ProgressEntity(
                    episodeId = episodeId,
                    currentTime = ack.currentTime,
                    duration = ack.duration,
                    completed = ack.completed,
                    lastUpdated = ack.lastUpdated ?: clientUpdatedAt,
                    dirty = false
                )
            )
        }.onFailure {
            if (it is CancellationException) throw it
            logger.w(TAG, "Failed to upload progress for episode $episodeId: ${it.message}")
        }
    }

    override suspend fun syncUnsyncedProgress() {
        val dirty = progressDao.getDirty()
        if (dirty.isEmpty()) return
        val deviceId = settingsRepository.getOrCreateDeviceId()
        for (entry in dirty) {
            runCatching {
                val ack = api.saveProgress(
                    SaveProgressRequest(
                        episodeId = entry.episodeId,
                        currentTime = entry.currentTime,
                        duration = entry.duration,
                        clientMutationId = UUID.randomUUID().toString(),
                        clientUpdatedAt = entry.lastUpdated ?: OffsetDateTime.now().toString(),
                        deviceId = deviceId,
                        sessionId = null
                    )
                )
                progressDao.reconcileUpload(entry,
                    ProgressEntity(
                        episodeId = entry.episodeId,
                        currentTime = ack.currentTime,
                        duration = ack.duration,
                        completed = ack.completed,
                        lastUpdated = ack.lastUpdated ?: entry.lastUpdated,
                        dirty = false
                    )
                )
            }.onFailure {
                if (it is CancellationException) throw it
                logger.w(TAG, "Failed syncing progress for episode ${entry.episodeId}: ${it.message}")
            }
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
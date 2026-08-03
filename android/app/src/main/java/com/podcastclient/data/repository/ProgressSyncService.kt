package com.podcastclient.data.repository

import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.util.AppLogger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Drives periodic progress upload while the app is in the foreground and an opportunistic
 * immediate upload when playback starts/stops. The actual heavy lifting is delegated to
 * [ProgressRepository.syncUnsyncedProgress].
 */
@Singleton
class ProgressSyncService @Inject constructor(
    private val progressRepository: ProgressRepository,
    private val logger: AppLogger
) {
    private companion object {
        const val TAG = "ProgressSyncService"
        const val FOREGROUND_INTERVAL_MS = 60_000L
        const val PLAYBACK_INTERVAL_MS = 15_000L
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var foregroundJob: Job? = null
    private var playbackJob: Job? = null

    fun start() {
        if (foregroundJob?.isActive == true) return
        foregroundJob = scope.launch {
            logger.d(TAG, "Foreground periodic sync started")
            while (true) {
                runCatching { progressRepository.syncUnsyncedProgress() }
                    .onFailure { logger.w(TAG, "Periodic progress sync failed: ${it.message}") }
                delay(FOREGROUND_INTERVAL_MS)
            }
        }
    }

    fun stop() {
        foregroundJob?.cancel()
        foregroundJob = null
        stopPlaybackSync()
    }

    fun onPlaybackStarted() {
        if (playbackJob?.isActive == true) return
        playbackJob = scope.launch {
            logger.d(TAG, "Playback progress sync started")
            while (true) {
                runCatching { progressRepository.syncUnsyncedProgress() }
                    .onFailure { logger.w(TAG, "Playback progress sync failed: ${it.message}") }
                delay(PLAYBACK_INTERVAL_MS)
            }
        }
    }

    fun onPlaybackStopped() {
        stopPlaybackSync()
        scope.launch {
            runCatching { progressRepository.syncUnsyncedProgress() }
                .onFailure { logger.w(TAG, "Final playback progress sync failed: ${it.message}") }
        }
    }

    private fun stopPlaybackSync() {
        playbackJob?.cancel()
        playbackJob = null
    }

    fun shutdown() {
        scope.cancel()
    }
}
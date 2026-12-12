package com.podcastclient.data.repository

import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.util.AppLogger
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import javax.inject.Inject
import javax.inject.Singleton

/** Normal saves upload immediately. Only failed or interrupted uploads need a retry timer. */
@Singleton
class ProgressSyncService @Inject constructor(
    private val progressRepository: ProgressRepository,
    private val logger: AppLogger
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var foreground = false
    private var playing = false
    private val interval = MutableStateFlow<Long?>(null)

    init {
        scope.launch {
            interval.collectLatest { period ->
                if (period == null) return@collectLatest
                sync()
                while (true) {
                    progressRepository.needsRetry.first { it }
                    delay(period)
                    sync()
                }
            }
        }
    }

    fun start() {
        foreground = true
        updateInterval()
    }

    fun stop() {
        foreground = false
        updateInterval()
    }

    fun onPlaybackStarted() {
        playing = true
        updateInterval()
    }

    fun onPlaybackStopped() {
        if (!playing) return
        playing = false
        updateInterval()
        if (!foreground) scope.launch { sync() }
    }

    private fun updateInterval() {
        interval.value = when {
            playing -> 15_000L
            foreground -> 60_000L
            else -> null
        }
    }

    private suspend fun sync() {
        try {
            progressRepository.syncUnsyncedProgress()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logger.w("ProgressSyncService", "Progress retry failed: ${e.message}")
        }
    }
}

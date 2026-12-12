package com.podcastclient.data.repository

import android.content.Context
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.podcastclient.domain.repository.PodcastRepository
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import com.podcastclient.util.AppLogger
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.first

@HiltWorker
class EpisodeSyncWorker @AssistedInject constructor(
    @Assisted private val context: Context,
    @Assisted workerParams: WorkerParameters,
    private val podcastRepository: PodcastRepository,
    private val syncManager: SyncManager,
    private val settings: SettingsRepository,
    private val logger: AppLogger
) : CoroutineWorker(context, workerParams) {

    companion object {
        const val TAG = "EpisodeSyncWorker"
        const val WORK_NAME = "episodeSync"
        private const val MAX_ATTEMPTS = 5
    }

    override suspend fun doWork(): Result {
        return try {
            if (!settings.setupCompleted.first() || !settings.episodeBackgroundSyncSettings.first().enabled) return Result.success()
            if (!syncManager.shouldSync()) {
                logger.i(TAG, "Skipping episode sync (recent sync already completed)")
                return Result.success()
            }

            logger.i(TAG, "Starting episode sync in background")

            podcastRepository.syncFromServer(forceFullSync = false)

            logger.i(TAG, "Episode sync completed successfully")
            Result.success()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            logger.e(TAG, "Episode sync failed", e)
            if (runAttemptCount + 1 >= MAX_ATTEMPTS) Result.failure() else Result.retry()
        }
    }
}

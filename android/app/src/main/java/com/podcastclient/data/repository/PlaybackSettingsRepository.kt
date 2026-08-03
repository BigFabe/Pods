package com.podcastclient.data.repository

import com.podcastclient.data.remote.api.SettingsApiService
import com.podcastclient.data.remote.dto.UpdatePlaybackRequest
import com.podcastclient.util.AppLogger
import kotlinx.coroutines.flow.first
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class PlaybackSettingsRepository @Inject constructor(
    private val api: SettingsApiService,
    private val settingsRepository: SettingsRepository,
    private val logger: AppLogger
) {
    private companion object {
        const val TAG = "PlaybackSettingsRepository"
    }

    suspend fun getPlaybackSettings(): PlaybackSettings {
        val response = api.getPlayback()
        settingsRepository.cacheCompletionThresholdPercent(response.completionThresholdPercent)
        settingsRepository.cacheDefaultPlaybackRate(response.defaultPlaybackRate)
        return PlaybackSettings(
            completionThresholdPercent = response.completionThresholdPercent,
            defaultPlaybackRate = response.defaultPlaybackRate
        )
    }

    suspend fun updateDefaultPlaybackRate(rate: Float): PlaybackSettings {
        runCatching {
            api.updatePlayback(UpdatePlaybackRequest(defaultPlaybackRate = rate))
        }.onFailure { logger.w(TAG, "Failed to update default playback rate: ${it.message}") }
        settingsRepository.cacheDefaultPlaybackRate(rate)
        return getPlaybackSettings()
    }

    suspend fun getCachedDefaultPlaybackRate(): Float =
        settingsRepository.getDefaultPlaybackRateSync()

    suspend fun getCachedCompletionThresholdPercent(): Int =
        settingsRepository.completionThresholdPercent.first()
}
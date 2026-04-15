package com.podcastclient.di

import android.content.Context
import com.podcastclient.data.repository.ProgressSyncService
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.media.PlaybackController
import com.podcastclient.util.AppLogger
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
object MediaModule {

    @Provides
    @Singleton
    fun providePlaybackController(
        @ApplicationContext context: Context,
        settingsRepository: SettingsRepository,
        progressRepository: ProgressRepository,
        progressSyncService: ProgressSyncService,
        podcastRepository: PodcastRepository,
        logger: AppLogger
    ): PlaybackController {
        return PlaybackController(
            context,
            settingsRepository,
            progressRepository,
            progressSyncService,
            podcastRepository,
            logger
        )
    }
}

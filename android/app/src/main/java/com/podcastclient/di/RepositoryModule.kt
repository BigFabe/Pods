package com.podcastclient.di

import com.podcastclient.data.repository.PodcastRepositoryImpl
import com.podcastclient.data.repository.ProgressRepositoryImpl
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import dagger.Binds
import dagger.Module
import dagger.hilt.InstallIn
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

@Module
@InstallIn(SingletonComponent::class)
abstract class RepositoryModule {

    @Binds
    @Singleton
    abstract fun bindPodcastRepository(impl: PodcastRepositoryImpl): PodcastRepository

    @Binds
    @Singleton
    abstract fun bindProgressRepository(impl: ProgressRepositoryImpl): ProgressRepository
}

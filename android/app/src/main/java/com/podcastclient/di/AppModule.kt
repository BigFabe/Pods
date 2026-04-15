package com.podcastclient.di

import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.preferencesDataStore
import com.podcastclient.data.local.PodcastDatabase
import com.podcastclient.data.local.dao.EpisodeDao
import com.podcastclient.data.local.dao.ListenLaterDao
import com.podcastclient.data.local.dao.PodcastDao
import com.podcastclient.data.local.dao.ProgressDao
import com.podcastclient.data.local.dao.SyncOutboxDao
import dagger.Module
import dagger.Provides
import dagger.hilt.InstallIn
import dagger.hilt.android.qualifiers.ApplicationContext
import dagger.hilt.components.SingletonComponent
import javax.inject.Singleton

private val Context.dataStore: DataStore<Preferences> by preferencesDataStore(name = "settings")

@Module
@InstallIn(SingletonComponent::class)
object AppModule {

    @Provides
    @Singleton
    fun provideDataStore(@ApplicationContext context: Context): DataStore<Preferences> {
        return context.dataStore
    }

    @Provides
    @Singleton
    fun provideDatabase(@ApplicationContext context: Context): PodcastDatabase {
        return PodcastDatabase.getInstance(context)
    }

    @Provides
    fun providePodcastDao(database: PodcastDatabase): PodcastDao = database.podcastDao()

    @Provides
    fun provideEpisodeDao(database: PodcastDatabase): EpisodeDao = database.episodeDao()

    @Provides
    fun provideProgressDao(database: PodcastDatabase): ProgressDao = database.progressDao()

    @Provides
    fun provideListenLaterDao(database: PodcastDatabase): ListenLaterDao = database.listenLaterDao()

    @Provides
    fun provideSyncOutboxDao(database: PodcastDatabase): SyncOutboxDao = database.syncOutboxDao()
}

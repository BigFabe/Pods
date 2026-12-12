package com.podcastclient.data.repository

import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Persists all client-side settings and cached server settings in DataStore.
 *
 * Server-backed settings (language, device name, playback) are intentionally cached here
 * by their respective repositories so the app can render synchronously (and keep working
 * offline) while the canonical values are refreshed from the server in the background.
 */
@Singleton
class SettingsRepository @Inject constructor(
    private val dataStore: DataStore<Preferences>
) {
    companion object {
        private val KEY_SERVER_URL = stringPreferencesKey("server_url")
        private val KEY_SETUP_COMPLETED = booleanPreferencesKey("setup_completed")
        private val KEY_APP_LANGUAGE = stringPreferencesKey("app_language")
        private val KEY_APPEARANCE_MODE = stringPreferencesKey("appearance_mode")
        private val KEY_EPISODE_SYNC_MODE = stringPreferencesKey("episode_sync_mode")
        private val KEY_EPISODE_SYNC_ENABLED = booleanPreferencesKey("episode_sync_enabled")
        private val KEY_EPISODE_SYNC_INTERVAL = intPreferencesKey("episode_sync_interval")
        private val KEY_EPISODE_SYNC_UNMETERED = booleanPreferencesKey("episode_sync_unmetered")
        private val KEY_EPISODE_SYNC_CHARGING = booleanPreferencesKey("episode_sync_charging")
        private val KEY_EPISODE_SYNC_BATTERY_NOT_LOW = booleanPreferencesKey("episode_sync_battery_not_low")
        private val KEY_DEFAULT_PLAYBACK_RATE = stringPreferencesKey("default_playback_rate")
        private val KEY_COMPLETION_THRESHOLD = intPreferencesKey("completion_threshold_percent")
        private val KEY_DEVICE_ID = stringPreferencesKey("device_id")
        private val KEY_SYNC_CURSOR = stringPreferencesKey("sync_cursor")
        private val KEY_EPISODE_CACHE_VERSION = intPreferencesKey("episode_cache_version")
        private val KEY_LAST_PLAYED_EPISODE_ID = intPreferencesKey("last_played_episode_id")
        private val KEY_LAST_PLAYED_POSITION = longPreferencesKey("last_played_position_ms")
        private val KEY_LAST_PLAYED_AUDIO_URL = stringPreferencesKey("last_played_audio_url")
        private val KEY_LAST_PLAYED_TITLE = stringPreferencesKey("last_played_title")
        private val KEY_LAST_PLAYED_PODCAST_TITLE = stringPreferencesKey("last_played_podcast_title")
        private val KEY_LAST_PLAYED_ARTWORK_URL = stringPreferencesKey("last_played_artwork_url")

        private const val DEFAULT_INTERVAL_MINUTES = 60
        private const val DEFAULT_COMPLETION_THRESHOLD = 95
        private const val DEFAULT_PLAYBACK_RATE = 1.0f
    }

    val serverUrl: Flow<String> = dataStore.data.map { it[KEY_SERVER_URL] ?: "" }.distinctUntilChanged()

    val setupCompleted: Flow<Boolean> = dataStore.data.map { it[KEY_SETUP_COMPLETED] ?: false }.distinctUntilChanged()

    val appLanguage: Flow<AppLanguage> = dataStore.data.map {
        AppLanguage.fromCode(it[KEY_APP_LANGUAGE])
    }.distinctUntilChanged()

    val appearanceMode: Flow<AppearanceMode> = dataStore.data.map {
        runCatching { AppearanceMode.valueOf(it[KEY_APPEARANCE_MODE] ?: AppearanceMode.SYSTEM.name) }
            .getOrDefault(AppearanceMode.SYSTEM)
    }.distinctUntilChanged()

    val episodeBackgroundSyncMode: Flow<EpisodeBackgroundSyncMode> = dataStore.data.map {
        runCatching {
            EpisodeBackgroundSyncMode.valueOf(it[KEY_EPISODE_SYNC_MODE] ?: EpisodeBackgroundSyncMode.BATTERY_SAVER.name)
        }.getOrDefault(EpisodeBackgroundSyncMode.BATTERY_SAVER)
    }.distinctUntilChanged()

    val episodeBackgroundSyncSettings: Flow<EpisodeBackgroundSyncSettings> = dataStore.data.map {
        EpisodeBackgroundSyncSettings(
            enabled = it[KEY_EPISODE_SYNC_ENABLED] ?: true,
            intervalMinutes = it[KEY_EPISODE_SYNC_INTERVAL] ?: DEFAULT_INTERVAL_MINUTES,
            unmeteredOnly = it[KEY_EPISODE_SYNC_UNMETERED] ?: false,
            requiresCharging = it[KEY_EPISODE_SYNC_CHARGING] ?: false,
            requiresBatteryNotLow = it[KEY_EPISODE_SYNC_BATTERY_NOT_LOW] ?: true
        )
    }.distinctUntilChanged()

    val defaultPlaybackRate: Flow<Float> = dataStore.data.map {
        it[KEY_DEFAULT_PLAYBACK_RATE]?.toFloatOrNull() ?: DEFAULT_PLAYBACK_RATE
    }.distinctUntilChanged()

    val completionThresholdPercent: Flow<Int> = dataStore.data.map {
        it[KEY_COMPLETION_THRESHOLD] ?: DEFAULT_COMPLETION_THRESHOLD
    }.distinctUntilChanged()

    suspend fun setServerUrl(url: String) {
        dataStore.edit { it[KEY_SERVER_URL] = url.trim() }
    }

    suspend fun setSetupCompleted(completed: Boolean) {
        dataStore.edit { it[KEY_SETUP_COMPLETED] = completed }
    }

    suspend fun setAppearanceMode(mode: AppearanceMode) {
        dataStore.edit { it[KEY_APPEARANCE_MODE] = mode.name }
    }

    suspend fun setEpisodeBackgroundSyncMode(mode: EpisodeBackgroundSyncMode) {
        dataStore.edit { it[KEY_EPISODE_SYNC_MODE] = mode.name }
    }

    suspend fun setEpisodeBackgroundSyncEnabled(enabled: Boolean) {
        dataStore.edit { it[KEY_EPISODE_SYNC_ENABLED] = enabled }
    }

    suspend fun setEpisodeBackgroundSyncIntervalMinutes(intervalMinutes: Int) {
        dataStore.edit { it[KEY_EPISODE_SYNC_INTERVAL] = intervalMinutes }
    }

    suspend fun setEpisodeBackgroundSyncUnmeteredOnly(unmeteredOnly: Boolean) {
        dataStore.edit { it[KEY_EPISODE_SYNC_UNMETERED] = unmeteredOnly }
    }

    suspend fun setEpisodeBackgroundSyncRequiresCharging(requiresCharging: Boolean) {
        dataStore.edit { it[KEY_EPISODE_SYNC_CHARGING] = requiresCharging }
    }

    suspend fun setEpisodeBackgroundSyncRequiresBatteryNotLow(requiresBatteryNotLow: Boolean) {
        dataStore.edit { it[KEY_EPISODE_SYNC_BATTERY_NOT_LOW] = requiresBatteryNotLow }
    }

    /** Cache the server-provided default playback rate so playback can start without a round-trip. */
    suspend fun cacheDefaultPlaybackRate(rate: Float) {
        dataStore.edit { it[KEY_DEFAULT_PLAYBACK_RATE] = rate.toString() }
    }

    /** Cache the server-provided completion threshold percent. */
    suspend fun cacheCompletionThresholdPercent(percent: Int) {
        dataStore.edit { it[KEY_COMPLETION_THRESHOLD] = percent }
    }

    /** Cache the server-provided language. */
    suspend fun cacheAppLanguage(language: AppLanguage) {
        dataStore.edit { it[KEY_APP_LANGUAGE] = language.code }
    }

    suspend fun getAppLanguageSync(): AppLanguage = appLanguage.first()

    suspend fun getDefaultPlaybackRateSync(): Float = defaultPlaybackRate.first()

    suspend fun setLastPlayedEpisode(
        episodeId: Int,
        positionMs: Long,
        audioUrl: String?,
        title: String?,
        podcastTitle: String?,
        artworkUrl: String?
    ) {
        dataStore.edit {
            it[KEY_LAST_PLAYED_EPISODE_ID] = episodeId
            it[KEY_LAST_PLAYED_POSITION] = positionMs
            if (audioUrl == null) it.remove(KEY_LAST_PLAYED_AUDIO_URL) else it[KEY_LAST_PLAYED_AUDIO_URL] = audioUrl
            if (title == null) it.remove(KEY_LAST_PLAYED_TITLE) else it[KEY_LAST_PLAYED_TITLE] = title
            if (podcastTitle == null) it.remove(KEY_LAST_PLAYED_PODCAST_TITLE) else it[KEY_LAST_PLAYED_PODCAST_TITLE] = podcastTitle
            if (artworkUrl == null) it.remove(KEY_LAST_PLAYED_ARTWORK_URL) else it[KEY_LAST_PLAYED_ARTWORK_URL] = artworkUrl
        }
    }

    suspend fun getLastPlayedSnapshotSync(): LastPlayedSnapshot? {
        val prefs = dataStore.data.first()
        val episodeId = prefs[KEY_LAST_PLAYED_EPISODE_ID] ?: return null
        return LastPlayedSnapshot(
            episodeId = episodeId,
            positionMs = prefs[KEY_LAST_PLAYED_POSITION] ?: 0L,
            audioUrl = prefs[KEY_LAST_PLAYED_AUDIO_URL],
            title = prefs[KEY_LAST_PLAYED_TITLE],
            podcastTitle = prefs[KEY_LAST_PLAYED_PODCAST_TITLE],
            artworkUrl = prefs[KEY_LAST_PLAYED_ARTWORK_URL]
        )
    }

    /** Returns the stored device id, creating one on first use so the server can identify this install. */
    suspend fun getOrCreateDeviceId(): String {
        dataStore.data.first()[KEY_DEVICE_ID]?.let { return it }
        val preferences = dataStore.edit {
            if (it[KEY_DEVICE_ID] == null) it[KEY_DEVICE_ID] = "android-" + UUID.randomUUID().toString()
        }
        return checkNotNull(preferences[KEY_DEVICE_ID])
    }

    suspend fun getSyncCursor(): String =
        dataStore.data.first()[KEY_SYNC_CURSOR] ?: "1970-01-01T00:00:00.000Z"

    suspend fun setSyncCursor(cursor: String) {
        dataStore.edit { it[KEY_SYNC_CURSOR] = cursor }
    }

    suspend fun getEpisodeCacheVersion(): Int =
        dataStore.data.first()[KEY_EPISODE_CACHE_VERSION] ?: 0

    suspend fun setEpisodeCacheVersion(version: Int) {
        dataStore.edit { it[KEY_EPISODE_CACHE_VERSION] = version }
    }
}

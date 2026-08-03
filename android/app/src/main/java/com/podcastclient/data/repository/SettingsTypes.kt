package com.podcastclient.data.repository

/** Application UI language. The wire code matches the server's `/api/settings/language` values. */
enum class AppLanguage(val code: String) {
    DE("de"),
    EN("en");

    companion object {
        fun fromCode(code: String?): AppLanguage =
            entries.firstOrNull { it.code.equals(code, ignoreCase = true) } ?: DE
    }
}

/** Dark/light theme preference persisted locally. */
enum class AppearanceMode {
    SYSTEM,
    LIGHT,
    DARK
}

/** Strategy used for background episode refresh. */
enum class EpisodeBackgroundSyncMode {
    BATTERY_SAVER,
    BALANCED,
    MANUAL
}

/** Tunable background episode-sync schedule (mirrors what the UI exposes). */
data class EpisodeBackgroundSyncSettings(
    val enabled: Boolean = true,
    val intervalMinutes: Int = 60,
    val unmeteredOnly: Boolean = false,
    val requiresCharging: Boolean = false,
    val requiresBatteryNotLow: Boolean = false
)

/** Server-side playback settings echoed back from `/api/settings/playback`. */
data class PlaybackSettings(
    val completionThresholdPercent: Int = 95,
    val defaultPlaybackRate: Float = 1.0f
)

/** Server-side device name settings. */
data class DeviceNameSettings(
    val deviceName: String,
    val defaultDeviceName: String,
    val isCustom: Boolean = false
)

/** Server-side language settings. */
data class LanguageSettings(
    val language: AppLanguage = AppLanguage.DE
)

/** Locally persisted snapshot of the most recently played episode for playback resumption. */
data class LastPlayedSnapshot(
    val episodeId: Int,
    val positionMs: Long,
    val audioUrl: String?,
    val title: String?,
    val podcastTitle: String?,
    val artworkUrl: String?
)
package com.podcastclient.ui.screens.settings

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.R
import com.podcastclient.data.repository.AppLanguage
import com.podcastclient.data.repository.AppearanceMode
import com.podcastclient.data.repository.DeviceSettingsRepository
import com.podcastclient.data.repository.EpisodeBackgroundSyncMode
import com.podcastclient.data.repository.EpisodeBackgroundSyncSettings
import com.podcastclient.data.repository.LanguageSettingsRepository
import com.podcastclient.data.repository.PlaybackSettingsRepository
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.util.AppLogger
import com.podcastclient.util.LogEntry
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class SettingsUiState(
    val serverUrl: String = "",
    val appLanguage: AppLanguage = AppLanguage.DE,
    val isSavingAppLanguage: Boolean = false,
    val appLanguageError: String? = null,
    val deviceName: String = "",
    val defaultDeviceName: String = "",
    val isLoadingDeviceName: Boolean = false,
    val isSavingDeviceName: Boolean = false,
    val deviceNameError: String? = null,
    val defaultPlaybackRate: String = "1.0",
    val savedDefaultPlaybackRate: Float = 1.0f,
    val isLoadingPlaybackSettings: Boolean = false,
    val isSavingPlaybackSettings: Boolean = false,
    val playbackSettingsError: String? = null,
    val appearanceMode: AppearanceMode = AppearanceMode.SYSTEM,
    val episodeBackgroundSyncMode: EpisodeBackgroundSyncMode = EpisodeBackgroundSyncMode.BATTERY_SAVER,
    val episodeBackgroundSyncSettings: EpisodeBackgroundSyncSettings = EpisodeBackgroundSyncSettings(),
    val isSyncing: Boolean = false,
    val syncSuccess: Boolean = false,
    val syncError: String? = null,
    val showLogWindow: Boolean = false
)

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val settingsRepository: SettingsRepository,
    private val languageSettingsRepository: LanguageSettingsRepository,
    private val deviceSettingsRepository: DeviceSettingsRepository,
    private val playbackSettingsRepository: PlaybackSettingsRepository,
    private val podcastRepository: PodcastRepository,
    private val progressRepository: ProgressRepository,
    private val appLogger: AppLogger,
    @ApplicationContext private val context: Context
) : ViewModel() {

    private val defaultAndroidDeviceName = context.getString(R.string.settings_android_device_name)
    private val _uiState = MutableStateFlow(
        SettingsUiState(
            deviceName = defaultAndroidDeviceName,
            defaultDeviceName = defaultAndroidDeviceName
        )
    )
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    val logs: StateFlow<List<LogEntry>> = appLogger.logs

    init {
        viewModelScope.launch {
            settingsRepository.serverUrl.collect { url ->
                _uiState.update { it.copy(serverUrl = url) }

                if (url.isBlank()) {
                    _uiState.update {
                        it.copy(
                            deviceName = defaultAndroidDeviceName,
                            defaultDeviceName = defaultAndroidDeviceName,
                            isSavingAppLanguage = false,
                            appLanguageError = null,
                            isLoadingDeviceName = false,
                            deviceNameError = null,
                            isLoadingPlaybackSettings = false,
                            playbackSettingsError = null
                        )
                    }
                } else {
                    loadAppLanguage()
                    loadDeviceName()
                    loadPlaybackSettings()
                }
            }
        }
        viewModelScope.launch {
            settingsRepository.appLanguage.collect { appLanguage ->
                _uiState.update { it.copy(appLanguage = appLanguage) }
            }
        }
        viewModelScope.launch {
            settingsRepository.appearanceMode.collect { appearanceMode ->
                _uiState.update { it.copy(appearanceMode = appearanceMode) }
            }
        }
        viewModelScope.launch {
            settingsRepository.episodeBackgroundSyncMode.collect { mode ->
                _uiState.update { it.copy(episodeBackgroundSyncMode = mode) }
            }
        }
        viewModelScope.launch {
            settingsRepository.episodeBackgroundSyncSettings.collect { settings ->
                _uiState.update { it.copy(episodeBackgroundSyncSettings = settings) }
            }
        }
        viewModelScope.launch {
            val cachedDefaultPlaybackRate = settingsRepository.getDefaultPlaybackRateSync()
            _uiState.update {
                it.copy(
                    defaultPlaybackRate = formatPlaybackRate(cachedDefaultPlaybackRate),
                    savedDefaultPlaybackRate = cachedDefaultPlaybackRate
                )
            }
        }
    }

    fun updateServerUrl(url: String) {
        viewModelScope.launch {
            settingsRepository.setServerUrl(url)
        }
    }

    fun setAppearanceMode(mode: AppearanceMode) {
        viewModelScope.launch {
            settingsRepository.setAppearanceMode(mode)
        }
    }

    fun setEpisodeBackgroundSyncMode(mode: EpisodeBackgroundSyncMode) {
        viewModelScope.launch {
            settingsRepository.setEpisodeBackgroundSyncMode(mode)
        }
    }

    fun setEpisodeBackgroundSyncEnabled(enabled: Boolean) {
        viewModelScope.launch { settingsRepository.setEpisodeBackgroundSyncEnabled(enabled) }
    }

    fun setEpisodeBackgroundSyncIntervalMinutes(intervalMinutes: Int) {
        viewModelScope.launch { settingsRepository.setEpisodeBackgroundSyncIntervalMinutes(intervalMinutes) }
    }

    fun setEpisodeBackgroundSyncUnmeteredOnly(unmeteredOnly: Boolean) {
        viewModelScope.launch { settingsRepository.setEpisodeBackgroundSyncUnmeteredOnly(unmeteredOnly) }
    }

    fun setEpisodeBackgroundSyncRequiresCharging(requiresCharging: Boolean) {
        viewModelScope.launch { settingsRepository.setEpisodeBackgroundSyncRequiresCharging(requiresCharging) }
    }

    fun setEpisodeBackgroundSyncRequiresBatteryNotLow(requiresBatteryNotLow: Boolean) {
        viewModelScope.launch { settingsRepository.setEpisodeBackgroundSyncRequiresBatteryNotLow(requiresBatteryNotLow) }
    }

    fun setAppLanguage(language: AppLanguage) {
        if (_uiState.value.serverUrl.isBlank() || _uiState.value.isSavingAppLanguage) {
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isSavingAppLanguage = true, appLanguageError = null) }
            try {
                val settings = languageSettingsRepository.updateAppLanguage(language)
                _uiState.update {
                    it.copy(
                        appLanguage = settings.language,
                        isSavingAppLanguage = false,
                        appLanguageError = null
                    )
                }
            } catch (e: Exception) {
                appLogger.w("SettingsViewModel", "Failed to update language settings: ${e.message}")
                _uiState.update {
                    it.copy(
                        isSavingAppLanguage = false,
                        appLanguageError = context.getString(R.string.language_save_error)
                    )
                }
            }
        }
    }

    fun updateDeviceNameInput(deviceName: String) {
        _uiState.update {
            it.copy(
                deviceName = deviceName,
                deviceNameError = null
            )
        }
    }

    fun saveDeviceName() {
        viewModelScope.launch {
            persistDeviceName(_uiState.value.deviceName)
        }
    }

    fun updateDefaultPlaybackRateInput(defaultPlaybackRate: String) {
        _uiState.update {
            it.copy(
                defaultPlaybackRate = defaultPlaybackRate,
                playbackSettingsError = null
            )
        }
    }

    fun saveDefaultPlaybackRate() {
        viewModelScope.launch {
            persistDefaultPlaybackRate(_uiState.value.defaultPlaybackRate)
        }
    }

    fun performFullSync() {
        viewModelScope.launch {
            appLogger.i("SettingsViewModel", "=== USER TRIGGERED FULL SYNC ===")
            _uiState.update { it.copy(isSyncing = true, syncSuccess = false, syncError = null) }
            try {
                appLogger.d("SettingsViewModel", "Full sync: Uploading local progress to server first...")
                progressRepository.syncUnsyncedProgress()
                appLogger.d("SettingsViewModel", "Full sync: Starting transactional full sync from server...")
                podcastRepository.syncFromServer(forceFullSync = true)
                appLogger.i("SettingsViewModel", "=== FULL SYNC SUCCESS ===")
                _uiState.update { it.copy(isSyncing = false, syncSuccess = true) }
            } catch (e: Exception) {
                appLogger.e("SettingsViewModel", "=== FULL SYNC FAILED === ${e.message}", e)
                _uiState.update { it.copy(isSyncing = false, syncError = e.message) }
            }
        }
    }

    fun clearSyncStatus() {
        _uiState.update { it.copy(syncSuccess = false, syncError = null) }
    }

    fun toggleLogWindow() {
        _uiState.update { it.copy(showLogWindow = !it.showLogWindow) }
    }

    fun clearLogs() {
        appLogger.clear()
    }

    fun getLogsAsString(): String {
        return logs.value.joinToString("\n") { it.toString() }
    }

    private suspend fun loadDeviceName() {
        _uiState.update {
            it.copy(
                isLoadingDeviceName = true,
                deviceNameError = null
            )
        }

        try {
            val settings = deviceSettingsRepository.getDeviceNameSettings()
            _uiState.update {
                it.copy(
                    deviceName = settings.deviceName,
                    defaultDeviceName = settings.defaultDeviceName,
                    isLoadingDeviceName = false
                )
            }
        } catch (e: Exception) {
            appLogger.w("SettingsViewModel", "Failed to load device name settings: ${e.message}")
            _uiState.update {
                it.copy(
                    isLoadingDeviceName = false,
                    deviceNameError = context.getString(R.string.settings_device_name_load_error)
                )
            }
        }
    }

    private suspend fun persistDeviceName(deviceName: String) {
        _uiState.update {
            it.copy(
                isSavingDeviceName = true,
                deviceNameError = null
            )
        }

        try {
            val settings = deviceSettingsRepository.updateDeviceName(deviceName)
            _uiState.update {
                it.copy(
                    deviceName = settings.deviceName,
                    defaultDeviceName = settings.defaultDeviceName,
                    isSavingDeviceName = false
                )
            }
        } catch (e: Exception) {
            appLogger.w("SettingsViewModel", "Failed to update device name settings: ${e.message}")
            _uiState.update {
                it.copy(
                    isSavingDeviceName = false,
                    deviceNameError = context.getString(R.string.settings_device_name_save_error)
                )
            }
        }
    }

    private suspend fun loadPlaybackSettings() {
        _uiState.update {
            it.copy(
                isLoadingPlaybackSettings = true,
                playbackSettingsError = null
            )
        }

        try {
            val settings = playbackSettingsRepository.getPlaybackSettings()
            _uiState.update {
                it.copy(
                    defaultPlaybackRate = formatPlaybackRate(settings.defaultPlaybackRate),
                    savedDefaultPlaybackRate = settings.defaultPlaybackRate,
                    isLoadingPlaybackSettings = false
                )
            }
        } catch (e: Exception) {
            appLogger.w("SettingsViewModel", "Failed to load playback settings: ${e.message}")
            _uiState.update {
                it.copy(
                    isLoadingPlaybackSettings = false,
                    playbackSettingsError = context.getString(R.string.settings_playback_load_error)
                )
            }
        }
    }

    private suspend fun persistDefaultPlaybackRate(defaultPlaybackRateInput: String) {
        val parsedSpeed = defaultPlaybackRateInput.toFloatOrNull()
        if (parsedSpeed == null) {
            _uiState.update { it.copy(playbackSettingsError = context.getString(R.string.settings_playback_invalid)) }
            return
        }

        if (parsedSpeed < 0.5f || parsedSpeed > 3.0f) {
            _uiState.update { it.copy(playbackSettingsError = context.getString(R.string.settings_playback_range)) }
            return
        }

        _uiState.update {
            it.copy(
                isSavingPlaybackSettings = true,
                playbackSettingsError = null
            )
        }

        try {
            val settings = playbackSettingsRepository.updateDefaultPlaybackRate(parsedSpeed)
            _uiState.update {
                it.copy(
                    defaultPlaybackRate = formatPlaybackRate(settings.defaultPlaybackRate),
                    savedDefaultPlaybackRate = settings.defaultPlaybackRate,
                    isSavingPlaybackSettings = false
                )
            }
        } catch (e: Exception) {
            appLogger.w("SettingsViewModel", "Failed to update playback settings: ${e.message}")
            _uiState.update {
                it.copy(
                    isSavingPlaybackSettings = false,
                    playbackSettingsError = context.getString(R.string.settings_playback_save_error)
                )
            }
        }
    }

    private suspend fun loadAppLanguage() {
        try {
            val settings = languageSettingsRepository.refreshAppLanguage()
            _uiState.update {
                it.copy(
                    appLanguage = settings.language,
                    isSavingAppLanguage = false,
                    appLanguageError = null
                )
            }
        } catch (e: Exception) {
            appLogger.w("SettingsViewModel", "Failed to load language settings: ${e.message}")
            _uiState.update {
                it.copy(
                    isSavingAppLanguage = false,
                    appLanguageError = null
                )
            }
        }
    }

    private fun formatPlaybackRate(playbackRate: Float): String {
        return if (playbackRate % 1f == 0f) {
            playbackRate.toInt().toString()
        } else {
            playbackRate.toString().trimEnd('0').trimEnd('.')
        }
    }
}

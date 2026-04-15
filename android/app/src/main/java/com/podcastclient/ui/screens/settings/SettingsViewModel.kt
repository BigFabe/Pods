package com.podcastclient.ui.screens.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.data.repository.AppearanceMode
import com.podcastclient.data.repository.DeviceSettingsRepository
import com.podcastclient.data.repository.PlaybackSettingsRepository
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.util.AppLogger
import com.podcastclient.util.LogEntry
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

private const val DEFAULT_ANDROID_DEVICE_NAME = "Android App"

data class SettingsUiState(
    val serverUrl: String = "",
    val deviceName: String = DEFAULT_ANDROID_DEVICE_NAME,
    val defaultDeviceName: String = DEFAULT_ANDROID_DEVICE_NAME,
    val isLoadingDeviceName: Boolean = false,
    val isSavingDeviceName: Boolean = false,
    val deviceNameError: String? = null,
    val defaultPlaybackRate: String = "1.0",
    val savedDefaultPlaybackRate: Float = 1.0f,
    val isLoadingPlaybackSettings: Boolean = false,
    val isSavingPlaybackSettings: Boolean = false,
    val playbackSettingsError: String? = null,
    val appearanceMode: AppearanceMode = AppearanceMode.SYSTEM,
    val isSyncing: Boolean = false,
    val syncSuccess: Boolean = false,
    val syncError: String? = null,
    val showLogWindow: Boolean = false
)

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val settingsRepository: SettingsRepository,
    private val deviceSettingsRepository: DeviceSettingsRepository,
    private val playbackSettingsRepository: PlaybackSettingsRepository,
    private val podcastRepository: PodcastRepository,
    private val progressRepository: ProgressRepository,
    private val appLogger: AppLogger
) : ViewModel() {

    private val _uiState = MutableStateFlow(SettingsUiState())
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    val logs: StateFlow<List<LogEntry>> = appLogger.logs

    init {
        viewModelScope.launch {
            settingsRepository.serverUrl.collect { url ->
                _uiState.update { it.copy(serverUrl = url) }

                if (url.isBlank()) {
                    _uiState.update {
                        it.copy(
                            deviceName = DEFAULT_ANDROID_DEVICE_NAME,
                            defaultDeviceName = DEFAULT_ANDROID_DEVICE_NAME,
                            isLoadingDeviceName = false,
                            deviceNameError = null,
                            isLoadingPlaybackSettings = false,
                            playbackSettingsError = null
                        )
                    }
                } else {
                    loadDeviceName()
                    loadPlaybackSettings()
                }
            }
        }
        viewModelScope.launch {
            settingsRepository.appearanceMode.collect { appearanceMode ->
                _uiState.update { it.copy(appearanceMode = appearanceMode) }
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
                    deviceNameError = "Device name could not be loaded."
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
                    deviceNameError = "Device name could not be saved."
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
                    playbackSettingsError = "Default playback speed could not be loaded."
                )
            }
        }
    }

    private suspend fun persistDefaultPlaybackRate(defaultPlaybackRateInput: String) {
        val parsedSpeed = defaultPlaybackRateInput.toFloatOrNull()
        if (parsedSpeed == null) {
            _uiState.update { it.copy(playbackSettingsError = "Please enter a valid playback speed.") }
            return
        }

        if (parsedSpeed < 0.5f || parsedSpeed > 3.0f) {
            _uiState.update { it.copy(playbackSettingsError = "Playback speed must be between 0.5x and 3.0x.") }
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
                    playbackSettingsError = "Default playback speed could not be saved."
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

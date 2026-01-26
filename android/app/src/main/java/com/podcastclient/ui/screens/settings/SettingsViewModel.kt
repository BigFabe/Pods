package com.podcastclient.ui.screens.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class SettingsUiState(
    val serverUrl: String = "",
    val darkMode: Boolean = false,
    val isSyncing: Boolean = false,
    val syncSuccess: Boolean = false,
    val syncError: String? = null
)

@HiltViewModel
class SettingsViewModel @Inject constructor(
    private val settingsRepository: SettingsRepository,
    private val podcastRepository: PodcastRepository,
    private val progressRepository: ProgressRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(SettingsUiState())
    val uiState: StateFlow<SettingsUiState> = _uiState.asStateFlow()

    init {
        viewModelScope.launch {
            settingsRepository.serverUrl.collect { url ->
                _uiState.update { it.copy(serverUrl = url) }
            }
        }
        viewModelScope.launch {
            settingsRepository.darkMode.collect { darkMode ->
                _uiState.update { it.copy(darkMode = darkMode) }
            }
        }
    }

    fun updateServerUrl(url: String) {
        viewModelScope.launch {
            settingsRepository.setServerUrl(url)
        }
    }

    fun toggleDarkMode(enabled: Boolean) {
        viewModelScope.launch {
            settingsRepository.setDarkMode(enabled)
        }
    }

    fun performFullSync() {
        viewModelScope.launch {
            _uiState.update { it.copy(isSyncing = true, syncSuccess = false, syncError = null) }
            try {
                progressRepository.syncUnsyncedProgress()
                podcastRepository.syncFromServer(forceFullSync = true)
                _uiState.update { it.copy(isSyncing = false, syncSuccess = true) }
            } catch (e: Exception) {
                _uiState.update { it.copy(isSyncing = false, syncError = e.message) }
            }
        }
    }

    fun clearSyncStatus() {
        _uiState.update { it.copy(syncSuccess = false, syncError = null) }
    }
}

package com.podcastclient.ui.screens.settings

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.repository.PodcastRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class SetupUiState(
    val serverUrl: String = "",
    val isLoading: Boolean = false,
    val loadingMessage: String? = null,
    val error: String? = null
)

@HiltViewModel
class SetupViewModel @Inject constructor(
    private val settingsRepository: SettingsRepository,
    private val podcastRepository: PodcastRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(SetupUiState())
    val uiState: StateFlow<SetupUiState> = _uiState.asStateFlow()

    fun updateServerUrl(url: String) {
        _uiState.update { it.copy(serverUrl = url, error = null, loadingMessage = null) }
    }

    fun completeSetup(onComplete: () -> Unit) {
        val url = _uiState.value.serverUrl.trim()

        if (url.isBlank()) {
            _uiState.update { it.copy(error = "Please enter a server URL") }
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isLoading = true,
                    loadingMessage = "Connecting to server…",
                    error = null
                )
            }
            try {
                settingsRepository.setServerUrl(url)
                _uiState.update {
                    it.copy(
                        loadingMessage = "Initial sync in progress. This can take a few minutes for large libraries."
                    )
                }
                // Try to sync from server to verify connection
                podcastRepository.syncFromServer()
                settingsRepository.setSetupCompleted(true)
                onComplete()
            } catch (e: Exception) {
                settingsRepository.setSetupCompleted(false)
                _uiState.update {
                    it.copy(
                        error = "Could not connect to server. Please check the URL.",
                        isLoading = false,
                        loadingMessage = null
                    )
                }
            }
        }
    }
}

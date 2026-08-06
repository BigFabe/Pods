package com.podcastclient.ui.screens.settings

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.R
import com.podcastclient.data.repository.LanguageSettingsRepository
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.repository.PodcastRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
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
    private val languageSettingsRepository: LanguageSettingsRepository,
    private val podcastRepository: PodcastRepository,
    @ApplicationContext private val context: Context
) : ViewModel() {

    private val _uiState = MutableStateFlow(SetupUiState())
    val uiState: StateFlow<SetupUiState> = _uiState.asStateFlow()

    fun updateServerUrl(url: String) {
        _uiState.update { it.copy(serverUrl = url, error = null, loadingMessage = null) }
    }

    fun completeSetup(onComplete: () -> Unit) {
        val url = _uiState.value.serverUrl.trim()

        if (url.isBlank()) {
            _uiState.update { it.copy(error = context.getString(R.string.setup_error_missing_url)) }
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isLoading = true,
                    loadingMessage = context.getString(R.string.setup_loading_connecting),
                    error = null
                )
            }
            try {
                settingsRepository.setServerUrl(url)
                _uiState.update {
                    it.copy(
                        loadingMessage = context.getString(R.string.setup_loading_initial_sync)
                    )
                }
                runCatching { languageSettingsRepository.refreshAppLanguage() }
                // A fresh install has no trustworthy local baseline. Fetch a complete
                // snapshot so legacy rows with missing/old change timestamps cannot be
                // skipped by the delta endpoint.
                podcastRepository.syncFromServer(forceFullSync = true)
                settingsRepository.setSetupCompleted(true)
                onComplete()
            } catch (e: Exception) {
                settingsRepository.setSetupCompleted(false)
                _uiState.update {
                    it.copy(
                        error = context.getString(R.string.setup_error_connection_failed),
                        isLoading = false,
                        loadingMessage = null
                    )
                }
            }
        }
    }
}

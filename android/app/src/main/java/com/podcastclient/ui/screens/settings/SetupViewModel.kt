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
    val progressFraction: Float? = null,
    val progressText: String? = null,
    val etaText: String? = null,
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
                        loadingMessage = context.getString(R.string.setup_syncing),
                        progressFraction = 0f
                    )
                }
                runCatching { languageSettingsRepository.refreshAppLanguage() }
                // The repository recognizes the initial cursor and performs a paginated
                // bootstrap instead of loading the entire server snapshot into memory.
                podcastRepository.syncFromServer(forceFullSync = false) { current, total, etaSeconds ->
                    val fraction = if (total > 0) (current.toFloat() / total).coerceIn(0f, 1f) else null
                    val eta = when {
                        etaSeconds == null -> null
                        etaSeconds <= 0 -> "Fast fertig…"
                        etaSeconds >= 60 -> {
                            val m = etaSeconds / 60
                            val s = etaSeconds % 60
                            "Noch ca. ${m}m ${s}s"
                        }
                        else -> "Noch ca. ${etaSeconds}s"
                    }
                    val currentFormatted = java.text.NumberFormat.getIntegerInstance().format(current)
                    val totalFormatted = java.text.NumberFormat.getIntegerInstance().format(total)
                    val progText = if (total > 0) "$currentFormatted von $totalFormatted Folgen" else "$currentFormatted Folgen"

                    _uiState.update {
                        it.copy(
                            progressFraction = fraction,
                            progressText = progText,
                            etaText = eta,
                            loadingMessage = context.getString(R.string.setup_syncing)
                        )
                    }
                }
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

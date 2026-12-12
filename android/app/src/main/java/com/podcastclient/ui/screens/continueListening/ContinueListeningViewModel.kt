package com.podcastclient.ui.screens.continueListening

import com.podcastclient.util.whileObserved
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.repository.PodcastRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class ContinueListeningUiState(
    val episodes: List<Episode> = emptyList(),
    val isLoading: Boolean = true,
    val error: String? = null
)

@HiltViewModel
class ContinueListeningViewModel @Inject constructor(
    private val podcastRepository: PodcastRepository,
    private val progressRepository: com.podcastclient.domain.repository.ProgressRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(ContinueListeningUiState())
    val uiState: StateFlow<ContinueListeningUiState> = _uiState.asStateFlow()

    init {
        loadEpisodes()
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            try {
                progressRepository.syncUnsyncedProgress()
                // Use efficient delta sync on pull-to-refresh
                podcastRepository.syncFromServer(forceFullSync = false)
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message) }
            } finally {
                _uiState.update { it.copy(isLoading = false) }
            }
        }
    }

    private fun loadEpisodes() {
        _uiState.whileObserved(viewModelScope) {
            // This is the dedicated screen; unlike the home preview it must not truncate.
            podcastRepository.getContinueListening(Int.MAX_VALUE)
                .catch { e -> _uiState.update { it.copy(error = e.message, isLoading = false) } }
                .collect { episodes ->
                    _uiState.update { it.copy(episodes = episodes, isLoading = false) }
                }
        }
    }

    fun addToListenLater(episodeId: Int) {
        viewModelScope.launch {
            try {
                podcastRepository.addToListenLater(episodeId)
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message) }
            }
        }
    }

    fun removeFromListenLater(episodeId: Int) {
        viewModelScope.launch {
            try {
                podcastRepository.removeFromListenLater(episodeId)
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message) }
            }
        }
    }

    fun resetProgress(episodeId: Int) {
        viewModelScope.launch {
            try {
                progressRepository.resetProgress(episodeId)
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message) }
            }
        }
    }

    fun markAsDone(episodeId: Int, durationSeconds: Double) {
        viewModelScope.launch {
            try {
                progressRepository.markAsCompleted(episodeId, durationSeconds)
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message) }
            }
        }
    }
}

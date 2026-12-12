package com.podcastclient.ui.screens.completed

import com.podcastclient.util.whileObserved
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.repository.PodcastRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class CompletedUiState(
    val episodes: List<Episode> = emptyList(),
    val isLoading: Boolean = true,
    val error: String? = null
)

@HiltViewModel
class CompletedViewModel @Inject constructor(
    private val podcastRepository: PodcastRepository,
    private val progressRepository: com.podcastclient.domain.repository.ProgressRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(CompletedUiState())
    val uiState: StateFlow<CompletedUiState> = _uiState.asStateFlow()

    init {
        loadEpisodes()
    }

    private fun loadEpisodes() {
        _uiState.whileObserved(viewModelScope) {
            // This is the dedicated screen; unlike previews it must not truncate.
            podcastRepository.getCompleted(Int.MAX_VALUE)
                .catch { e -> _uiState.update { it.copy(error = e.message, isLoading = false) } }
                .collect { episodes ->
                    _uiState.update { it.copy(episodes = episodes, isLoading = false) }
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
}

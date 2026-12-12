package com.podcastclient.ui.screens.podcast

import androidx.lifecycle.SavedStateHandle
import com.podcastclient.util.whileObserved
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.model.Podcast
import com.podcastclient.domain.repository.PodcastRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class PodcastDetailUiState(
    val podcast: Podcast? = null,
    val episodes: List<Episode> = emptyList(),
    val isLoading: Boolean = true,
    val error: String? = null
)

@HiltViewModel
class PodcastDetailViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val podcastRepository: PodcastRepository,
    private val progressRepository: com.podcastclient.domain.repository.ProgressRepository
) : ViewModel() {

    private val podcastId: Int = savedStateHandle.get<Int>("podcastId") ?: 0

    private val _uiState = MutableStateFlow(PodcastDetailUiState())
    val uiState: StateFlow<PodcastDetailUiState> = _uiState.asStateFlow()

    init {
        loadPodcast()
        loadEpisodes()
    }

    private fun loadPodcast() {
        _uiState.whileObserved(viewModelScope) {
            podcastRepository.observePodcast(podcastId)
                .catch { e -> _uiState.update { it.copy(error = e.message) } }
                .collect { podcast ->
                    _uiState.update { it.copy(podcast = podcast) }
                }
        }
    }

    fun setAutoAddListenLater(enabled: Boolean) {
        viewModelScope.launch {
            try {
                podcastRepository.updateAutoAddListenLater(podcastId, enabled)
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message) }
            }
        }
    }

    private fun loadEpisodes() {
        _uiState.whileObserved(viewModelScope) {
            podcastRepository.getEpisodes(podcastId)
                .catch { e -> _uiState.update { it.copy(error = e.message) } }
                .collect { episodes ->
                    _uiState.update { it.copy(episodes = episodes, isLoading = false) }
                }
        }
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            try {
                progressRepository.syncUnsyncedProgress()
                podcastRepository.refreshPodcast(podcastId)
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message) }
            } finally {
                _uiState.update { it.copy(isLoading = false) }
            }
        }
    }

    fun unsubscribe(onComplete: () -> Unit) {
        viewModelScope.launch {
            try {
                podcastRepository.unsubscribe(podcastId)
                onComplete()
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message) }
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

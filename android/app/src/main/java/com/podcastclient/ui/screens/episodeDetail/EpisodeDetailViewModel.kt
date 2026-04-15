package com.podcastclient.ui.screens.episodeDetail

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class EpisodeDetailUiState(
    val episode: Episode? = null,
    val isInListenLater: Boolean = false,
    val isLoading: Boolean = true,
    val error: String? = null
)

@HiltViewModel
class EpisodeDetailViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val repository: PodcastRepository,
    private val progressRepository: ProgressRepository
) : ViewModel() {

    private val episodeId: Int = savedStateHandle.get<Int>("episodeId") ?: 0

    private val _episode = MutableStateFlow<Episode?>(null)
    private val _isLoading = MutableStateFlow(true)
    private val _error = MutableStateFlow<String?>(null)

    val uiState: StateFlow<EpisodeDetailUiState> = combine(
        _episode,
        repository.isInListenLater(episodeId),
        _isLoading,
        _error
    ) { episode, isInListenLater, isLoading, error ->
        EpisodeDetailUiState(
            episode = episode,
            isInListenLater = isInListenLater,
            isLoading = isLoading,
            error = error
        )
    }.stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5000),
        initialValue = EpisodeDetailUiState()
    )

    init {
        loadEpisode()
    }

    private fun loadEpisode() {
        viewModelScope.launch {
            try {
                _isLoading.value = true
                val episode = repository.getEpisode(episodeId)
                _episode.value = episode
                _error.value = null
            } catch (e: Exception) {
                _error.value = e.message
            } finally {
                _isLoading.value = false
            }
        }
    }

    fun toggleListenLater() {
        viewModelScope.launch {
            try {
                if (uiState.value.isInListenLater) {
                    repository.removeFromListenLater(episodeId)
                } else {
                    repository.addToListenLater(episodeId)
                }
            } catch (e: Exception) {
                _error.value = e.message
            }
        }
    }

    fun markAsCompleted() {
        viewModelScope.launch {
            try {
                val episode = _episode.value ?: return@launch
                val duration = episode.duration?.toDouble() ?: return@launch
                progressRepository.markAsCompleted(episodeId, duration)
                // Reload episode to update UI
                loadEpisode()
            } catch (e: Exception) {
                _error.value = e.message
            }
        }
    }
}

package com.podcastclient.ui.screens.addPodcast

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.domain.repository.PodcastRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class AddPodcastUiState(
    val feedUrl: String = "",
    val isLoading: Boolean = false,
    val error: String? = null
)

@HiltViewModel
class AddPodcastViewModel @Inject constructor(
    private val podcastRepository: PodcastRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(AddPodcastUiState())
    val uiState: StateFlow<AddPodcastUiState> = _uiState.asStateFlow()

    fun updateFeedUrl(url: String) {
        _uiState.update { it.copy(feedUrl = url, error = null) }
    }

    fun subscribe(onSuccess: (Int) -> Unit) {
        val url = _uiState.value.feedUrl.trim()

        if (url.isBlank()) {
            _uiState.update { it.copy(error = "Please enter a feed URL") }
            return
        }

        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true, error = null) }
            try {
                val podcast = podcastRepository.subscribe(url)
                onSuccess(podcast.id)
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message ?: "Failed to subscribe", isLoading = false) }
            }
        }
    }
}

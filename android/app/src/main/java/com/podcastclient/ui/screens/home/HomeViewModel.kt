package com.podcastclient.ui.screens.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.data.repository.SyncManager
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.model.Podcast
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HomeUiState(
    val podcasts: List<Podcast> = emptyList(),
    val continueListening: List<Episode> = emptyList(),
    val recentEpisodes: List<Episode> = emptyList(),
    val isLoading: Boolean = true,
    val error: String? = null
)

@HiltViewModel
class HomeViewModel @Inject constructor(
    private val podcastRepository: PodcastRepository,
    private val progressRepository: ProgressRepository,
    private val syncManager: SyncManager
) : ViewModel() {

    private val _uiState = MutableStateFlow(HomeUiState())
    val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

    init {
        loadData()
        // Sync in background without blocking UI - show cached data immediately
        syncInBackground()
    }

    private fun syncInBackground() {
        viewModelScope.launch {
            // Don't check shouldSync - always sync on start but don't block UI
            try {
                // Sync any pending local progress to server
                progressRepository.syncUnsyncedProgress()
                // Sync data from server in background
                podcastRepository.syncFromServer()
                syncManager.markSynced()
            } catch (e: Exception) {
                // Ignore sync errors on start - offline mode
            }
        }
    }

    private fun loadData() {
        viewModelScope.launch {
            podcastRepository.getPodcasts()
                .catch { e -> _uiState.update { it.copy(error = e.message) } }
                .collect { podcasts ->
                    _uiState.update { it.copy(podcasts = podcasts, isLoading = false) }
                }
        }

        viewModelScope.launch {
            podcastRepository.getContinueListening()
                .catch { /* ignore */ }
                .collect { episodes ->
                    _uiState.update { it.copy(continueListening = episodes) }
                }
        }

        viewModelScope.launch {
            podcastRepository.getRecentEpisodes(10)
                .catch { /* ignore */ }
                .collect { episodes ->
                    _uiState.update { it.copy(recentEpisodes = episodes) }
                }
        }
    }

    fun refresh() {
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            try {
                // Sync unsynced progress to server first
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

    fun addToListenLater(episodeId: Int) {
        viewModelScope.launch {
            try {
                podcastRepository.addToListenLater(episodeId)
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
}

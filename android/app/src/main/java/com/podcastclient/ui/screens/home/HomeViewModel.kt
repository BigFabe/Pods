package com.podcastclient.ui.screens.home

import com.podcastclient.util.whileObserved
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.data.repository.SyncManager
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.model.Podcast
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.util.AppLogger
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import javax.inject.Inject

data class HomeUiState(
    val podcasts: List<Podcast> = emptyList(),
    val isLoading: Boolean = true,
    val error: String? = null
)

data class HomeEpisodes(
    val continueListening: List<Episode> = emptyList(),
    val listenLater: List<Episode> = emptyList(),
    val recentEpisodes: List<Episode> = emptyList(),
    val isRecentEpisodesLoading: Boolean = true
)

@HiltViewModel
class HomeViewModel @Inject constructor(
    private val podcastRepository: PodcastRepository,
    private val progressRepository: ProgressRepository,
    private val syncManager: SyncManager,
    private val logger: AppLogger
) : ViewModel() {

    private companion object {
        const val TAG = "HomeViewModel"
    }

    private val _uiState = MutableStateFlow(HomeUiState())
    val uiState: StateFlow<HomeUiState> = _uiState.asStateFlow()

    private val _episodes = MutableStateFlow(HomeEpisodes())
    val episodes = _episodes.asStateFlow()

    init {
        logger.i(TAG, "HomeViewModel initialized, loading cached data and starting background sync")
        loadData()
        // Sync in background without blocking UI - show cached data immediately
        syncInBackground()
    }

    private fun syncInBackground() {
        viewModelScope.launch {
            try {
                logger.d(TAG, "Background sync: Syncing local progress to server...")
                // Sync any pending local progress to server
                progressRepository.syncUnsyncedProgress()

                if (!syncManager.shouldSync()) {
                    logger.d(TAG, "Background sync: Skipped (recent sync already completed)")
                    return@launch
                }

                logger.d(TAG, "Background sync: Starting server sync...")
                // Sync data from server in background
                podcastRepository.syncFromServer(forceFullSync = false)
                logger.i(TAG, "Background sync: Complete")
            } catch (e: Exception) {
                logger.w(TAG, "Background sync failed (offline mode): ${e.message}")
            }
        }
    }

    private fun loadData() {
        _uiState.whileObserved(viewModelScope) {
            podcastRepository.getPodcasts()
                .catch { e ->
                    logger.e(TAG, "Failed to load podcasts: ${e.message}")
                    _uiState.update { it.copy(error = e.message, isLoading = false) }
                }
                .collect { podcasts ->
                    _uiState.update { it.copy(podcasts = podcasts, isLoading = false) }
                }
        }

        _episodes.whileObserved(viewModelScope) {
            podcastRepository.getContinueListening()
                .catch { e -> logger.e(TAG, "Failed to load continue listening: ${e.message}") }
                .collect { episodes ->
                    _episodes.update { it.copy(continueListening = episodes) }
                }
        }

        _episodes.whileObserved(viewModelScope) {
            podcastRepository.getListenLater(2)
                .catch { e -> logger.e(TAG, "Failed to load listen later: ${e.message}") }
                .collect { episodes -> _episodes.update { it.copy(listenLater = episodes) } }
        }

        _episodes.whileObserved(viewModelScope) {
            podcastRepository.getRecentEpisodes(14)
                .catch { e ->
                    logger.e(TAG, "Failed to load recent episodes: ${e.message}")
                    _episodes.update { it.copy(isRecentEpisodesLoading = false) }
                }
                .collect { episodes ->
                    _episodes.update {
                        it.copy(
                            recentEpisodes = episodes,
                            isRecentEpisodesLoading = false
                        )
                    }
                }
        }
    }

    fun dismissError() {
        _uiState.update { it.copy(error = null) }
    }

    fun refresh() {
        logger.i(TAG, "Manual refresh triggered by user")
        viewModelScope.launch {
            _uiState.update { it.copy(isLoading = true) }
            try {
                // Sync unsynced progress to server first
                progressRepository.syncUnsyncedProgress()
                // Use efficient delta sync on pull-to-refresh
                podcastRepository.syncFromServer(forceFullSync = false)
                logger.i(TAG, "Manual refresh complete")
            } catch (e: Exception) {
                logger.e(TAG, "Manual refresh failed: ${e.message}")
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

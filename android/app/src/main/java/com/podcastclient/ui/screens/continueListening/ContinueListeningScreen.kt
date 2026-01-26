package com.podcastclient.ui.screens.continueListening

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.podcastclient.domain.model.Episode
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.EpisodeItem
import com.podcastclient.ui.components.MiniPlayer

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ContinueListeningScreen(
    onBackClick: () -> Unit,
    onEpisodeClick: (Int) -> Unit,
    onMiniPlayerClick: () -> Unit,
    viewModel: ContinueListeningViewModel = hiltViewModel(),
    playbackController: PlaybackController
) {
    val uiState by viewModel.uiState.collectAsState()
    val playbackState by playbackController.playbackState.collectAsState()
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()

    Scaffold(
        modifier = Modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            LargeTopAppBar(
                title = { Text("Continue Listening") },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = "Back")
                    }
                },
                scrollBehavior = scrollBehavior
            )
        },
        bottomBar = {
            if (playbackState.currentEpisode != null) {
                MiniPlayer(
                    playbackState = playbackState,
                    onPlayPauseClick = { playbackController.togglePlayPause() },
                    onClick = onMiniPlayerClick
                )
            }
        }
    ) { paddingValues ->
        PullToRefreshBox(
            isRefreshing = uiState.isLoading,
            onRefresh = { viewModel.refresh() },
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
        ) {
            if (uiState.episodes.isEmpty() && !uiState.isLoading) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = "No episodes in progress",
                        style = MaterialTheme.typography.bodyLarge
                    )
                }
            } else {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(
                        bottom = if (playbackState.currentEpisode != null) 80.dp else 16.dp,
                        start = 16.dp,
                        end = 16.dp
                    ),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(uiState.episodes) { episode ->
                        EpisodeItem(
                            episode = episode,
                            isPlaying = playbackState.currentEpisode?.id == episode.id && playbackState.isPlaying,
                            onPlayClick = {
                                if (playbackState.currentEpisode?.id == episode.id) {
                                    playbackController.togglePlayPause()
                                } else {
                                    playbackController.playEpisode(
                                        episode,
                                        (episode.currentTime?.times(1000))?.toLong() ?: 0L
                                    )
                                }
                            },
                            onItemClick = {
                                onEpisodeClick(episode.id)
                            },
                            onAddToListenLater = { viewModel.addToListenLater(episode.id) },
                            onShowDescription = {
                                onEpisodeClick(episode.id)
                            },
                            onResetProgress = { viewModel.resetProgress(episode.id) }
                        )
                    }
                }
            }
        }
    }
}

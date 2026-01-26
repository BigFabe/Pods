package com.podcastclient.ui.screens.completed

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.podcastclient.domain.model.Episode
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.EpisodeListItem
import com.podcastclient.ui.components.MiniPlayer

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CompletedScreen(
    onBackClick: () -> Unit,
    onEpisodeClick: (Int) -> Unit,
    onMiniPlayerClick: () -> Unit,
    viewModel: CompletedViewModel = hiltViewModel(),
    playbackController: PlaybackController
) {
    val uiState by viewModel.uiState.collectAsState()
    val playbackState by playbackController.playbackState.collectAsState()
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()

    Scaffold(
        modifier = Modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            LargeTopAppBar(
                title = { Text("Fertig gehört") },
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
        if (uiState.isLoading) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
        } else if (uiState.episodes.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues),
                contentAlignment = Alignment.Center
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "Keine fertig gehörten Episoden",
                        style = MaterialTheme.typography.titleMedium
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = "Episoden, die du zu Ende gehört hast, erscheinen hier",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        } else {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    top = paddingValues.calculateTopPadding(),
                    bottom = if (playbackState.currentEpisode != null) 80.dp else 16.dp
                )
            ) {
                items(uiState.episodes, key = { it.id }) { episode ->
                    EpisodeListItem(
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
                        onShowDescription = {
                            onEpisodeClick(episode.id)
                        },
                        onResetProgress = { viewModel.resetProgress(episode.id) }
                    )
                    HorizontalDivider(modifier = Modifier.padding(horizontal = 16.dp))
                }
            }
        }
    }
}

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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.podcastclient.R
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.EpisodeItem
import com.podcastclient.ui.components.PlaybackMiniPlayerBar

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
    val currentEpisode by playbackController.currentEpisode.collectAsState()
    val isPlaying by playbackController.isPlaying.collectAsState()
    val hasActiveEpisode = currentEpisode != null
    val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()

    Scaffold(
        topBar = {
            LargeTopAppBar(
                title = { Text(stringResource(R.string.continue_listening_title)) },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.common_back))
                    }
                },
                scrollBehavior = scrollBehavior
            )
        },
        bottomBar = {
            PlaybackMiniPlayerBar(
                playbackController = playbackController,
                onMiniPlayerClick = onMiniPlayerClick
            )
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
                        text = stringResource(R.string.continue_listening_empty),
                        style = MaterialTheme.typography.bodyLarge
                    )
                }
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxSize()
                        .nestedScroll(scrollBehavior.nestedScrollConnection),
                    contentPadding = PaddingValues(
                        bottom = if (hasActiveEpisode) 80.dp else 16.dp,
                        start = 16.dp,
                        end = 16.dp
                    ),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    items(uiState.episodes, key = { it.id }) { episode ->
                        EpisodeItem(
                            episode = episode,
                            isPlaying = currentEpisode?.id == episode.id && isPlaying,
                            onPlayClick = {
                                if (currentEpisode?.id == episode.id) {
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
                            onRemoveFromListenLater = { viewModel.removeFromListenLater(episode.id) },
                            onMarkAsDone = {
                                viewModel.markAsDone(
                                    episode.id,
                                    episode.duration?.toDouble() ?: episode.currentTime ?: 0.0
                                )
                            },
                            onResetProgress = { viewModel.resetProgress(episode.id) }
                        )
                    }
                }
            }
        }
    }
}

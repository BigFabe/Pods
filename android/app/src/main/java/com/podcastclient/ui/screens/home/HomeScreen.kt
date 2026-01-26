package com.podcastclient.ui.screens.home

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add


import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Settings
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
import com.podcastclient.ui.components.PodcastGridItem

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    onPodcastClick: (Int) -> Unit,
    onAddPodcastClick: () -> Unit,
    onRecentsClick: () -> Unit,
    onContinueListeningClick: () -> Unit,
    onListenLaterClick: () -> Unit,
    onCompletedClick: () -> Unit,
    onSettingsClick: () -> Unit,
    onEpisodeClick: (Int) -> Unit,
    onMiniPlayerClick: () -> Unit,
    viewModel: HomeViewModel = hiltViewModel(),
    playbackController: PlaybackController
) {
    val uiState by viewModel.uiState.collectAsState()
    val playbackState by playbackController.playbackState.collectAsState()
    val scrollBehavior = TopAppBarDefaults.pinnedScrollBehavior()

    Scaffold(
        modifier = Modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            LargeTopAppBar(
                title = { Text("Podcasts") },
                actions = {
                    IconButton(onClick = onCompletedClick) {
                        Icon(Icons.Default.CheckCircle, contentDescription = "Completed Episodes")
                    }

                    IconButton(onClick = onListenLaterClick) {
                        Icon(Icons.Default.Schedule, contentDescription = "Listen Later")
                    }

                    IconButton(onClick = onSettingsClick) {
                        Icon(Icons.Default.Settings, contentDescription = "Settings")
                    }
                },
                scrollBehavior = scrollBehavior
            )
        },
        floatingActionButton = {
            FloatingActionButton(
                onClick = onAddPodcastClick,
                modifier = Modifier.padding(bottom = if (playbackState.currentEpisode != null) 72.dp else 0.dp)
            ) {
                Icon(Icons.Default.Add, contentDescription = "Add Podcast")
            }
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
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(bottom = 80.dp)
            ) {
                // Continue Listening Section
            if (uiState.continueListening.isNotEmpty()) {
                item {
                    SectionHeader(
                        title = "Continue Listening",
                        onSeeAllClick = onContinueListeningClick
                    )
                }
                item {
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        items(uiState.continueListening) { episode ->
                            EpisodeItem(
                                episode = episode,
                                isPlaying = playbackState.currentEpisode?.id == episode.id && playbackState.isPlaying,
                                onPlayClick = {
                                    if (playbackState.currentEpisode?.id == episode.id) {
                                        playbackController.togglePlayPause()
                                    } else {
                                        playbackController.playEpisode(
                                            episode,
                                            ((episode.currentTime ?: 0.0) * 1000).toLong()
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
                                onResetProgress = { viewModel.resetProgress(episode.id) },
                                modifier = Modifier.width(300.dp)
                            )
                        }
                    }
                }
            }

            // Recent Episodes Section
            if (uiState.recentEpisodes.isNotEmpty()) {
                item {
                    SectionHeader(
                        title = "Recent Episodes",
                        onSeeAllClick = onRecentsClick
                    )
                }
                item {
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        items(uiState.recentEpisodes) { episode ->
                            EpisodeItem(
                                episode = episode,
                                isPlaying = playbackState.currentEpisode?.id == episode.id && playbackState.isPlaying,
                                onPlayClick = {
                                    if (playbackState.currentEpisode?.id == episode.id) {
                                        playbackController.togglePlayPause()
                                    } else {
                                        playbackController.playEpisode(
                                            episode,
                                            ((episode.currentTime ?: 0.0) * 1000).toLong()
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
                                onResetProgress = { viewModel.resetProgress(episode.id) },
                                modifier = Modifier.width(300.dp)
                            )
                        }
                    }
                }
            }

            // Your Podcasts Section
            item {
                SectionHeader(
                    title = "Your Podcasts",
                    onSeeAllClick = null
                )
            }

            if (uiState.podcasts.isEmpty() && !uiState.isLoading) {
                item {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(32.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                text = "No podcasts yet",
                                style = MaterialTheme.typography.titleMedium
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = "Tap + to add your first podcast",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            } else {
                // Podcast grid items - chunked into rows of 3 for proper lazy loading
                val podcastRows = uiState.podcasts.chunked(3)
                items(podcastRows) { rowPodcasts ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 8.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        rowPodcasts.forEach { podcast ->
                            Box(
                                modifier = Modifier.weight(1f)
                            ) {
                                PodcastGridItem(
                                    podcast = podcast,
                                    onClick = { onPodcastClick(podcast.id) },
                                    modifier = Modifier.padding(4.dp)
                                )
                            }
                        }
                        // Fill empty slots in last row
                        repeat(3 - rowPodcasts.size) {
                            Spacer(modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
            }
        }
    }
}

@Composable
private fun SectionHeader(
    title: String,
    onSeeAllClick: (() -> Unit)?
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium
        )
        if (onSeeAllClick != null) {
            TextButton(onClick = onSeeAllClick) {
                Text("See all")
            }
        }
    }
}

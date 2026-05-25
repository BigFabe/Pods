package com.podcastclient.ui.screens.home

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.background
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import com.podcastclient.R
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.EpisodeItem
import com.podcastclient.ui.components.PlaybackMiniPlayerBar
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
    val currentEpisode by playbackController.currentEpisode.collectAsState()
    val isPlaying by playbackController.isPlaying.collectAsState()
    val hasActiveEpisode = currentEpisode != null
    val scrollBehavior = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    val podcastRows = remember(uiState.podcasts) { uiState.podcasts.chunked(3) }

    Scaffold(
        topBar = {
            LargeTopAppBar(
                title = { Text(stringResource(R.string.home_title)) },
                actions = {
                    IconButton(onClick = onCompletedClick) {
                        Icon(Icons.Default.CheckCircle, contentDescription = stringResource(R.string.home_completed_episodes))
                    }

                    IconButton(onClick = onListenLaterClick) {
                        Icon(Icons.Default.Schedule, contentDescription = stringResource(R.string.home_listen_later))
                    }

                    IconButton(onClick = onSettingsClick) {
                        Icon(Icons.Default.Settings, contentDescription = stringResource(R.string.settings_title))
                    }
                },
                scrollBehavior = scrollBehavior
            )
        },
        floatingActionButton = {
            FloatingActionButton(
                onClick = onAddPodcastClick,
                modifier = Modifier.padding(bottom = if (hasActiveEpisode) 72.dp else 0.dp)
            ) {
                Icon(Icons.Default.Add, contentDescription = stringResource(R.string.home_add_podcast))
            }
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
            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .nestedScroll(scrollBehavior.nestedScrollConnection),
                contentPadding = PaddingValues(bottom = 80.dp)
            ) {
                // Continue Listening Section
            if (uiState.continueListening.isNotEmpty()) {
                item {
                    SectionHeader(
                        title = stringResource(R.string.home_continue_listening),
                        onSeeAllClick = onContinueListeningClick
                    )
                }
                item {
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        items(uiState.continueListening, key = { it.id }) { episode ->
                            EpisodeItem(
                                episode = episode,
                                isPlaying = currentEpisode?.id == episode.id && isPlaying,
                                onPlayClick = {
                                    if (currentEpisode?.id == episode.id) {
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
                                onRemoveFromListenLater = { viewModel.removeFromListenLater(episode.id) },
                                onMarkAsDone = {
                                    viewModel.markAsDone(
                                        episode.id,
                                        episode.duration?.toDouble() ?: episode.currentTime ?: 0.0
                                    )
                                },
                                onResetProgress = { viewModel.resetProgress(episode.id) },
                                modifier = Modifier.width(300.dp)
                            )
                        }
                    }
                }
            }

            // Recent Episodes Section
            if (uiState.isRecentEpisodesLoading || uiState.recentEpisodes.isNotEmpty()) {
                item {
                    SectionHeader(
                        title = stringResource(R.string.home_recent_episodes),
                        onSeeAllClick = if (uiState.recentEpisodes.isNotEmpty()) onRecentsClick else null
                    )
                }
                item {
                    if (uiState.isRecentEpisodesLoading && uiState.recentEpisodes.isEmpty()) {
                        RecentEpisodesPlaceholderRow()
                    } else {
                        LazyRow(
                            contentPadding = PaddingValues(horizontal = 16.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp)
                        ) {
                            items(uiState.recentEpisodes, key = { it.id }) { episode ->
                                EpisodeItem(
                                    episode = episode,
                                    isPlaying = currentEpisode?.id == episode.id && isPlaying,
                                    onPlayClick = {
                                        if (currentEpisode?.id == episode.id) {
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
                                    onRemoveFromListenLater = { viewModel.removeFromListenLater(episode.id) },
                                    onMarkAsDone = {
                                        viewModel.markAsDone(
                                            episode.id,
                                            episode.duration?.toDouble() ?: episode.currentTime ?: 0.0
                                        )
                                    },
                                    onResetProgress = { viewModel.resetProgress(episode.id) },
                                    modifier = Modifier.width(300.dp)
                                )
                            }
                        }
                    }
                }
            }

            // Listen Later Section
            if (uiState.listenLater.isNotEmpty()) {
                item {
                    SectionHeader(
                        title = stringResource(R.string.home_listen_later),
                        onSeeAllClick = onListenLaterClick
                    )
                }
                item {
                    LazyRow(
                        contentPadding = PaddingValues(horizontal = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        items(uiState.listenLater, key = { it.id }) { episode ->
                            EpisodeItem(
                                episode = episode,
                                isPlaying = currentEpisode?.id == episode.id && isPlaying,
                                onPlayClick = {
                                    if (currentEpisode?.id == episode.id) {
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
                                onRemoveFromListenLater = { viewModel.removeFromListenLater(episode.id) },
                                onMarkAsDone = {
                                    viewModel.markAsDone(
                                        episode.id,
                                        episode.duration?.toDouble() ?: episode.currentTime ?: 0.0
                                    )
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
                    title = stringResource(R.string.home_your_podcasts),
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
                                text = stringResource(R.string.home_no_podcasts),
                                style = MaterialTheme.typography.titleMedium
                            )
                            Spacer(modifier = Modifier.height(8.dp))
                            Text(
                                text = stringResource(R.string.home_add_first_podcast),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            } else {
                // Podcast grid items - chunked into rows of 3 for proper lazy loading
                itemsIndexed(
                    items = podcastRows,
                    key = { _, rowPodcasts -> rowPodcasts.first().id }
                ) { _, rowPodcasts ->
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
private fun RecentEpisodesPlaceholderRow() {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        items(3) {
            EpisodeItemPlaceholder(modifier = Modifier.width(300.dp))
        }
    }
}

@Composable
private fun EpisodeItemPlaceholder(
    modifier: Modifier = Modifier
) {
    val placeholderColor = MaterialTheme.colorScheme.surfaceVariant

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            verticalAlignment = Alignment.Top
        ) {
            Box(
                modifier = Modifier
                    .size(60.dp)
                    .clip(MaterialTheme.shapes.small)
                    .background(placeholderColor)
            )

            Spacer(modifier = Modifier.width(12.dp))

            Column(modifier = Modifier.weight(1f)) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(0.9f)
                        .height(16.dp)
                        .clip(MaterialTheme.shapes.small)
                        .background(placeholderColor)
                )
                Spacer(modifier = Modifier.height(8.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth(0.55f)
                        .height(12.dp)
                        .clip(MaterialTheme.shapes.small)
                        .background(placeholderColor)
                )
                Spacer(modifier = Modifier.height(12.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth(0.4f)
                        .height(10.dp)
                        .clip(MaterialTheme.shapes.small)
                        .background(placeholderColor)
                )
                Spacer(modifier = Modifier.height(8.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(2.dp)
                        .clip(MaterialTheme.shapes.small)
                        .background(placeholderColor)
                )
            }

            Spacer(modifier = Modifier.width(12.dp))

            Box(
                modifier = Modifier
                    .size(40.dp)
                    .clip(MaterialTheme.shapes.small)
                    .background(placeholderColor)
            )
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
                Text(stringResource(R.string.home_see_all))
            }
        }
    }
}

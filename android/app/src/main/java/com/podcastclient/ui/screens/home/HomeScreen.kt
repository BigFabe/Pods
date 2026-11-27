package com.podcastclient.ui.screens.home

import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.systemGestureExclusion
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.PlaylistPlay
import androidx.compose.material.icons.filled.Add


import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Podcasts
import androidx.compose.material.icons.filled.Schedule
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.EpisodeItem
import com.podcastclient.ui.components.PlaybackMiniPlayerBar
import com.podcastclient.ui.components.PodcastGridItem
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(
    onPodcastClick: (Int) -> Unit,
    onAddPodcastClick: () -> Unit,
    onPodcastsClick: () -> Unit,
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
    val scrollBehavior = TopAppBarDefaults.enterAlwaysScrollBehavior()
    val podcastRows = remember(uiState.podcasts) { uiState.podcasts.chunked(3) }
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    fun navigateFromDrawer(action: () -> Unit) {
        scope.launch {
            drawerState.close()
            action()
        }
    }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(drawerContainerColor = MaterialTheme.colorScheme.surface) {
                LazyColumn {
                    item {
                        Text(
                            text = stringResource(R.string.app_name),
                            style = MaterialTheme.typography.titleLarge,
                            modifier = Modifier.padding(horizontal = 24.dp, vertical = 20.dp)
                        )
                    }
                    item {
                        DrawerItem(
                            selected = true,
                            icon = { Icon(Icons.Default.Home, contentDescription = null) },
                            label = stringResource(R.string.drawer_home),
                            onClick = { scope.launch { drawerState.close() } }
                        )
                    }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.Default.History, contentDescription = null) },
                            label = stringResource(R.string.recents_title),
                            onClick = { navigateFromDrawer(onRecentsClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.AutoMirrored.Filled.PlaylistPlay, contentDescription = null) },
                            label = stringResource(R.string.home_continue_listening),
                            onClick = { navigateFromDrawer(onContinueListeningClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.Default.Schedule, contentDescription = null) },
                            label = stringResource(R.string.home_listen_later),
                            onClick = { navigateFromDrawer(onListenLaterClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.Default.CheckCircle, contentDescription = null) },
                            label = stringResource(R.string.home_completed_episodes),
                            onClick = { navigateFromDrawer(onCompletedClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.Default.Podcasts, contentDescription = null) },
                            label = stringResource(R.string.home_your_podcasts),
                            onClick = { navigateFromDrawer(onPodcastsClick) }
                        )
                    }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.Default.Settings, contentDescription = null) },
                            label = stringResource(R.string.settings_title),
                            onClick = { navigateFromDrawer(onSettingsClick) }
                        )
                    }
                    item { HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp)) }
                    items(uiState.podcasts, key = { it.id }) { podcast ->
                        DrawerPodcastItem(
                            title = podcast.title,
                            imageUrl = podcast.imageUrl,
                            onClick = { navigateFromDrawer { onPodcastClick(podcast.id) } }
                        )
                    }
                    item { HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp)) }
                    item {
                        DrawerItem(
                            icon = { Icon(Icons.Default.Add, contentDescription = null) },
                            label = stringResource(R.string.home_add_podcast),
                            onClick = { navigateFromDrawer(onAddPodcastClick) }
                        )
                    }
                }
            }
        }
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            Scaffold(
            topBar = {
                TopAppBar(
                    title = { Text(stringResource(R.string.home_title)) },
                    navigationIcon = {
                        IconButton(onClick = { scope.launch { drawerState.open() } }) {
                            Icon(Icons.Default.Menu, contentDescription = null)
                        }
                    },
                    actions = {
                        IconButton(onClick = onAddPodcastClick) {
                            Icon(Icons.Default.Add, contentDescription = stringResource(R.string.home_add_podcast))
                        }
                    },
                    scrollBehavior = scrollBehavior
                )
            },
            floatingActionButton = {
                FloatingActionButton(
                    onClick = onAddPodcastClick,
                    modifier = Modifier.padding(bottom = if (hasActiveEpisode) 80.dp else 16.dp),
                    containerColor = MaterialTheme.colorScheme.primary,
                    contentColor = MaterialTheme.colorScheme.onPrimary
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
                contentPadding = PaddingValues(bottom = 16.dp)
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
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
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
                                onResetProgress = { viewModel.resetProgress(episode.id) }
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
                            horizontalArrangement = Arrangement.spacedBy(8.dp)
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
                                    onResetProgress = { viewModel.resetProgress(episode.id) }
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
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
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
                                onResetProgress = { viewModel.resetProgress(episode.id) }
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
                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        rowPodcasts.forEach { podcast ->
                            Box(
                                modifier = Modifier.weight(1f)
                            ) {
                                PodcastGridItem(
                                    podcast = podcast,
                                    onClick = { onPodcastClick(podcast.id) },
                                    modifier = Modifier.padding(2.dp)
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

            if (drawerState.isClosed) {
                Box(
                    modifier = Modifier
                        .fillMaxHeight()
                        .width(36.dp)
                        .align(Alignment.CenterStart)
                        .systemGestureExclusion()
                        .pointerInput(Unit) {
                            var totalDrag = 0f
                            detectHorizontalDragGestures(
                                onDragStart = { totalDrag = 0f },
                                onHorizontalDrag = { change, dragAmount ->
                                    totalDrag += dragAmount
                                    if (totalDrag > 10f) {
                                        change.consume()
                                        scope.launch { drawerState.open() }
                                    }
                                }
                            )
                        }
                )
            }
        }
    }
}

@Composable
private fun DrawerPodcastItem(
    title: String,
    imageUrl: String?,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(horizontal = 24.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        AsyncImage(
            model = imageUrl,
            contentDescription = title,
            modifier = Modifier
                .size(36.dp)
                .clip(RoundedCornerShape(6.dp))
                .background(MaterialTheme.colorScheme.surfaceVariant),
            contentScale = ContentScale.Crop
        )
        Spacer(modifier = Modifier.width(16.dp))
        Text(
            text = title,
            style = MaterialTheme.typography.bodyMedium,
            maxLines = 1,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun DrawerItem(
    icon: @Composable () -> Unit,
    label: String,
    onClick: () -> Unit,
    selected: Boolean = false
) {
    NavigationDrawerItem(
        selected = selected,
        icon = icon,
        label = { Text(label) },
        onClick = onClick,
        modifier = Modifier.padding(horizontal = 12.dp, vertical = 2.dp)
    )
}

@Composable
private fun RecentEpisodesPlaceholderRow() {
    LazyRow(
        contentPadding = PaddingValues(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        items(3) {
            EpisodeItemPlaceholder(modifier = Modifier.width(136.dp))
        }
    }
}

@Composable
private fun EpisodeItemPlaceholder(
    modifier: Modifier = Modifier
) {
    val placeholderColor = MaterialTheme.colorScheme.surfaceVariant

    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(12.dp),
        color = MaterialTheme.colorScheme.surfaceContainer
    ) {
        Column {
            Box(
                modifier = Modifier
                    .size(128.dp)
                    .background(placeholderColor)
            )
            Column(modifier = Modifier.padding(4.dp)) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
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
            .padding(start = 16.dp, end = 8.dp, top = 18.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurface
        )
        if (onSeeAllClick != null) {
            TextButton(onClick = onSeeAllClick) {
                Text(stringResource(R.string.home_see_all))
            }
        }
    }
}

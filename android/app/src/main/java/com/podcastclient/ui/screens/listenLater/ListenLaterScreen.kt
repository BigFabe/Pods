package com.podcastclient.ui.screens.listenLater

import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import com.podcastclient.R
import com.podcastclient.domain.model.Episode
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.AppNavigationDrawer
import com.podcastclient.ui.components.EpisodeListItem
import com.podcastclient.ui.components.MainDrawerDestination
import com.podcastclient.ui.components.PlaybackMiniPlayerBar
import com.podcastclient.ui.components.SearchTopAppBar
import com.podcastclient.ui.components.searchScore
import com.podcastclient.ui.components.rememberSearchResults
import com.podcastclient.ui.screens.home.HomeViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ListenLaterScreen(
    onHomeClick: () -> Unit,
    onPodcastsClick: () -> Unit,
    onRecentsClick: () -> Unit,
    onContinueListeningClick: () -> Unit,
    onListenLaterClick: () -> Unit,
    onCompletedClick: () -> Unit,
    onPodcastClick: (Int) -> Unit,
    onAddPodcastClick: () -> Unit,
    onSettingsClick: () -> Unit,
    onEpisodeClick: (Int) -> Unit,
    onMiniPlayerClick: () -> Unit,
    viewModel: ListenLaterViewModel = hiltViewModel(),
    drawerViewModel: HomeViewModel = hiltViewModel(),
    playbackController: PlaybackController
) {
    val uiState by viewModel.uiState.collectAsStateWithLifecycle()
    val drawerUiState by drawerViewModel.uiState.collectAsStateWithLifecycle()
    val currentEpisode by playbackController.currentEpisode.collectAsStateWithLifecycle()
    val isPlaying by playbackController.isPlaying.collectAsStateWithLifecycle()
    var searchActive by rememberSaveable { mutableStateOf(false) }
    var searchQuery by rememberSaveable { mutableStateOf("") }
    val filteredEpisodes = rememberSearchResults(uiState.episodes, searchQuery) { item, query -> item.searchScore(query) }
    val listState = rememberLazyListState()
    val scrollBehavior = TopAppBarDefaults.enterAlwaysScrollBehavior()

    LaunchedEffect(searchActive, searchQuery) {
        if (searchActive) {
            listState.scrollToItem(0)
        }
    }

    AppNavigationDrawer(
        listState = listState,
        selectedDestination = MainDrawerDestination.ListenLater,
        podcasts = drawerUiState.podcasts,
        onHomeClick = onHomeClick,
        onPodcastsClick = onPodcastsClick,
        onRecentsClick = onRecentsClick,
        onContinueListeningClick = onContinueListeningClick,
        onListenLaterClick = onListenLaterClick,
        onCompletedClick = onCompletedClick,
        onPodcastClick = onPodcastClick,
        onAddPodcastClick = onAddPodcastClick,
        onSettingsClick = onSettingsClick
    ) { openDrawer ->
        Scaffold(
            topBar = {
                SearchTopAppBar(
                    title = stringResource(R.string.listen_later_title),
                    searchActive = searchActive,
                    query = searchQuery,
                    onQueryChange = { searchQuery = it },
                    onSearchClick = { searchActive = true },
                    onCloseSearch = {
                        searchQuery = ""
                        searchActive = false
                    },
                    navigationIcon = {
                        IconButton(onClick = openDrawer) {
                            Icon(Icons.Default.Menu, contentDescription = stringResource(R.string.nav_menu))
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
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = stringResource(R.string.listen_later_empty_title),
                            style = MaterialTheme.typography.titleMedium
                        )
                        Spacer(modifier = Modifier.height(8.dp))
                        Text(
                            text = stringResource(R.string.listen_later_empty_copy),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                }
            } else if (filteredEpisodes.isEmpty()) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = stringResource(R.string.common_no_search_results),
                        style = MaterialTheme.typography.bodyLarge
                    )
                }
            } else {
                LazyColumn(
                    state = listState,
                    modifier = Modifier
                        .fillMaxSize()
                        .nestedScroll(scrollBehavior.nestedScrollConnection),
                    contentPadding = PaddingValues(
                        bottom = 16.dp
                    )
                ) {
                    items(filteredEpisodes, key = { it.id }) { episode ->
                        SwipeableEpisodeItem(
                            episode = episode,
                            isPlaying = currentEpisode?.id == episode.id && isPlaying,
                            onPlayClick = {
                                if (currentEpisode?.id == episode.id) {
                                    playbackController.togglePlayPause()
                                } else {
                                    playbackController.playEpisode(episode)
                                }
                            },
                            onItemClick = { onEpisodeClick(episode.id) },
                            onRemove = { viewModel.removeFromListenLater(episode.id) },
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
}

@Composable
private fun SwipeableEpisodeItem(
    episode: Episode,
    isPlaying: Boolean,
    onPlayClick: () -> Unit,
    onItemClick: () -> Unit,
    onRemove: () -> Unit,
    onMarkAsDone: () -> Unit,
    onResetProgress: () -> Unit
) {
    var showRemoveDialog by remember { mutableStateOf(false) }

    if (showRemoveDialog) {
        AlertDialog(
            onDismissRequest = { showRemoveDialog = false },
            title = { Text(stringResource(R.string.listen_later_remove_title)) },
            text = { Text(stringResource(R.string.listen_later_remove_message, episode.title)) },
            confirmButton = {
                TextButton(
                    onClick = {
                        showRemoveDialog = false
                        onRemove()
                    }
                ) {
                    Text(stringResource(R.string.common_remove))
                }
            },
            dismissButton = {
                TextButton(onClick = { showRemoveDialog = false }) {
                    Text(stringResource(R.string.common_cancel))
                }
            }
        )
    }

    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(modifier = Modifier.weight(1f)) {
            EpisodeListItem(
                episode = episode,
                isPlaying = isPlaying,
                onPlayClick = onPlayClick,
                onItemClick = onItemClick,
                onMarkAsDone = onMarkAsDone,
                onResetProgress = onResetProgress
            )
        }
        IconButton(onClick = { showRemoveDialog = true }) {
            Icon(
                imageVector = Icons.Default.Delete,
                contentDescription = stringResource(R.string.common_remove),
                tint = MaterialTheme.colorScheme.error
            )
        }
    }
}

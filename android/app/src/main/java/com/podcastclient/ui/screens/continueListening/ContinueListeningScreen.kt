package com.podcastclient.ui.screens.continueListening

import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Menu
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
fun ContinueListeningScreen(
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
    viewModel: ContinueListeningViewModel = hiltViewModel(),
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
        selectedDestination = MainDrawerDestination.ContinueListening,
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
                    title = stringResource(R.string.continue_listening_title),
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
                    Text(
                        text = stringResource(R.string.continue_listening_empty),
                        style = MaterialTheme.typography.bodyLarge
                    )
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
                        EpisodeListItem(
                            episode = episode,
                            isPlaying = currentEpisode?.id == episode.id && isPlaying,
                            onPlayClick = {
                                if (currentEpisode?.id == episode.id) {
                                    playbackController.togglePlayPause()
                                } else {
                                    playbackController.playEpisode(episode)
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
}

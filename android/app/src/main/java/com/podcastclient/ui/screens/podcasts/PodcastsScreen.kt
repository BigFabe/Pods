package com.podcastclient.ui.screens.podcasts

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import com.podcastclient.R
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.AppNavigationDrawer
import com.podcastclient.ui.components.MainDrawerDestination
import com.podcastclient.ui.components.PlaybackMiniPlayerBar
import com.podcastclient.ui.components.PodcastGridItem
import com.podcastclient.ui.components.SearchTopAppBar
import com.podcastclient.ui.components.searchScore
import com.podcastclient.ui.screens.home.HomeViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PodcastsScreen(
    onHomeClick: () -> Unit,
    onPodcastsClick: () -> Unit,
    onRecentsClick: () -> Unit,
    onContinueListeningClick: () -> Unit,
    onListenLaterClick: () -> Unit,
    onCompletedClick: () -> Unit,
    onPodcastClick: (Int) -> Unit,
    onAddPodcastClick: () -> Unit,
    onSettingsClick: () -> Unit,
    onMiniPlayerClick: () -> Unit,
    viewModel: HomeViewModel = hiltViewModel(),
    playbackController: PlaybackController
) {
    val uiState by viewModel.uiState.collectAsState()
    val currentEpisode by playbackController.currentEpisode.collectAsState()
    val hasActiveEpisode = currentEpisode != null
    var searchActive by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    val filteredPodcasts = remember(uiState.podcasts, searchQuery) {
        if (searchQuery.isBlank()) {
            uiState.podcasts
        } else {
            uiState.podcasts
                .mapNotNull { podcast -> podcast.searchScore(searchQuery)?.let { it to podcast } }
                .sortedBy { it.first }
                .map { it.second }
        }
    }
    val podcastRows = remember(filteredPodcasts) { filteredPodcasts.chunked(3) }
    val listState = rememberLazyListState()
    val scrollBehavior = TopAppBarDefaults.enterAlwaysScrollBehavior()

    LaunchedEffect(searchActive, searchQuery) {
        if (searchActive) {
            listState.scrollToItem(0)
        }
    }

    AppNavigationDrawer(
        selectedDestination = MainDrawerDestination.Podcasts,
        podcasts = uiState.podcasts,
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
                    title = stringResource(R.string.home_your_podcasts),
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
                if (uiState.podcasts.isEmpty() && !uiState.isLoading) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = stringResource(R.string.home_no_podcasts),
                            style = MaterialTheme.typography.titleMedium
                        )
                    }
                } else if (filteredPodcasts.isEmpty()) {
                    Box(
                        modifier = Modifier.fillMaxSize(),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = stringResource(R.string.common_no_search_results),
                            style = MaterialTheme.typography.titleMedium
                        )
                    }
                } else {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier
                            .fillMaxSize()
                            .nestedScroll(scrollBehavior.nestedScrollConnection),
                        contentPadding = PaddingValues(start = 8.dp, end = 8.dp, bottom = 16.dp)
                    ) {
                        itemsIndexed(
                            items = podcastRows,
                            key = { _, rowPodcasts -> rowPodcasts.first().id }
                        ) { _, rowPodcasts ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                rowPodcasts.forEach { podcast ->
                                    Box(modifier = Modifier.weight(1f)) {
                                        PodcastGridItem(
                                            podcast = podcast,
                                            onClick = { onPodcastClick(podcast.id) },
                                            modifier = Modifier.padding(2.dp)
                                        )
                                    }
                                }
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
}

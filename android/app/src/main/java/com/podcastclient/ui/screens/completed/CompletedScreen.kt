package com.podcastclient.ui.screens.completed

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.hilt.lifecycle.viewmodel.compose.hiltViewModel
import com.podcastclient.R
import com.podcastclient.media.PlaybackController
import com.podcastclient.ui.components.EpisodeListItem
import com.podcastclient.ui.components.PlaybackMiniPlayerBar
import com.podcastclient.ui.components.SearchTopAppBar
import com.podcastclient.ui.components.searchScore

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
    val currentEpisode by playbackController.currentEpisode.collectAsState()
    val isPlaying by playbackController.isPlaying.collectAsState()
    val hasActiveEpisode = currentEpisode != null
    var searchActive by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    val filteredEpisodes = remember(uiState.episodes, searchQuery) {
        if (searchQuery.isBlank()) {
            uiState.episodes
        } else {
            uiState.episodes
                .mapNotNull { episode -> episode.searchScore(searchQuery)?.let { it to episode } }
                .sortedBy { it.first }
                .map { it.second }
        }
    }
    val listState = rememberLazyListState()
    val scrollBehavior = TopAppBarDefaults.enterAlwaysScrollBehavior()

    LaunchedEffect(searchActive, searchQuery) {
        if (searchActive) {
            listState.scrollToItem(0)
        }
    }

    Scaffold(
        modifier = Modifier.nestedScroll(scrollBehavior.nestedScrollConnection),
        topBar = {
            SearchTopAppBar(
                title = stringResource(R.string.completed_title),
                searchActive = searchActive,
                query = searchQuery,
                onQueryChange = { searchQuery = it },
                onSearchClick = { searchActive = true },
                onCloseSearch = {
                    searchQuery = ""
                    searchActive = false
                },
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
                        text = stringResource(R.string.completed_empty_title),
                        style = MaterialTheme.typography.titleMedium
                    )
                    Spacer(modifier = Modifier.height(8.dp))
                    Text(
                        text = stringResource(R.string.completed_empty_copy),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        } else if (filteredEpisodes.isEmpty()) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(paddingValues),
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
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(
                    top = paddingValues.calculateTopPadding(),
                    bottom = if (hasActiveEpisode) 80.dp else 16.dp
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
                                playbackController.playEpisode(
                                    episode,
                                    (episode.currentTime?.times(1000))?.toLong() ?: 0L
                                )
                            }
                        },
                        onItemClick = {
                            onEpisodeClick(episode.id)
                        },
                        onMarkAsDone = null,
                        onResetProgress = { viewModel.resetProgress(episode.id) }
                    )
                }
            }
        }
    }
}

package com.podcastclient.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Modifier
import com.podcastclient.media.PlaybackController

@Composable
fun PlaybackMiniPlayerBar(
    playbackController: PlaybackController,
    onMiniPlayerClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val playbackState by playbackController.playbackState.collectAsState()
    if (playbackState.currentEpisode != null) {
        MiniPlayer(
            playbackState = playbackState,
            onPlayPauseClick = { playbackController.togglePlayPause() },
            onClick = onMiniPlayerClick,
            modifier = modifier
        )
    }
}

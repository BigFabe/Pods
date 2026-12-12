package com.podcastclient.ui.components

import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import com.podcastclient.media.PlaybackController

@Composable
fun PlaybackMiniPlayerBar(
    playbackController: PlaybackController,
    onMiniPlayerClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val playbackState by playbackController.playbackState.collectAsStateWithLifecycle()
    val pending by playbackController.pending.collectAsStateWithLifecycle()
    if (pending != null) {
        LinearProgressIndicator(modifier.fillMaxWidth())
    } else if (playbackState.currentEpisode != null) {
        MiniPlayer(
            playbackState = playbackState,
            onRewind = { playbackController.seekBackward() },
            onPlayPauseClick = { playbackController.togglePlayPause() },
            onClick = onMiniPlayerClick,
            modifier = modifier
        )
    }
}

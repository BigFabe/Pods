package com.podcastclient.ui.components

import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.podcastclient.media.PlaybackController
import com.podcastclient.media.PlaybackState

@Composable
fun PlaybackMiniPlayerBar(
    playbackController: PlaybackController,
    onMiniPlayerClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val playbackState by playbackController.playbackState.collectAsStateWithLifecycle()
    val pending by playbackController.pending.collectAsStateWithLifecycle()
    val state = pending?.let { PlaybackState(currentEpisode = it) } ?: playbackState
    AnimatedContent(
        targetState = state,
        modifier = modifier.fillMaxWidth(),
        contentKey = { it.currentEpisode?.id },
        transitionSpec = {
            when {
                initialState.currentEpisode == null ->
                    (slideInVertically(tween(280)) { it } + fadeIn(tween(180))) togetherWith ExitTransition.None
                targetState.currentEpisode == null ->
                    EnterTransition.None togetherWith slideOutVertically(tween(220)) { it }
                else -> fadeIn(tween(220)) togetherWith fadeOut(tween(160))
            }.using(SizeTransform { _, _ -> tween(260) })
        },
        contentAlignment = Alignment.BottomCenter,
        label = "MiniPlayer"
    ) { visibleState ->
        MiniPlayer(
            playbackState = visibleState,
            loading = pending != null,
            onRewind = { playbackController.seekBackward() },
            onPlayPauseClick = { playbackController.togglePlayPause() },
            onClick = onMiniPlayerClick
        )
    }
}

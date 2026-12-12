package com.podcastclient.ui.components

import com.podcastclient.ui.theme.pressableClickable
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.material.icons.filled.Replay10
import androidx.compose.material3.FilledIconButton
import androidx.compose.runtime.remember
import androidx.compose.foundation.interaction.MutableInteractionSource
import com.podcastclient.ui.theme.pressScale
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.media.PlaybackState

@Composable
fun MiniPlayer(
    playbackState: PlaybackState,
    loading: Boolean,
    onRewind: () -> Unit,
    onPlayPauseClick: () -> Unit,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    val episode = playbackState.currentEpisode ?: return

    Surface(
        modifier = modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .height(60.dp)
            .pressableClickable(enabled = !loading, pressedScale = 0.99f, onClick = onClick),
        color = MaterialTheme.colorScheme.surfaceContainer,
        tonalElevation = 0.dp,
        shadowElevation = 1.dp
    ) {
        Column {
            Row(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                AsyncImage(
                    model = episode.displayImageUrl,
                    contentDescription = null,
                    modifier = Modifier
                        .padding(start = 12.dp)
                        .size(42.dp)
                        .clip(RoundedCornerShape(10.dp))
                        .background(MaterialTheme.colorScheme.surfaceVariant),
                    contentScale = ContentScale.Crop
                )

                Column(
                    modifier = Modifier
                        .weight(1f)
                        .padding(start = 10.dp, end = 4.dp)
                ) {
                    Text(
                        text = episode.title,
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                    Text(
                        text = when {
                            playbackState.failed -> stringResource(R.string.playback_failed)
                            loading || playbackState.playbackState == androidx.media3.common.Player.STATE_BUFFERING ->
                                stringResource(R.string.loading_audio)
                            else -> episode.podcastTitle.orEmpty()
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }

                val rewindPress = remember { MutableInteractionSource() }
                IconButton(
                    enabled = !loading, onClick = onRewind,
                    interactionSource = rewindPress, modifier = Modifier.pressScale(rewindPress, 0.94f)
                ) {
                    Icon(Icons.Default.Replay10, stringResource(R.string.player_rewind_10))
                }
                val playPauseSource = remember { MutableInteractionSource() }
                FilledIconButton(
                    enabled = !loading,
                    onClick = onPlayPauseClick,
                    interactionSource = playPauseSource,
                    modifier = Modifier.padding(end = 10.dp).pressScale(playPauseSource, 0.95f).size(48.dp)
                ) {
                    PlayPauseIcon(
                        playing = playbackState.isPlaying,
                        contentDescription = stringResource(if (playbackState.isPlaying) R.string.common_pause else R.string.common_play),
                        tint = MaterialTheme.colorScheme.onPrimary,
                        modifier = Modifier.size(28.dp)
                    )
                }
            }

            if (loading) {
                LinearProgressIndicator(Modifier.fillMaxWidth().height(3.dp))
            } else {
                PlaybackProgress(playbackState.progress, Modifier.fillMaxWidth().height(3.dp))
            }
        }
    }
}

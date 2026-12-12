package com.podcastclient.ui.components

import androidx.compose.animation.*
import androidx.compose.animation.core.tween
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics

@Composable
internal fun PlayPauseIcon(
    playing: Boolean,
    contentDescription: String?,
    modifier: Modifier = Modifier,
    tint: Color = LocalContentColor.current
) {
    AnimatedContent(
        targetState = playing,
        modifier = Modifier.semantics {
            if (contentDescription != null) this.contentDescription = contentDescription
        },
        transitionSpec = {
            (scaleIn(tween(180), initialScale = 0.55f) + fadeIn(tween(150))) togetherWith
                (scaleOut(tween(120), targetScale = 0.55f) + fadeOut(tween(100)))
        },
        label = "PlayPause"
    ) { active ->
        Icon(if (active) Icons.Default.Pause else Icons.Default.PlayArrow, null, modifier = modifier, tint = tint)
    }
}

package com.podcastclient.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.progressSemantics
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip

/** A continuous timeline, including at the first and last second. */
@Composable
internal fun PlaybackProgress(fraction: Float, modifier: Modifier) {
    val progress = fraction.coerceIn(0f, 1f)
    val color = MaterialTheme.colorScheme.primary
    Box(modifier.progressSemantics(progress).clip(CircleShape).background(color.copy(alpha = 0.18f))) {
        Box(Modifier.fillMaxHeight().fillMaxWidth(progress).background(color, CircleShape))
    }
}

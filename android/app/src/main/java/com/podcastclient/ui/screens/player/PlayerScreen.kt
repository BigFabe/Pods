package com.podcastclient.ui.screens.player

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.EpisodeChapter
import com.podcastclient.media.PlaybackController
import com.podcastclient.media.PlaybackState
import java.util.Locale
import kotlinx.coroutines.delay
import kotlin.math.abs

private const val MIN_PLAYBACK_SPEED = 0.5f
private const val MAX_PLAYBACK_SPEED = 3.0f
private val PLAYBACK_SPEED_PRESETS = listOf(0.5f, 0.75f, 1.0f, 1.25f, 1.5f, 1.75f, 2.0f, 2.5f, 3.0f)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PlayerScreen(
    onBackClick: () -> Unit,
    onPodcastClick: (Int) -> Unit,
    playbackController: PlaybackController
) {
    val playbackState by playbackController.playbackState.collectAsState()
    var showChapterSheet by remember { mutableStateOf(false) }
    var showSpeedSheet by remember { mutableStateOf(false) }
    var showEpisodeDescription by remember { mutableStateOf(false) }
    val screenWidth = LocalConfiguration.current.screenWidthDp.dp
    val albumArtSize = (screenWidth - 48.dp).coerceIn(260.dp, 360.dp)
    val chapterButtonMaxWidth = ((screenWidth / 2f) - 24.dp).coerceIn(120.dp, 280.dp)

    LaunchedEffect(playbackState.currentEpisode?.id) {
        showEpisodeDescription = false
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.player_title)) },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.common_back))
                    }
                }
            )
        }
    ) { paddingValues ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Spacer(modifier = Modifier.height(20.dp))

            EpisodeFlipCard(
                imageUrl = playbackState.currentEpisode?.displayImageUrl,
                description = playbackState.currentEpisode?.description,
                size = albumArtSize,
                showDescription = showEpisodeDescription,
                onToggle = { showEpisodeDescription = !showEpisodeDescription }
            )

            Spacer(modifier = Modifier.height(32.dp))

            // Episode Title
            Text(
                text = playbackState.currentEpisode?.title ?: stringResource(R.string.player_empty),
                style = MaterialTheme.typography.titleLarge,
                textAlign = TextAlign.Center,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )

            Spacer(modifier = Modifier.height(8.dp))

            // Podcast Title
            Box(
                modifier = Modifier.fillMaxWidth(),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = playbackState.currentEpisode?.podcastTitle ?: "",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.primary,
                    textAlign = TextAlign.Center,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .clickable(enabled = playbackState.currentEpisode != null) {
                            playbackState.currentEpisode?.podcastId?.let(onPodcastClick)
                        }
                )
            }

            Spacer(modifier = Modifier.weight(1f))

            val chapters = playbackState.currentEpisode?.chapters.orEmpty()
            val currentChapter = getCurrentChapter(
                chapters = chapters,
                positionMs = playbackState.currentPositionMs
            )

            if (chapters.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = currentChapter?.title ?: "-",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.primary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        textAlign = TextAlign.End,
                        modifier = Modifier
                            .widthIn(max = chapterButtonMaxWidth)
                            .clip(RoundedCornerShape(8.dp))
                            .clickable { showChapterSheet = true }
                            .padding(horizontal = 2.dp, vertical = 2.dp)
                    )

                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = "•",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(modifier = Modifier.width(8.dp))

                    Text(
                        text = formatPlaybackSpeed(playbackState.playbackSpeed),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.primary,
                        maxLines = 1,
                        modifier = Modifier
                            .clip(RoundedCornerShape(8.dp))
                            .clickable { showSpeedSheet = true }
                            .padding(horizontal = 2.dp, vertical = 2.dp)
                    )
                }
            } else {
                Box(
                    modifier = Modifier.fillMaxWidth(),
                    contentAlignment = Alignment.Center
                ) {
                    TextButton(
                        onClick = { showSpeedSheet = true },
                        contentPadding = PaddingValues(horizontal = 8.dp, vertical = 0.dp)
                    ) {
                        Text(
                            text = formatPlaybackSpeed(playbackState.playbackSpeed),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.primary,
                            maxLines = 1
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))

            // Progress Slider
            ProgressSlider(
                playbackState = playbackState,
                chapters = chapters,
                onSeek = { playbackController.seekTo(it) }
            )

            Spacer(modifier = Modifier.height(24.dp))

            // Playback Controls
            PlaybackControls(
                isPlaying = playbackState.isPlaying,
                hasChapters = playbackState.currentEpisode?.chapters?.isNotEmpty() == true,
                onPlayPause = { playbackController.togglePlayPause() },
                onPreviousChapter = { playbackController.seekToPreviousChapter() },
                onSeekBackward = { playbackController.seekBackward() },
                onSeekForward = { playbackController.seekForward() },
                onNextChapter = { playbackController.seekToNextChapter() }
            )

            Spacer(modifier = Modifier.height(10.dp))
        }

        if (showChapterSheet && playbackState.currentEpisode?.chapters?.isNotEmpty() == true) {
            ChapterPickerSheet(
                chapters = playbackState.currentEpisode?.chapters.orEmpty(),
                currentPositionMs = playbackState.currentPositionMs,
                onDismiss = { showChapterSheet = false },
                onChapterSelected = { chapter ->
                    playbackController.seekTo(chapter.startTimeMs)
                    showChapterSheet = false
                }
            )
        }

        if (showSpeedSheet) {
            PlaybackSpeedSheet(
                currentSpeed = playbackState.playbackSpeed,
                onDismiss = { showSpeedSheet = false },
                onSpeedSelected = { speed ->
                    playbackController.setPlaybackSpeed(speed)
                    showSpeedSheet = false
                }
            )
        }
    }
}

@Composable
private fun EpisodeFlipCard(
    imageUrl: String?,
    description: String?,
    size: Dp,
    showDescription: Boolean,
    onToggle: () -> Unit
) {
    val rotationY by animateFloatAsState(
        targetValue = if (showDescription) 180f else 0f,
        animationSpec = tween(durationMillis = 480, easing = FastOutSlowInEasing),
        label = "episodeFlip"
    )
    val density = LocalDensity.current
    val shape = RoundedCornerShape(16.dp)

    Box(
        modifier = Modifier
            .size(size)
            .clip(shape)
            .clickable(onClick = onToggle)
            .graphicsLayer {
                this.rotationY = rotationY
                cameraDistance = 18f * density.density
            }
    ) {
        if (rotationY <= 90f) {
            AsyncImage(
                model = imageUrl,
                contentDescription = null,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop
            )
        } else {
            Surface(
                modifier = Modifier
                    .fillMaxSize()
                    .graphicsLayer { this.rotationY = 180f },
                color = MaterialTheme.colorScheme.surfaceVariant,
                contentColor = MaterialTheme.colorScheme.onSurface,
                shape = shape
            ) {
                val emptyText = stringResource(R.string.common_no_description_available)
                val text = remember(description, emptyText) { formatEpisodeDescription(description, emptyText) }
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(16.dp)
                ) {
                    Text(
                        text = text,
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 16,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }
}

@Composable
@OptIn(ExperimentalMaterial3Api::class)
private fun ProgressSlider(
    playbackState: PlaybackState,
    chapters: List<EpisodeChapter>,
    onSeek: (Long) -> Unit
) {
    var sliderPosition by remember { mutableFloatStateOf(0f) }
    var isUserDragging by remember { mutableStateOf(false) }

    val displayPosition = if (isUserDragging) {
        sliderPosition
    } else {
        playbackState.currentPositionMs.toFloat()
    }

    Column {
        Slider(
            value = displayPosition,
            onValueChange = {
                isUserDragging = true
                sliderPosition = it
            },
            onValueChangeFinished = {
                onSeek(sliderPosition.toLong())
                isUserDragging = false
            },
            valueRange = 0f..playbackState.durationMs.toFloat().coerceAtLeast(1f),
            modifier = Modifier.fillMaxWidth(),
            track = { sliderState ->
                ChapterSliderTrack(
                    sliderState = sliderState,
                    durationMs = playbackState.durationMs,
                    chapters = chapters
                )
            }
        )

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween
        ) {
            Text(
                text = formatTime(displayPosition.toLong()),
                style = MaterialTheme.typography.labelSmall
            )
            Text(
                text = formatTime(playbackState.durationMs),
                style = MaterialTheme.typography.labelSmall
            )
        }
    }
}

@Composable
@OptIn(ExperimentalMaterial3Api::class)
private fun ChapterSliderTrack(
    sliderState: SliderState,
    durationMs: Long,
    chapters: List<EpisodeChapter>
) {
    val density = LocalDensity.current
    val trackHeightPx = with(density) { 3.dp.toPx() }
    val gapPx = with(density) { 1.2.dp.toPx() }
    val cornerRadius = with(density) { CornerRadius(1.5.dp.toPx(), 1.5.dp.toPx()) }
    val activeColor = MaterialTheme.colorScheme.primary
    val inactiveColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.65f)

    val chapterFractions = remember(chapters, durationMs) {
        buildChapterFractions(chapters, durationMs)
    }

    Canvas(
        modifier = Modifier
            .fillMaxWidth()
            .height(4.dp)
    ) {
        val valueRangeStart = sliderState.valueRange.start
        val valueRangeEnd = sliderState.valueRange.endInclusive
        val valueRangeSpan = (valueRangeEnd - valueRangeStart).coerceAtLeast(1f)
        val progressFraction = ((sliderState.value - valueRangeStart) / valueRangeSpan).coerceIn(0f, 1f)
        val progressX = size.width * progressFraction

        val boundaries = buildList {
            add(0f)
            addAll(chapterFractions)
            add(1f)
        }

        for (index in 0 until boundaries.lastIndex) {
            val rawLeft = boundaries[index] * size.width
            val rawRight = boundaries[index + 1] * size.width

            val left = if (index == 0) rawLeft else rawLeft + gapPx / 2f
            val right = if (index == boundaries.lastIndex - 1) rawRight else rawRight - gapPx / 2f

            if (right <= left) {
                continue
            }

            val top = (size.height - trackHeightPx) / 2f
            if (right <= progressX) {
                drawRoundRect(
                    color = activeColor,
                    topLeft = androidx.compose.ui.geometry.Offset(left, top),
                    size = androidx.compose.ui.geometry.Size(right - left, trackHeightPx),
                    cornerRadius = cornerRadius
                )
            } else if (left >= progressX) {
                drawRoundRect(
                    color = inactiveColor,
                    topLeft = androidx.compose.ui.geometry.Offset(left, top),
                    size = androidx.compose.ui.geometry.Size(right - left, trackHeightPx),
                    cornerRadius = cornerRadius
                )
            } else {
                drawRoundRect(
                    color = activeColor,
                    topLeft = androidx.compose.ui.geometry.Offset(left, top),
                    size = androidx.compose.ui.geometry.Size(progressX - left, trackHeightPx),
                    cornerRadius = cornerRadius
                )
                drawRoundRect(
                    color = inactiveColor,
                    topLeft = androidx.compose.ui.geometry.Offset(progressX, top),
                    size = androidx.compose.ui.geometry.Size(right - progressX, trackHeightPx),
                    cornerRadius = cornerRadius
                )
            }
        }
    }
}

private fun buildChapterFractions(
    chapters: List<EpisodeChapter>,
    durationMs: Long
): List<Float> {
    if (durationMs <= 0L) return emptyList()

    val minGapMs = maxOf(8_000L, durationMs / 180L)
    val sorted = chapters
        .asSequence()
        .map { it.startTimeMs }
        .filter { it in 1 until durationMs }
        .distinct()
        .sorted()
        .toList()

    if (sorted.isEmpty()) return emptyList()

    val filtered = mutableListOf<Long>()
    for (position in sorted) {
        if (filtered.isEmpty() || position - filtered.last() >= minGapMs) {
            filtered += position
        }
    }
    return filtered.map { (it.toFloat() / durationMs.toFloat()).coerceIn(0f, 1f) }
}

@Composable
private fun PlaybackControls(
    isPlaying: Boolean,
    hasChapters: Boolean,
    onPlayPause: () -> Unit,
    onPreviousChapter: () -> Unit,
    onSeekBackward: () -> Unit,
    onSeekForward: () -> Unit,
    onNextChapter: () -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(
            onClick = onPreviousChapter,
            enabled = hasChapters,
            modifier = Modifier.size(52.dp)
        ) {
            Icon(
                imageVector = Icons.Default.SkipPrevious,
                contentDescription = stringResource(R.string.player_previous_chapter),
                modifier = Modifier.size(28.dp)
            )
        }

        IconButton(
            onClick = onSeekBackward,
            modifier = Modifier.size(56.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Replay10,
                contentDescription = stringResource(R.string.player_rewind_10),
                modifier = Modifier.size(32.dp)
            )
        }

        FilledIconButton(
            onClick = onPlayPause,
            modifier = Modifier.size(72.dp)
        ) {
            Icon(
                imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                contentDescription = stringResource(if (isPlaying) R.string.common_pause else R.string.common_play),
                modifier = Modifier.size(40.dp)
            )
        }

        IconButton(
            onClick = onSeekForward,
            modifier = Modifier.size(56.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Forward30,
                contentDescription = stringResource(R.string.player_forward_30),
                modifier = Modifier.size(32.dp)
            )
        }

        IconButton(
            onClick = onNextChapter,
            enabled = hasChapters,
            modifier = Modifier.size(52.dp)
        ) {
            Icon(
                imageVector = Icons.Default.SkipNext,
                contentDescription = stringResource(R.string.player_next_chapter),
                modifier = Modifier.size(28.dp)
            )
        }
    }
}

private fun getCurrentChapter(
    chapters: List<EpisodeChapter>,
    positionMs: Long
): EpisodeChapter? {
    if (chapters.isEmpty()) return null
    val currentSeconds = positionMs / 1000.0
    return chapters
        .sortedBy { it.startTimeSeconds }
        .lastOrNull { it.startTimeSeconds <= currentSeconds + 1.0 }
        ?: chapters.firstOrNull()
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PlaybackSpeedSheet(
    currentSpeed: Float,
    onDismiss: () -> Unit,
    onSpeedSelected: (Float) -> Unit
) {
    val speedListState = rememberLazyListState()
    val currentSpeedIndex = remember(currentSpeed) {
        PLAYBACK_SPEED_PRESETS
            .indices
            .minByOrNull { index -> abs(PLAYBACK_SPEED_PRESETS[index] - currentSpeed) }
            ?: 0
    }

    LaunchedEffect(currentSpeedIndex) {
        if (currentSpeedIndex < 0) return@LaunchedEffect

        speedListState.scrollToItem(currentSpeedIndex)
        delay(180)

        val layoutInfo = speedListState.layoutInfo
        val viewportHeight = layoutInfo.viewportEndOffset - layoutInfo.viewportStartOffset
        if (viewportHeight <= 0) return@LaunchedEffect

        val itemInfo = layoutInfo.visibleItemsInfo.firstOrNull { it.index == currentSpeedIndex }
        if (itemInfo != null) {
            val viewportCenter = layoutInfo.viewportStartOffset + (viewportHeight / 2f)
            val itemCenter = itemInfo.offset + (itemInfo.size / 2f)
            speedListState.animateScrollBy(itemCenter - viewportCenter)
        }
    }

    ModalBottomSheet(onDismissRequest = onDismiss) {
        Text(
            text = stringResource(R.string.player_playback_speed),
            style = MaterialTheme.typography.titleMedium,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 20.dp)
        )

        Spacer(modifier = Modifier.height(8.dp))

        LazyColumn(
            state = speedListState,
            modifier = Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(bottom = 24.dp)
        ) {
            itemsIndexed(PLAYBACK_SPEED_PRESETS) { _, speed ->
                val isSelected = abs(currentSpeed - speed) < 0.01f
                ListItem(
                    headlineContent = { Text(formatPlaybackSpeed(speed)) },
                    trailingContent = {
                        if (isSelected) {
                            Icon(imageVector = Icons.Default.Check, contentDescription = null)
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onSpeedSelected(speed) },
                    colors = ListItemDefaults.colors(
                        containerColor = if (isSelected) {
                            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f)
                        } else {
                            MaterialTheme.colorScheme.surface
                        }
                    )
                )
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ChapterPickerSheet(
    chapters: List<EpisodeChapter>,
    currentPositionMs: Long,
    onDismiss: () -> Unit,
    onChapterSelected: (EpisodeChapter) -> Unit
) {
    val sortedChapters = remember(chapters) { chapters.sortedBy { it.startTimeSeconds } }
    val currentChapter = remember(sortedChapters, currentPositionMs) {
        getCurrentChapter(sortedChapters, currentPositionMs)
    }
    val currentChapterIndex = remember(sortedChapters, currentChapter) {
        sortedChapters.indexOfFirst { it.startTimeMs == currentChapter?.startTimeMs }
    }
    val chapterListState = rememberLazyListState()

    LaunchedEffect(currentChapterIndex, sortedChapters.size) {
        if (currentChapterIndex < 0) return@LaunchedEffect

        chapterListState.scrollToItem(currentChapterIndex)

        // Wait until the sheet settled in its partial-expanded height.
        delay(220)

        val layoutInfo = chapterListState.layoutInfo
        val viewportHeight = layoutInfo.viewportEndOffset - layoutInfo.viewportStartOffset
        if (viewportHeight <= 0) return@LaunchedEffect

        val itemInfo = layoutInfo.visibleItemsInfo
            .firstOrNull { it.index == currentChapterIndex }
        if (itemInfo != null) {
            val targetQuarter = layoutInfo.viewportStartOffset + (viewportHeight * 0.25f)
            val itemCenter = itemInfo.offset + (itemInfo.size / 2f)
            chapterListState.animateScrollBy(itemCenter - targetQuarter)
        }
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        dragHandle = {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .statusBarsPadding()
                    .height(56.dp),
                contentAlignment = Alignment.Center
            ) {
                BottomSheetDefaults.DragHandle()
            }
        }
    ) {
        Spacer(modifier = Modifier.height(4.dp))

        LazyColumn(
            state = chapterListState,
            modifier = Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(bottom = 24.dp)
        ) {
            itemsIndexed(sortedChapters) { _, chapter ->
                val isCurrentChapter = currentChapter?.startTimeMs == chapter.startTimeMs
                ListItem(
                    headlineContent = {
                        Text(
                            text = chapter.title,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    supportingContent = { Text(text = formatTime(chapter.startTimeMs)) },
                    leadingContent = {
                        if (isCurrentChapter) {
                            Icon(imageVector = Icons.Default.PlayArrow, contentDescription = null)
                        }
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { onChapterSelected(chapter) },
                    colors = ListItemDefaults.colors(
                        containerColor = if (isCurrentChapter) {
                            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.35f)
                        } else {
                            MaterialTheme.colorScheme.surface
                        }
                    )
                )
            }
        }
    }
}

private fun formatPlaybackSpeed(speed: Float): String {
    val normalizedSpeed = speed.coerceIn(MIN_PLAYBACK_SPEED, MAX_PLAYBACK_SPEED)
    val value = String.format(Locale.US, "%.2f", normalizedSpeed).trimEnd('0').trimEnd('.')
    return "${value}x"
}

private fun formatEpisodeDescription(description: String?, emptyText: String): String {
    if (description.isNullOrBlank()) return emptyText

    return description
        .replace(Regex("<br\\s*/?>", RegexOption.IGNORE_CASE), "\n")
        .replace(Regex("</p>", RegexOption.IGNORE_CASE), "\n")
        .replace(Regex("<[^>]*>"), " ")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace(Regex("[\\t ]+"), " ")
        .replace(Regex("\\n{3,}"), "\n\n")
        .trim()
}

private fun formatTime(ms: Long): String {
    val totalSeconds = ms / 1000
    val hours = totalSeconds / 3600
    val minutes = (totalSeconds % 3600) / 60
    val seconds = totalSeconds % 60

    return if (hours > 0) {
        String.format("%d:%02d:%02d", hours, minutes, seconds)
    } else {
        String.format("%d:%02d", minutes, seconds)
    }
}

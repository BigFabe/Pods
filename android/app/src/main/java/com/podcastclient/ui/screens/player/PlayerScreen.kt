package com.podcastclient.ui.screens.player

import androidx.compose.runtime.remember
import androidx.compose.foundation.interaction.MutableInteractionSource
import com.podcastclient.ui.theme.pressableClickable
import com.podcastclient.ui.theme.pressScale
import com.podcastclient.ui.theme.Motion
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.animateScrollBy
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.MenuBook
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
import coil3.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.EpisodeChapter
import com.podcastclient.media.PlaybackController
import com.podcastclient.media.PlaybackState
import com.podcastclient.ui.components.HtmlDescription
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
    val albumArtSize = (screenWidth - 64.dp).coerceIn(220.dp, 380.dp)

    LaunchedEffect(playbackState.currentEpisode?.id) {
        showEpisodeDescription = false
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("") },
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
                .padding(paddingValues),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = 8.dp),
                contentAlignment = Alignment.Center
            ) {
                AsyncImage(
                    model = playbackState.currentEpisode?.displayImageUrl,
                    contentDescription = playbackState.currentEpisode?.title,
                    modifier = Modifier
                        .size(albumArtSize)
                        .clickable { showEpisodeDescription = !showEpisodeDescription },
                    contentScale = ContentScale.Fit
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                Text(
                    text = playbackState.currentEpisode?.podcastTitle.orEmpty(),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(enabled = playbackState.currentEpisode != null) {
                            playbackState.currentEpisode?.podcastId?.let(onPodcastClick)
                        }
                        .padding(vertical = 2.dp)
                )
                Text(
                    text = playbackState.currentEpisode?.title ?: stringResource(R.string.player_empty),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 16.dp)
                )
            }

            val officialChapters = playbackState.currentEpisode?.chapters.orEmpty()
            val descriptionChapters = remember(playbackState.currentEpisode?.description) {
                parseDescriptionChapters(playbackState.currentEpisode?.description)
            }
            val chapters = officialChapters.ifEmpty { descriptionChapters }
            val currentChapter = getCurrentChapter(
                chapters = chapters,
                positionMs = playbackState.currentPositionMs
            )

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(44.dp)
                    .padding(horizontal = 16.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
            ) {
                OutlinedButton(
                    onClick = { showEpisodeDescription = !showEpisodeDescription },
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(Icons.Default.Info, contentDescription = null)
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(stringResource(R.string.episode_description))
                }
                if (chapters.isNotEmpty()) {
                    Spacer(modifier = Modifier.width(12.dp))
                    OutlinedButton(
                        onClick = { showChapterSheet = true },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.AutoMirrored.Filled.MenuBook, contentDescription = null)
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(
                            text = currentChapter?.title ?: "-",
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }

            Surface(
                modifier = Modifier.fillMaxWidth(),
                color = MaterialTheme.colorScheme.background
            ) {
                Column(
                    modifier = Modifier.padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 18.dp),
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {
                    ProgressSlider(
                        playbackState = playbackState,
                        chapters = chapters,
                        onSeek = { playbackController.seekTo(it) }
                    )

                    Spacer(modifier = Modifier.height(12.dp))

                    PlaybackControls(
                        isPlaying = playbackState.isPlaying,
                        hasChapters = chapters.isNotEmpty(),
                        playbackSpeed = playbackState.playbackSpeed,
                        onPlayPause = { playbackController.togglePlayPause() },
                        onPreviousChapter = {
                            getPreviousChapterStartMs(chapters, playbackState.currentPositionMs)?.let(playbackController::seekTo)
                        },
                        onSeekBackward = { playbackController.seekBackward() },
                        onSeekForward = { playbackController.seekForward() },
                        onNextChapter = {
                            getNextChapterStartMs(chapters, playbackState.currentPositionMs)?.let(playbackController::seekTo)
                        },
                        onSpeedClick = { showSpeedSheet = true }
                    )
                }
            }
        }

        val officialSheetChapters = playbackState.currentEpisode?.chapters.orEmpty()
        val descriptionSheetChapters = remember(playbackState.currentEpisode?.description) {
            parseDescriptionChapters(playbackState.currentEpisode?.description)
        }
        val sheetChapters = officialSheetChapters.ifEmpty { descriptionSheetChapters }

        if (showChapterSheet && sheetChapters.isNotEmpty()) {
            ChapterPickerSheet(
                chapters = sheetChapters,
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

        if (showEpisodeDescription) {
            EpisodeDescriptionSheet(
                title = playbackState.currentEpisode?.title ?: stringResource(R.string.player_empty),
                description = playbackState.currentEpisode?.description,
                onTimestampClick = { playbackController.seekTo(it) },
                onDismiss = { showEpisodeDescription = false }
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EpisodeDescriptionSheet(
    title: String,
    description: String?,
    onTimestampClick: (Long) -> Unit,
    onDismiss: () -> Unit
) {
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(horizontal = 20.dp)
        )
        Spacer(modifier = Modifier.height(12.dp))
        LazyColumn(
            modifier = Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 28.dp)
        ) {
            item {
                HtmlDescription(
                    html = description,
                    modifier = Modifier.fillMaxWidth(),
                    onTimestampClick = onTimestampClick
                )
            }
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
        animationSpec = tween(durationMillis = 400, easing = Motion.EaseInOut),
        label = "episodeFlip"
    )
    val density = LocalDensity.current
    val shape = RoundedCornerShape(16.dp)

    Box(
        modifier = Modifier
            .size(size)
            .clip(shape)
            .pressableClickable(pressedScale = 0.98f, onClick = onToggle)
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

    val maxValue = playbackState.durationMs.toFloat().coerceAtLeast(1f)
    val sliderState = remember(maxValue) {
        SliderState(value = 0f, trackRange = 0f..maxValue)
    }
    SideEffect {
        sliderState.value = displayPosition
    }

    Column {
        Slider(
            state = sliderState,
            onValueChange = {
                isUserDragging = true
                sliderPosition = it
            },
            onValueChangeFinished = {
                onSeek(sliderPosition.toLong())
                isUserDragging = false
            },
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
        val valueRangeStart = sliderState.trackRange.start
        val valueRangeEnd = sliderState.trackRange.endInclusive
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
    playbackSpeed: Float,
    onPlayPause: () -> Unit,
    onPreviousChapter: () -> Unit,
    onSeekBackward: () -> Unit,
    onSeekForward: () -> Unit,
    onNextChapter: () -> Unit,
    onSpeedClick: () -> Unit
) {
    val speedSource = remember { MutableInteractionSource() }
    val rewindSource = remember { MutableInteractionSource() }
    val playSource = remember { MutableInteractionSource() }
    val forwardSource = remember { MutableInteractionSource() }
    val chapterSource = remember { MutableInteractionSource() }

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        IconButton(
            onClick = onSpeedClick,
            interactionSource = speedSource,
            modifier = Modifier.pressScale(speedSource, 0.95f).size(52.dp)
        ) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Icon(
                    imageVector = Icons.Default.Speed,
                    contentDescription = stringResource(R.string.player_playback_speed),
                    modifier = Modifier.size(24.dp)
                )
                Text(
                    text = formatPlaybackSpeed(playbackSpeed),
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1
                )
            }
        }

        IconButton(
            onClick = onSeekBackward,
            interactionSource = rewindSource,
            modifier = Modifier.pressScale(rewindSource, 0.95f).size(56.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Replay10,
                contentDescription = stringResource(R.string.player_rewind_10),
                modifier = Modifier.size(32.dp)
            )
        }

        IconButton(
            onClick = onPlayPause,
            interactionSource = playSource,
            modifier = Modifier.pressScale(playSource, 0.95f).size(72.dp)
        ) {
            Icon(
                imageVector = if (isPlaying) Icons.Default.Pause else Icons.Default.PlayArrow,
                contentDescription = stringResource(if (isPlaying) R.string.common_pause else R.string.common_play),
                modifier = Modifier.size(40.dp)
            )
        }

        IconButton(
            onClick = onSeekForward,
            interactionSource = forwardSource,
            modifier = Modifier.pressScale(forwardSource, 0.95f).size(56.dp)
        ) {
            Icon(
                imageVector = Icons.Default.Forward30,
                contentDescription = stringResource(R.string.player_forward_30),
                modifier = Modifier.size(32.dp)
            )
        }

        IconButton(
            onClick = if (hasChapters) onNextChapter else onPreviousChapter,
            enabled = hasChapters,
            interactionSource = chapterSource,
            modifier = Modifier.pressScale(chapterSource, 0.95f).size(52.dp)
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

private fun getNextChapterStartMs(chapters: List<EpisodeChapter>, positionMs: Long): Long? {
    val currentSeconds = positionMs / 1000.0
    return chapters
        .sortedBy { it.startTimeSeconds }
        .firstOrNull { it.startTimeSeconds > currentSeconds + 1.0 }
        ?.startTimeMs
}

private fun getPreviousChapterStartMs(chapters: List<EpisodeChapter>, positionMs: Long): Long? {
    val sortedChapters = chapters.sortedBy { it.startTimeSeconds }
    if (sortedChapters.isEmpty()) return null

    val currentSeconds = positionMs / 1000.0
    val currentChapterIndex = sortedChapters.indexOfLast { it.startTimeSeconds <= currentSeconds + 1.0 }
    if (currentChapterIndex < 0) return 0L

    val currentChapter = sortedChapters[currentChapterIndex]
    val targetIndex = if (currentSeconds - currentChapter.startTimeSeconds <= 3.0) {
        currentChapterIndex - 1
    } else {
        currentChapterIndex
    }
    return if (targetIndex >= 0) sortedChapters[targetIndex].startTimeMs else 0L
}

private val descriptionChapterRegex = Regex("\\(?((?:\\d{1,2}:)?\\d{1,2}:\\d{2})\\)?\\s*([^\\n\\r<]*)")

private fun parseDescriptionChapters(description: String?): List<EpisodeChapter> {
    if (description.isNullOrBlank()) return emptyList()

    val normalized = description
        .replace(Regex("<br\\s*/?>", RegexOption.IGNORE_CASE), "\n")
        .replace(Regex("</p>", RegexOption.IGNORE_CASE), "\n")
        .replace(Regex("<[^>]*>"), " ")
        .replace("&nbsp;", " ")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace(Regex("[\\t ]+"), " ")

    return descriptionChapterRegex.findAll(normalized)
        .mapNotNull { match ->
            val timestamp = match.groupValues[1]
            val title = match.groupValues[2].trim().ifBlank { timestamp }
            parseChapterTimestampSeconds(timestamp)?.let { seconds ->
                EpisodeChapter(startTimeSeconds = seconds, title = title)
            }
        }
        .distinctBy { it.startTimeMs }
        .sortedBy { it.startTimeSeconds }
        .toList()
}

private fun parseChapterTimestampSeconds(timestamp: String): Double? {
    val parts = timestamp.split(":").mapNotNull { it.toLongOrNull() }
    if (parts.size !in 2..3) return null

    val totalSeconds = if (parts.size == 3) {
        parts[0] * 3600 + parts[1] * 60 + parts[2]
    } else {
        parts[0] * 60 + parts[1]
    }
    return totalSeconds.toDouble()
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

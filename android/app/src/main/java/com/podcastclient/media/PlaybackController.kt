package com.podcastclient.media

import android.content.ComponentName
import android.content.Context
import android.os.Bundle
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.PlaybackParameters
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.media3.session.SessionCommand
import androidx.media3.session.SessionToken
import com.google.common.util.concurrent.ListenableFuture
import com.google.common.util.concurrent.MoreExecutors
import com.podcastclient.R
import com.podcastclient.data.repository.SettingsRepository
import com.podcastclient.domain.model.EpisodeChapter
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.repository.PodcastRepository
import com.podcastclient.domain.repository.ProgressRepository
import com.podcastclient.util.AppLogger
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.collectLatest
import com.podcastclient.util.whileObserved
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import javax.inject.Inject
import javax.inject.Singleton

data class PlaybackState(
    val isPlaying: Boolean = false,
    val currentEpisode: Episode? = null,
    val currentPositionMs: Long = 0,
    val durationMs: Long = 0,
    val playbackState: Int = Player.STATE_IDLE,
    val failed: Boolean = false,
    val playbackSpeed: Float = 1.0f
) {
    val progress: Float
        get() = if (durationMs > 0) (currentPositionMs.toFloat() / durationMs).coerceIn(0f, 1f) else 0f
}

@Singleton
class PlaybackController @Inject constructor(
    @ApplicationContext private val context: Context,
    private val settingsRepository: SettingsRepository,
    private val progressRepository: ProgressRepository,
    private val podcastRepository: PodcastRepository,
    private val logger: AppLogger
) {
    private companion object {
        const val TAG = "PlaybackController"
        const val NEXT_CHAPTER_EPSILON_SECONDS = 1.0
        const val PREVIOUS_CHAPTER_RESTART_THRESHOLD_SECONDS = 3.0
        const val REMOTE_PROGRESS_LOOKUP_TIMEOUT_MS = 1_500L
    }
    private var controllerFuture: ListenableFuture<MediaController>? = null
    private val connection = MutableStateFlow<MediaController?>(null)
    private val mediaController get() = connection.value
    private val _pending = MutableStateFlow<Episode?>(null)
    val pending = _pending.asStateFlow()

    private val _playbackState = MutableStateFlow(PlaybackState())
    val playbackState: StateFlow<PlaybackState> = _playbackState.asStateFlow()

    private val _currentEpisode = MutableStateFlow<Episode?>(null)
    val currentEpisode: StateFlow<Episode?> = _currentEpisode.asStateFlow()

    private val _isPlaying = MutableStateFlow(false)
    val isPlaying: StateFlow<Boolean> = _isPlaying.asStateFlow()

    private var playbackRequest: Job? = null

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    init {
        _playbackState.whileObserved(scope) {
            updatePlaybackState()
            isPlaying.collectLatest { active ->
                while (active) {
                    updatePlaybackState()
                    delay(1000)
                }
            }
        }
    }

    fun initialize() {
        if (controllerFuture != null) return
        val sessionToken = SessionToken(context, ComponentName(context, PlaybackService::class.java))
        controllerFuture = MediaController.Builder(context, sessionToken).buildAsync()

        controllerFuture?.addListener({
            connection.value = controllerFuture?.get()
            mediaController?.addListener(playerListener)
            restoreEpisodeFromCurrentMediaItem()
            updatePlaybackState()
        }, MoreExecutors.directExecutor())
    }

    fun release() {
        playbackRequest?.cancel()
        mediaController?.removeListener(playerListener)
        controllerFuture?.let { MediaController.releaseFuture(it) }
        connection.value = null
        controllerFuture = null
    }

    fun playEpisode(episode: Episode, explicitPositionMs: Long? = null) {
        playbackRequest?.cancel()
        _pending.value = episode
        playbackRequest = scope.launch {
            val latestProgress = if (explicitPositionMs == null) {
                withTimeoutOrNull(REMOTE_PROGRESS_LOOKUP_TIMEOUT_MS) {
                    progressRepository.fetchProgressFromServer(episode.id)
                }
            } else null
            val actualStartPosition = resolveStartPosition(
                explicitPositionMs, latestProgress?.currentTime ?: episode.currentTime,
                latestProgress?.completed ?: episode.completed
            )
            val defaultPlaybackRate = runCatching {
                settingsRepository.getDefaultPlaybackRateSync()
            }.getOrDefault(1.0f)
            ensureActive()

            val mediaMetadata = MediaMetadata.Builder()
                .setTitle(episode.title)
                .setArtist(episode.podcastTitle ?: context.getString(R.string.media_unknown_podcast))
                .setArtworkUri(episode.displayImageUrl?.let { android.net.Uri.parse(it) })
                .build()

            // Use mediaId to pass the episode ID to the service for progress tracking
            val mediaItem = MediaItem.Builder()
                .setMediaId(episode.id.toString())
                .setUri(episode.audioUrl)
                .setMediaMetadata(mediaMetadata)
                .build()

            val controller = connection.filterNotNull().first()
            controller.pause()
            _currentEpisode.value = episode
            controller.apply {
                // Set media item with initial position to avoid race condition
                // The second parameter is the start position in milliseconds
                setMediaItem(mediaItem, actualStartPosition)
                prepare()
                setPlaybackSpeed(defaultPlaybackRate)
                play()
            }
            updatePlaybackState()
        }.also { request ->
            request.invokeOnCompletion {
                if (playbackRequest === request) _pending.value = null
            }
        }
    }

    fun play() {
        mediaController?.play()
    }

    fun pause() {
        mediaController?.pause()
    }

    fun togglePlayPause() {
        playbackRequest?.cancel()
        mediaController?.let {
            if (it.playWhenReady && it.playbackState != Player.STATE_ENDED && it.playbackState != Player.STATE_IDLE) {
                it.pause()
            } else {
                if (it.playbackState == Player.STATE_ENDED) it.seekTo(0)
                if (it.playbackState == Player.STATE_IDLE) it.prepare()
                it.play()
            }
        }
    }

    fun seekTo(positionMs: Long) {
        mediaController?.let { controller ->
            val targetPositionMs = positionMs.coerceAtLeast(0L)
            if (controller.isCommandAvailable(Player.COMMAND_SEEK_IN_CURRENT_MEDIA_ITEM)) {
                controller.seekTo(targetPositionMs)
            } else {
                controller.sendCustomCommand(
                    SessionCommand(PlaybackService.SESSION_COMMAND_SEEK_TO_POSITION, Bundle.EMPTY),
                    Bundle().apply {
                        putLong(PlaybackService.SESSION_COMMAND_ARG_POSITION_MS, targetPositionMs)
                    }
                )
            }
        }
    }

    fun seekForward(ms: Long = 30000) {
        mediaController?.let {
            val duration = it.duration.takeIf { durationMs -> durationMs > 0 } ?: Long.MAX_VALUE
            val newPosition = (it.currentPosition + ms).coerceAtMost(duration)
            seekTo(newPosition)
        }
    }

    fun seekBackward(ms: Long = 10000) {
        mediaController?.let {
            val newPosition = (it.currentPosition - ms).coerceAtLeast(0)
            seekTo(newPosition)
        }
    }

    fun seekToNextChapter() {
        mediaController?.let { controller ->
            val chapters = getSortedCurrentChapters()
            if (chapters.isEmpty()) return

            val currentSeconds = controller.currentPosition / 1000.0
            val nextChapter = chapters.firstOrNull {
                it.startTimeSeconds > currentSeconds + NEXT_CHAPTER_EPSILON_SECONDS
            } ?: return

            seekTo(nextChapter.startTimeMs)
        }
    }

    fun seekToPreviousChapter() {
        mediaController?.let { controller ->
            val chapters = getSortedCurrentChapters()
            if (chapters.isEmpty()) return

            val currentSeconds = controller.currentPosition / 1000.0
            val currentChapterIndex = chapters.indexOfLast {
                it.startTimeSeconds <= currentSeconds + NEXT_CHAPTER_EPSILON_SECONDS
            }

            if (currentChapterIndex < 0) {
                return
            }

            val currentChapter = chapters[currentChapterIndex]
            val shouldGoToPrevious = currentSeconds - currentChapter.startTimeSeconds <= PREVIOUS_CHAPTER_RESTART_THRESHOLD_SECONDS
            val targetIndex = if (shouldGoToPrevious) currentChapterIndex - 1 else currentChapterIndex

            if (targetIndex >= 0) {
                seekTo(chapters[targetIndex].startTimeMs)
            } else {
                seekTo(0)
            }
        }
    }

    fun setPlaybackSpeed(speed: Float) {
        mediaController?.setPlaybackSpeed(speed.coerceIn(0.5f, 3.0f))
    }

    fun stop() {
        playbackRequest?.cancel()
        mediaController?.stop()
        _currentEpisode.value = null
        _isPlaying.value = false
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            updatePlaybackState()
        }

        override fun onPositionDiscontinuity(
            oldPosition: Player.PositionInfo, newPosition: Player.PositionInfo, reason: Int
        ) {
            updatePlaybackState()
        }

        override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
            updatePlaybackState()
        }

        override fun onPlaybackStateChanged(playbackState: Int) {
            updatePlaybackState()
        }

        override fun onMediaMetadataChanged(mediaMetadata: MediaMetadata) {
            updatePlaybackState()
        }

        override fun onMediaItemTransition(mediaItem: androidx.media3.common.MediaItem?, reason: Int) {
            // When media item changes (e.g., from Bluetooth resumption), load the episode
            val episodeId = mediaItem?.mediaId?.toIntOrNull()
            if (episodeId != null && _currentEpisode.value?.id != episodeId) {
                scope.launch {
                    try {
                        val episode = hydrateCurrentEpisode(episodeId)
                        if (episode != null) {
                            logger.d(TAG, "Episode loaded from media item: ${episode.title}")
                        }
                    } catch (e: Exception) {
                        logger.e(TAG, "Error loading episode $episodeId", e)
                    }
                }
            }
            updatePlaybackState()
        }

        override fun onPlaybackParametersChanged(playbackParameters: PlaybackParameters) {
            updatePlaybackState()
        }
    }

    private fun updatePlaybackState() {
        mediaController?.let { controller ->
            val active = controller.isPlaying ||
                (controller.playWhenReady && controller.playbackState == Player.STATE_BUFFERING)
            _isPlaying.value = active
            _playbackState.value = PlaybackState(
                isPlaying = active,
                failed = controller.playerError != null,
                currentEpisode = _currentEpisode.value,
                currentPositionMs = controller.currentPosition,
                durationMs = controller.duration.takeIf { it > 0 }
                    ?: ((_currentEpisode.value?.duration ?: 0) * 1000L).coerceAtLeast(0),
                playbackState = controller.playbackState,
                playbackSpeed = controller.playbackParameters.speed
            )
        }
    }

    private fun getSortedCurrentChapters(): List<EpisodeChapter> {
        val episode = _currentEpisode.value ?: _playbackState.value.currentEpisode
        return episode?.chapters
            ?.sortedBy { it.startTimeSeconds }
            .orEmpty()
    }

    private fun restoreEpisodeFromCurrentMediaItem() {
        val episodeId = mediaController?.currentMediaItem?.mediaId?.toIntOrNull() ?: return
        if (_currentEpisode.value?.id == episodeId) return

        scope.launch {
            try {
                val episode = hydrateCurrentEpisode(episodeId)
                if (episode != null) {
                    updatePlaybackState()
                }
            } catch (e: Exception) {
                logger.e(TAG, "Error restoring episode $episodeId", e)
            }
        }
    }

    private suspend fun hydrateCurrentEpisode(episodeId: Int): Episode? {
        val episode = podcastRepository.getEpisode(episodeId) ?: return null
        if (mediaController?.currentMediaItem?.mediaId != episodeId.toString()) return null
        _currentEpisode.value = episode
        updatePlaybackState()
        return episode
    }
}

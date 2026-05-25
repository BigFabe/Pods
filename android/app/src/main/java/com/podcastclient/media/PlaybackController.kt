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
import com.podcastclient.data.repository.ProgressSyncService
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
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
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
    val playbackSpeed: Float = 1.0f
) {
    val progress: Float
        get() = if (durationMs > 0) currentPositionMs.toFloat() / durationMs else 0f
}

@Singleton
class PlaybackController @Inject constructor(
    @ApplicationContext private val context: Context,
    private val settingsRepository: SettingsRepository,
    private val progressRepository: ProgressRepository,
    private val progressSyncService: ProgressSyncService,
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
    private var mediaController: MediaController? = null

    private val _playbackState = MutableStateFlow(PlaybackState())
    val playbackState: StateFlow<PlaybackState> = _playbackState.asStateFlow()

    private val _currentEpisode = MutableStateFlow<Episode?>(null)
    val currentEpisode: StateFlow<Episode?> = _currentEpisode.asStateFlow()

    private val _isPlaying = MutableStateFlow(false)
    val isPlaying: StateFlow<Boolean> = _isPlaying.asStateFlow()

    private var positionUpdateJob: Job? = null

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    fun initialize() {
        val sessionToken = SessionToken(context, ComponentName(context, PlaybackService::class.java))
        controllerFuture = MediaController.Builder(context, sessionToken).buildAsync()

        controllerFuture?.addListener({
            mediaController = controllerFuture?.get()
            mediaController?.addListener(playerListener)
            restoreEpisodeFromCurrentMediaItem()
            updatePlaybackState()
        }, MoreExecutors.directExecutor())
    }

    fun release() {
        stopPositionUpdates()
        mediaController?.removeListener(playerListener)
        controllerFuture?.let { MediaController.releaseFuture(it) }
        mediaController = null
        controllerFuture = null
    }

    fun playEpisode(episode: Episode, startPositionMs: Long = 0) {
        _currentEpisode.value = episode
        progressSyncService.onPlaybackStarted()

        scope.launch {
            hydrateCurrentEpisode(episode.id)
        }

        // Try to fetch the latest synced progress, but don't let a slow network block playback start.
        scope.launch {
            val latestProgress = try {
                withTimeoutOrNull(REMOTE_PROGRESS_LOOKUP_TIMEOUT_MS) {
                    progressRepository.fetchProgressFromServer(episode.id)
                }
            } catch (e: Exception) {
                logger.e(TAG, "Error fetching latest progress", e)
                null
            }
            val syncedPositionMs = ((latestProgress?.currentTime ?: 0.0) * 1000).toLong()

            val actualStartPosition = latestProgress?.let { syncedPositionMs } ?: startPositionMs
            val defaultPlaybackRate = runCatching {
                settingsRepository.getDefaultPlaybackRateSync()
            }.getOrDefault(1.0f)
            logger.d(TAG, "Playing episode ${episode.id}: UI=$startPositionMs, synced=$syncedPositionMs, actual=$actualStartPosition")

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

            mediaController?.apply {
                // Set media item with initial position to avoid race condition
                // The second parameter is the start position in milliseconds
                setMediaItem(mediaItem, actualStartPosition)
                prepare()
                setPlaybackSpeed(defaultPlaybackRate)
                play()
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
        mediaController?.let {
            if (it.isPlaying) {
                it.pause()
            } else {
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
        mediaController?.stop()
        _currentEpisode.value = null
        _isPlaying.value = false
    }

    private val playerListener = object : Player.Listener {
        override fun onIsPlayingChanged(isPlaying: Boolean) {
            updatePlaybackState()
            if (isPlaying) {
                startPositionUpdates()
                progressSyncService.onPlaybackStarted()
            } else {
                stopPositionUpdates()
                progressSyncService.onPlaybackStopped()
            }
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
            _isPlaying.value = controller.isPlaying
            _playbackState.value = PlaybackState(
                isPlaying = controller.isPlaying,
                currentEpisode = _currentEpisode.value,
                currentPositionMs = controller.currentPosition,
                durationMs = controller.duration.coerceAtLeast(0),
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
        _currentEpisode.value = episode
        updatePlaybackState()
        return episode
    }

    private fun startPositionUpdates() {
        if (positionUpdateJob?.isActive == true) return

        positionUpdateJob = scope.launch(Dispatchers.Main.immediate) {
            while (isActive) {
                val controller = mediaController ?: break
                if (!controller.isPlaying) break
                updatePlaybackState()
                delay(1000)
            }
        }
    }

    private fun stopPositionUpdates() {
        positionUpdateJob?.cancel()
        positionUpdateJob = null
    }
}

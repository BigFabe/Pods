package com.podcastclient.data.local

import androidx.room.ColumnInfo
import androidx.room.Embedded
import com.podcastclient.data.local.entity.EpisodeEntity

/** Episode row joined with its progress + listen-later-presence flag (no podcast columns). */
data class EpisodeWithProgress(
    @Embedded val episode: EpisodeEntity,
    @ColumnInfo(name = "progress_current_time") val currentTime: Double?,
    @ColumnInfo(name = "progress_duration") val progressDuration: Double?,
    @ColumnInfo(name = "completed") val completed: Boolean?,
    @ColumnInfo(name = "in_listen_later") val inListenLater: Boolean?
)

/** Same as [EpisodeWithProgress] plus the parent podcast's title/image (for cross-podcast lists). */
data class EpisodeWithProgressAndPodcast(
    @Embedded val episode: EpisodeEntity,
    @ColumnInfo(name = "progress_current_time") val currentTime: Double?,
    @ColumnInfo(name = "progress_duration") val progressDuration: Double?,
    @ColumnInfo(name = "completed") val completed: Boolean?,
    @ColumnInfo(name = "in_listen_later") val inListenLater: Boolean?,
    @ColumnInfo(name = "podcast_title") val podcastTitle: String?,
    @ColumnInfo(name = "podcast_image") val podcastImageUrl: String?
)
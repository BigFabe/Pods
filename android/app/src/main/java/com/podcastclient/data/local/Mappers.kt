package com.podcastclient.data.local

import com.podcastclient.data.local.entity.EpisodeEntity
import com.podcastclient.data.local.entity.ListenLaterEntity
import com.podcastclient.data.local.entity.PodcastEntity
import com.podcastclient.data.local.entity.ProgressEntity
import com.podcastclient.data.remote.dto.ChapterDto
import com.podcastclient.data.remote.dto.EpisodeRowDto
import com.podcastclient.data.remote.dto.ListenLaterRowDto
import com.podcastclient.data.remote.dto.PodcastRowDto
import com.podcastclient.data.remote.dto.ProgressRowDto
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.model.EpisodeChapter
import com.podcastclient.domain.model.Podcast
import kotlinx.serialization.json.Json

private val chapterJson = Json {
    ignoreUnknownKeys = true
    isLenient = true
    coerceInputValues = true
}

private fun parseChapters(chaptersJsonString: String?): List<EpisodeChapter> {
    if (chaptersJsonString.isNullOrBlank()) return emptyList()
    return runCatching {
        chapterJson.decodeFromString<List<ChapterDto>>(chaptersJsonString)
            .map { EpisodeChapter(startTimeSeconds = it.startTime, title = it.title) }
    }.getOrDefault(emptyList())
}

// ---------- Domain mappings ----------

fun PodcastEntity.toDomain(): Podcast = Podcast(
    id = id,
    feedUrl = feedUrl,
    title = title,
    description = description,
    imageUrl = imageUrl,
    author = author,
    autoAddListenLater = autoAddListenLater,
    lastUpdated = lastUpdated
)

fun EpisodeWithProgress.toDomain(): Episode = Episode(
    id = episode.id,
    podcastId = episode.podcastId,
    guid = episode.guid,
    title = episode.title,
    description = episode.description,
    audioUrl = episode.audioUrl,
    imageUrl = episode.imageUrl,
    duration = episode.duration?.takeIf { it > 0 } ?: progressDuration?.toInt()?.takeIf { it > 0 },
    fileSizeBytes = episode.fileSizeBytes,
    pubDate = episode.pubDate,
    currentTime = currentTime,
    completed = completed ?: false,
    inListenLater = inListenLater ?: false,
    chapters = parseChapters(episode.chaptersJson)
)

fun EpisodeWithProgressAndPodcast.toDomain(): Episode = Episode(
    id = episode.id,
    podcastId = episode.podcastId,
    guid = episode.guid,
    title = episode.title,
    description = episode.description,
    audioUrl = episode.audioUrl,
    imageUrl = episode.imageUrl,
    duration = episode.duration?.takeIf { it > 0 } ?: progressDuration?.toInt()?.takeIf { it > 0 },
    fileSizeBytes = episode.fileSizeBytes,
    pubDate = episode.pubDate,
    currentTime = currentTime,
    completed = completed ?: false,
    inListenLater = inListenLater ?: false,
    podcastTitle = podcastTitle,
    podcastImageUrl = podcastImageUrl,
    chapters = parseChapters(episode.chaptersJson)
)

// ---------- DTO -> entity mappings ----------

fun PodcastRowDto.toEntity(): PodcastEntity = PodcastEntity(
    id = id,
    feedUrl = feedUrl,
    title = title,
    description = description,
    imageUrl = imageUrl,
    author = author,
    autoAddListenLater = autoAddListenLater,
    lastUpdated = lastUpdated
)

fun EpisodeRowDto.toEntity(): EpisodeEntity = EpisodeEntity(
    id = id,
    podcastId = podcastId,
    guid = guid,
    title = title,
    description = description,
    audioUrl = audioUrl,
    imageUrl = imageUrl,
    chaptersJson = chaptersJson,
    duration = duration,
    fileSizeBytes = fileSizeBytes,
    pubDate = pubDate,
    createdAt = createdAt,
    updatedAt = updatedAt
)

fun ProgressRowDto.toEntity(dirty: Boolean = false): ProgressEntity = ProgressEntity(
    episodeId = episodeId,
    currentTime = currentTime ?: 0.0,
    duration = duration ?: 0.0,
    completed = (completed ?: 0) != 0,
    lastUpdated = lastUpdated,
    dirty = dirty
)

fun ListenLaterRowDto.toEntity(): ListenLaterEntity = ListenLaterEntity(
    episodeId = episodeId,
    addedAt = addedAt
)
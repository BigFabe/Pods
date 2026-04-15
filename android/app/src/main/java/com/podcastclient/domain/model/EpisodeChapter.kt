package com.podcastclient.domain.model

data class EpisodeChapter(
    val startTimeSeconds: Double,
    val title: String
) {
    val startTimeMs: Long
        get() = (startTimeSeconds * 1000.0).toLong()
}

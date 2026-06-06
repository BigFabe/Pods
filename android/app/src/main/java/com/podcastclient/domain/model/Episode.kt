package com.podcastclient.domain.model

data class Episode(
    val id: Int,
    val podcastId: Int,
    val guid: String,
    val title: String,
    val description: String?,
    val audioUrl: String,
    val imageUrl: String?,
    val duration: Int?,
    val fileSizeBytes: Long? = null,
    val pubDate: String?,
    val currentTime: Double? = null,
    val completed: Boolean = false,
    val inListenLater: Boolean = false,
    val podcastTitle: String? = null,
    val podcastImageUrl: String? = null,
    val chapters: List<EpisodeChapter> = emptyList()
) {
    val displayImageUrl: String?
        get() = imageUrl ?: podcastImageUrl

    val progressPercent: Float
        get() {
            val dur = duration ?: return 0f
            val curr = currentTime ?: return 0f
            if (dur <= 0) return 0f
            return (curr / dur).toFloat().coerceIn(0f, 1f)
        }
}

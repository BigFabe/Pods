package com.podcastclient.domain.model

data class Progress(
    val episodeId: Int,
    val currentTime: Double,
    val duration: Double,
    val completed: Boolean = false,
    val lastUpdated: String? = null
)

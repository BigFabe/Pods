package com.podcastclient.domain.model

data class Podcast(
    val id: Int,
    val feedUrl: String,
    val title: String,
    val description: String?,
    val imageUrl: String?,
    val author: String?,
    val autoAddListenLater: Boolean = false,
    val lastUpdated: String?
)

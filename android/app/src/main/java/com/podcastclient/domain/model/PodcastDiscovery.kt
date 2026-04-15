package com.podcastclient.domain.model

data class PodcastSearchResult(
    val title: String,
    val author: String,
    val feedUrl: String,
    val imageUrl: String?
)

data class ChartOption(
    val value: String,
    val label: String
)

data class PodcastChartResult(
    val rank: Int,
    val podcastId: Int,
    val title: String,
    val author: String,
    val description: String?,
    val feedUrl: String?,
    val imageUrl: String?,
    val category: String?,
    val isSubscribed: Boolean
)

data class PodcastCharts(
    val country: String,
    val category: String,
    val limit: Int,
    val fetchedAt: String,
    val results: List<PodcastChartResult>
)

data class PodcastChartOptions(
    val countries: List<ChartOption>,
    val categories: List<ChartOption>
)

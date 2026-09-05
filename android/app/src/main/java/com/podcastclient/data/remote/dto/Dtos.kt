package com.podcastclient.data.remote.dto

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull

object BooleanOrIntSerializer : KSerializer<Boolean> {
    override val descriptor: SerialDescriptor =
        PrimitiveSerialDescriptor("BooleanOrInt", PrimitiveKind.BOOLEAN)

    override fun serialize(encoder: Encoder, value: Boolean) {
        encoder.encodeBoolean(value)
    }

    override fun deserialize(decoder: Decoder): Boolean {
        val jsonDecoder = decoder as? JsonDecoder
            ?: return runCatching { decoder.decodeBoolean() }.getOrDefault(false)
        return when (val element = jsonDecoder.decodeJsonElement()) {
            is JsonPrimitive -> {
                if (element.isString) {
                    element.content.equals("true", ignoreCase = true) || element.content == "1"
                } else {
                    element.booleanOrNull
                        ?: (element.intOrNull?.let { it != 0 })
                        ?: false
                }
            }
            else -> false
        }
    }
}

@Serializable
data class MessageResponse(val message: String = "")

// ---------- Podcasts ----------

@Serializable
data class PodcastRowDto(
    val id: Int,
    @SerialName("feed_url") val feedUrl: String,
    val title: String,
    val description: String? = null,
    @SerialName("image_url") val imageUrl: String? = null,
    val author: String? = null,
    @Serializable(with = BooleanOrIntSerializer::class)
    @SerialName("auto_add_listen_later") val autoAddListenLater: Boolean = false,
    @SerialName("last_updated") val lastUpdated: String? = null
)

@Serializable
data class UpdatePodcastRequest(
    @SerialName("auto_add_listen_later") val autoAddListenLater: Boolean? = null
)

@Serializable
data class DeletedPodcastDto(
    val id: Int,
    @SerialName("deleted_at") val deletedAt: String? = null
)

@Serializable
data class SubscribeRequest(val feedUrl: String)

@Serializable
data class SubscribeResponse(
    val message: String = "",
    val podcast: PodcastRowDto
)

@Serializable
data class RefreshResponse(
    val message: String = "",
    @SerialName("newEpisodes") val newEpisodes: Int = 0,
    @SerialName("removedEpisodes") val removedEpisodes: Int = 0
)

// ---------- Episodes ----------

@Serializable
data class ChapterDto(
    val startTime: Double = 0.0,
    val title: String = ""
)

@Serializable
data class EpisodeRowDto(
    val id: Int,
    @SerialName("podcast_id") val podcastId: Int,
    val guid: String = "",
    val title: String,
    val description: String? = null,
    @SerialName("audio_url") val audioUrl: String,
    @SerialName("image_url") val imageUrl: String? = null,
    @SerialName("chapters_json") val chaptersJson: String? = null,
    val duration: Int? = null,
    @SerialName("file_size_bytes") val fileSizeBytes: Long? = null,
    @SerialName("pub_date") val pubDate: String? = null,
    @SerialName("created_at") val createdAt: String? = null,
    @SerialName("updated_at") val updatedAt: String? = null,
    @SerialName("current_time") val currentTime: Double? = null,
    @SerialName("progress_duration") val progressDuration: Double? = null,
    val completed: Int? = null,
    @SerialName("podcast_title") val podcastTitle: String? = null,
    @SerialName("podcast_image") val podcastImage: String? = null,
    @SerialName("listen_later_added") val listenLaterAdded: String? = null
)

@Serializable
data class DeletedEpisodeDto(
    val id: Int,
    @SerialName("podcast_id") val podcastId: Int? = null,
    @SerialName("deleted_at") val deletedAt: String? = null
)

// ---------- Listen later ----------

@Serializable
data class ListenLaterRowDto(
    @SerialName("episode_id") val episodeId: Int,
    @SerialName("added_at") val addedAt: String? = null,
    @SerialName("podcast_id") val podcastId: Int? = null
)

@Serializable
data class DeletedListenLaterDto(
    @SerialName("episode_id") val episodeId: Int,
    @SerialName("deleted_at") val deletedAt: String? = null
)

@Serializable
data class ListenLaterAck(
    val message: String = "",
    @SerialName("episodeId") val episodeId: Int,
    val present: Boolean,
    @SerialName("addedAt") val addedAt: String? = null,
    @SerialName("lastUpdated") val lastUpdated: String? = null
)

@Serializable
data class ListenLaterStatusResponse(val isInListenLater: Boolean = false)

// ---------- Progress ----------

@Serializable
data class SaveProgressRequest(
    val episodeId: Int,
    val currentTime: Double,
    val duration: Double,
    @SerialName("clientMutationId") val clientMutationId: String? = null,
    @SerialName("clientUpdatedAt") val clientUpdatedAt: String? = null,
    val deviceId: String? = null,
    val sessionId: String? = null
)

@Serializable
data class ProgressRowDto(
    val id: Int? = null,
    @SerialName("episode_id") val episodeId: Int,
    @SerialName("current_time") val currentTime: Double? = null,
    val duration: Double? = null,
    val completed: Int? = null,
    @SerialName("last_updated") val lastUpdated: String? = null,
    @SerialName("last_client_updated_at") val lastClientUpdatedAt: String? = null
)

@Serializable
data class DeletedProgressDto(
    @SerialName("episode_id") val episodeId: Int,
    @SerialName("deleted_at") val deletedAt: String? = null
)

@Serializable
data class ProgressMutationAck(
    val message: String = "",
    @SerialName("episodeId") val episodeId: Int,
    @SerialName("currentTime") val currentTime: Double = 0.0,
    @SerialName("duration") val duration: Double = 0.0,
    @SerialName("completed") val completed: Boolean = false,
    @SerialName("deleted") val deleted: Boolean = false,
    @SerialName("lastUpdated") val lastUpdated: String? = null
)

// ---------- Search / charts ----------

@Serializable
data class SearchHitDto(
    val title: String,
    val author: String = "",
    @SerialName("feedUrl") val feedUrl: String,
    val image: String? = null,
    @SerialName("isSubscribed") val isSubscribed: Boolean = false,
    @SerialName("subscribedPodcastId") val subscribedPodcastId: Int? = null
)

@Serializable
data class SearchResponse(val results: List<SearchHitDto> = emptyList())

@Serializable
data class ChartOptionDto(val value: String, val label: String)

@Serializable
data class ChartsOptionsResponse(
    val countries: List<ChartOptionDto> = emptyList(),
    val categories: List<ChartOptionDto> = emptyList()
)

@Serializable
data class ChartResultDto(
    val rank: Int,
    @SerialName("podcastId") val podcastId: Int,
    val title: String,
    val author: String = "",
    val description: String? = null,
    @SerialName("feedUrl") val feedUrl: String? = null,
    val image: String? = null,
    val category: String? = null,
    @SerialName("isSubscribed") val isSubscribed: Boolean = false
)

@Serializable
data class ChartsResponse(
    val country: String,
    val category: String,
    val limit: Int,
    @SerialName("fetchedAt") val fetchedAt: String,
    val results: List<ChartResultDto> = emptyList()
)

// ---------- Settings ----------

@Serializable
data class LanguageResponse(val language: String = "de")

@Serializable
data class UpdateLanguageRequest(val language: String)

@Serializable
data class DeviceNameResponse(
    val deviceName: String,
    val defaultDeviceName: String,
    val isCustom: Boolean = false
)

@Serializable
data class UpdateDeviceNameRequest(
    val deviceId: String,
    val clientType: String = "android",
    val deviceName: String
)

@Serializable
data class PlaybackResponse(
    @SerialName("completionThresholdPercent") val completionThresholdPercent: Int = 95,
    @SerialName("defaultPlaybackRate") val defaultPlaybackRate: Float = 1.0f
)

@Serializable
data class UpdatePlaybackRequest(
    @SerialName("completionThresholdPercent") val completionThresholdPercent: Int? = null,
    @SerialName("defaultPlaybackRate") val defaultPlaybackRate: Float? = null
)

// ---------- Sync ----------

@Serializable
data class FullSyncResponse(
    val podcasts: List<PodcastRowDto> = emptyList(),
    val episodes: List<EpisodeRowDto> = emptyList(),
    val progress: List<ProgressRowDto> = emptyList(),
    @SerialName("listenLater") val listenLater: List<ListenLaterRowDto> = emptyList(),
    @SerialName("serverTimestamp") val serverTimestamp: String
)

@Serializable
data class ModifiedDeletedPodcasts(
    val modified: List<PodcastRowDto> = emptyList(),
    val deleted: List<DeletedPodcastDto> = emptyList()
)

@Serializable
data class ModifiedDeletedEpisodes(
    val modified: List<EpisodeRowDto> = emptyList(),
    val deleted: List<DeletedEpisodeDto> = emptyList(),
    val hasMore: Boolean = false,
    val nextOffset: Int? = null,
    val nextAfterId: Int? = null,
    val totalModified: Int = 0,
    val limit: Int = 0,
    val offset: Int = 0
)

@Serializable
data class ModifiedDeletedProgress(
    val modified: List<ProgressRowDto> = emptyList(),
    val deleted: List<DeletedProgressDto> = emptyList()
)

@Serializable
data class ModifiedDeletedListenLater(
    val modified: List<ListenLaterRowDto> = emptyList(),
    val deleted: List<DeletedListenLaterDto> = emptyList()
)

@Serializable
data class DeltaSyncResponse(
    val podcasts: ModifiedDeletedPodcasts = ModifiedDeletedPodcasts(),
    val episodes: ModifiedDeletedEpisodes = ModifiedDeletedEpisodes(),
    val progress: ModifiedDeletedProgress = ModifiedDeletedProgress(),
    @SerialName("listenLater") val listenLater: ModifiedDeletedListenLater = ModifiedDeletedListenLater(),
    @SerialName("serverTimestamp") val serverTimestamp: String
)
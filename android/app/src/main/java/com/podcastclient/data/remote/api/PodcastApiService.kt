package com.podcastclient.data.remote.api

import com.podcastclient.data.remote.dto.ChartsResponse
import com.podcastclient.data.remote.dto.ChartsOptionsResponse
import com.podcastclient.data.remote.dto.DeltaSyncResponse
import com.podcastclient.data.remote.dto.EpisodeRowDto
import com.podcastclient.data.remote.dto.FullSyncResponse
import com.podcastclient.data.remote.dto.ListenLaterAck
import com.podcastclient.data.remote.dto.ListenLaterStatusResponse
import com.podcastclient.data.remote.dto.MessageResponse
import com.podcastclient.data.remote.dto.PodcastRowDto
import com.podcastclient.data.remote.dto.RefreshResponse
import com.podcastclient.data.remote.dto.SearchResponse
import com.podcastclient.data.remote.dto.SubscribeRequest
import com.podcastclient.data.remote.dto.SubscribeResponse
import com.podcastclient.data.remote.dto.UpdatePodcastRequest
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.PATCH
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/**
 * Retrofit interface for everything under the dynamic server base. Endpoints use paths
 * relative to the server root (e.g. `api/podcasts/...`) so the [DynamicBaseUrlInterceptor]
 * can swap the host without touching the path.
 */
interface PodcastApiService {

    @GET("api/podcasts")
    suspend fun listPodcasts(): List<PodcastRowDto>

    @GET("api/podcasts/{id}")
    suspend fun getPodcast(@Path("id") id: Int): PodcastRowDto

    @PATCH("api/podcasts/{id}")
    suspend fun updatePodcast(
        @Path("id") id: Int,
        @Body body: UpdatePodcastRequest
    ): PodcastRowDto

    @DELETE("api/podcasts/{id}")
    suspend fun unsubscribe(@Path("id") id: Int): MessageResponse

    @GET("api/podcasts/{id}/episodes")
    suspend fun getEpisodesForPodcast(@Path("id") id: Int): List<EpisodeRowDto>

    @POST("api/podcasts/{id}/refresh")
    suspend fun refreshPodcast(@Path("id") id: Int): RefreshResponse

    @POST("api/podcasts/refresh-all")
    suspend fun refreshAll(): MessageResponse

    @POST("api/podcasts/subscribe")
    suspend fun subscribe(@Body body: SubscribeRequest): SubscribeResponse

    @GET("api/podcasts/recent")
    suspend fun recent(
        @Query("limit") limit: Int,
        @Query("offset") offset: Int = 0
    ): List<EpisodeRowDto>

    @GET("api/podcasts/continue-listening")
    suspend fun continueListening(@Query("limit") limit: Int): List<EpisodeRowDto>

    @GET("api/podcasts/completed")
    suspend fun completed(@Query("limit") limit: Int): List<EpisodeRowDto>

    @GET("api/podcasts/listen-later")
    suspend fun listenLater(@Query("limit") limit: Int): List<EpisodeRowDto>

    @POST("api/podcasts/listen-later/{episodeId}")
    suspend fun addListenLater(
        @Path("episodeId") episodeId: Int,
        @Query("clientMutationId") clientMutationId: String? = null
    ): ListenLaterAck

    @DELETE("api/podcasts/listen-later/{episodeId}")
    suspend fun removeListenLater(
        @Path("episodeId") episodeId: Int,
        @Query("clientMutationId") clientMutationId: String? = null
    ): ListenLaterAck

    @GET("api/podcasts/listen-later/{episodeId}/status")
    suspend fun listenLaterStatus(@Path("episodeId") episodeId: Int): ListenLaterStatusResponse

    @GET("api/podcasts/search")
    suspend fun search(
        @Query("query") query: String,
        @Query("limit") limit: Int
    ): SearchResponse

    @GET("api/podcasts/charts/options")
    suspend fun chartsOptions(): ChartsOptionsResponse

    @GET("api/podcasts/charts")
    suspend fun charts(
        @Query("country") country: String,
        @Query("category") category: String,
        @Query("limit") limit: Int
    ): ChartsResponse

    @GET("api/podcasts/sync/full")
    suspend fun fullSync(): FullSyncResponse

    @GET("api/podcasts/sync")
    suspend fun deltaSync(
        @Query("since") since: String,
        @Query("until") until: String? = null,
        @Query("episodeLimit") episodeLimit: Int = 500,
        @Query("episodeOffset") episodeOffset: Int = 0,
        @Query("episodeAfterId") episodeAfterId: Int? = null
    ): DeltaSyncResponse
}
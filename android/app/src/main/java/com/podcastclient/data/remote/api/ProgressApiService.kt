package com.podcastclient.data.remote.api

import com.podcastclient.data.remote.dto.ProgressMutationAck
import com.podcastclient.data.remote.dto.ProgressRowDto
import com.podcastclient.data.remote.dto.SaveProgressRequest
import retrofit2.http.Body
import retrofit2.http.DELETE
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

/** Retrofit interface for everything under `api/progress`. The base URL is rewritten dynamically. */
interface ProgressApiService {

    @POST("api/progress/save")
    suspend fun saveProgress(@Body body: SaveProgressRequest): ProgressMutationAck

    @GET("api/progress/{episodeId}")
    suspend fun getProgress(@Path("episodeId") episodeId: Int): ProgressRowDto?

    @DELETE("api/progress/{episodeId}")
    suspend fun resetProgress(
        @Path("episodeId") episodeId: Int,
        @Query("clientMutationId") clientMutationId: String? = null,
        @Query("clientUpdatedAt") clientUpdatedAt: String? = null
    ): ProgressMutationAck
}
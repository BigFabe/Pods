package com.podcastclient.data.remote

import com.podcastclient.data.repository.SettingsRepository
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Interceptor
import okhttp3.Response
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Rewrites the host/scheme/port of every outgoing request to whatever the user configured as
 * the server URL. Retrofit is created with a dummy base URL (`http://localhost:3001/`), and all
 * endpoint paths are relative (e.g. `api/podcasts/...`), so the interceptor is the only thing
 * that actually targets the configured server.
 */
@Singleton
class DynamicBaseUrlInterceptor @Inject constructor(
    private val settingsRepository: SettingsRepository
) : Interceptor {

    override fun intercept(chain: Interceptor.Chain): Response {
        val original = chain.request()
        val originalUrl = original.url

        val serverUrl = runCatching {
            runBlocking { settingsRepository.serverUrl.first() }
        }.getOrNull().orEmpty().trim().trimEnd('/')

        if (serverUrl.isBlank()) {
            return chain.proceed(original)
        }

        val target = serverUrl.toHttpUrlOrNull() ?: return chain.proceed(original)

        val newUrl = originalUrl.newBuilder()
            .scheme(target.scheme)
            .host(target.host)
            .port(target.port)
            .build()

        val newRequest = original.newBuilder().url(newUrl).build()
        return chain.proceed(newRequest)
    }
}
package com.podcastclient.ui.screens.addPodcast

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.domain.model.ChartOption
import com.podcastclient.domain.model.Podcast
import com.podcastclient.domain.model.PodcastChartResult
import com.podcastclient.domain.model.PodcastSearchResult
import com.podcastclient.domain.repository.PodcastRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import retrofit2.HttpException
import java.net.URI
import javax.inject.Inject

data class AddPodcastUiState(
    val query: String = "",
    val isSubscribing: Boolean = false,
    val subscribingFeedUrl: String? = null,
    val error: String? = null,
    val searchResults: List<PodcastSearchResult> = emptyList(),
    val searchPerformed: Boolean = false,
    val isSearching: Boolean = false,
    val searchError: String? = null,
    val chartCountries: List<ChartOption> = DEFAULT_COUNTRY_OPTIONS,
    val chartCategories: List<ChartOption> = DEFAULT_CATEGORY_OPTIONS,
    val selectedChartCountry: String = DEFAULT_COUNTRY_OPTIONS.first().value,
    val selectedChartCategory: String = DEFAULT_CATEGORY_OPTIONS.first().value,
    val chartResults: List<PodcastChartResult> = emptyList(),
    val isLoadingCharts: Boolean = true,
    val chartError: String? = null,
    val subscribedPodcastIdsByFeedUrl: Map<String, Int> = emptyMap()
)

private const val SEARCH_DEBOUNCE_MS = 350L
private const val SEARCH_LIMIT = 12
private const val CHARTS_LIMIT = 100
private const val MIN_SEARCH_QUERY_LENGTH = 2

private val DEFAULT_COUNTRY_OPTIONS = listOf(
    ChartOption(value = "de", label = "Deutschland"),
    ChartOption(value = "us", label = "United States"),
    ChartOption(value = "gb", label = "United Kingdom")
)

private val DEFAULT_CATEGORY_OPTIONS = listOf(
    ChartOption(value = "all", label = "Alle Kategorien"),
    ChartOption(value = "1303", label = "Comedy"),
    ChartOption(value = "1489", label = "Nachrichten")
)

@HiltViewModel
class AddPodcastViewModel @Inject constructor(
    private val podcastRepository: PodcastRepository
) : ViewModel() {

    private val _uiState = MutableStateFlow(AddPodcastUiState())
    val uiState: StateFlow<AddPodcastUiState> = _uiState.asStateFlow()

    init {
        observeSubscribedPodcasts()
        observeSearchQuery()
        loadChartOptions()
        loadCharts()
    }

    fun updateQuery(value: String) {
        val trimmed = value.trim()
        val shouldClearSearch = trimmed.isBlank() || isLikelyFeedUrl(trimmed) || trimmed.length < MIN_SEARCH_QUERY_LENGTH

        _uiState.update {
            it.copy(
                query = value,
                error = null,
                searchResults = if (shouldClearSearch) emptyList() else it.searchResults,
                searchPerformed = if (shouldClearSearch) false else it.searchPerformed,
                isSearching = if (shouldClearSearch) false else it.isSearching,
                searchError = if (shouldClearSearch) null else it.searchError
            )
        }
    }

    fun updateSelectedChartCountry(country: String) {
        if (_uiState.value.selectedChartCountry == country) {
            return
        }

        _uiState.update { it.copy(selectedChartCountry = country) }
        loadCharts()
    }

    fun updateSelectedChartCategory(category: String) {
        if (_uiState.value.selectedChartCategory == category) {
            return
        }

        _uiState.update { it.copy(selectedChartCategory = category) }
        loadCharts()
    }

    fun retryCharts() {
        loadCharts()
    }

    fun subscribeFromInput(onSuccess: (Int) -> Unit) {
        val url = _uiState.value.query.trim()

        if (url.isBlank()) {
            _uiState.update { it.copy(error = "Bitte gib eine Feed-URL oder einen Podcastnamen ein") }
            return
        }

        if (!isLikelyFeedUrl(url)) {
            _uiState.update {
                it.copy(error = "Waehle einen Podcast aus der Suche oder gib eine direkte Feed-URL ein")
            }
            return
        }

        subscribeToFeed(url, onSuccess)
    }

    fun subscribeToFeed(feedUrl: String, onSuccess: (Int) -> Unit) {
        val existingPodcastId = findSubscribedPodcastId(feedUrl)
        if (existingPodcastId != null) {
            onSuccess(existingPodcastId)
            return
        }

        viewModelScope.launch {
            _uiState.update {
                it.copy(
                    isSubscribing = true,
                    subscribingFeedUrl = feedUrl,
                    error = null
                )
            }
            try {
                val podcast = podcastRepository.subscribe(feedUrl)
                onSuccess(podcast.id)
            } catch (e: CancellationException) {
                throw e
            } catch (e: HttpException) {
                if (e.code() == 409) {
                    val podcastId = syncAndResolvePodcastId(feedUrl)
                    if (podcastId != null) {
                        onSuccess(podcastId)
                    } else {
                        _uiState.update {
                            it.copy(error = "Podcast ist bereits auf dem Server abonniert, konnte lokal aber nicht gefunden werden")
                        }
                    }
                } else {
                    _uiState.update { it.copy(error = "Podcast konnte nicht hinzugefuegt werden") }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message ?: "Podcast konnte nicht hinzugefuegt werden") }
            } finally {
                _uiState.update {
                    it.copy(
                        isSubscribing = false,
                        subscribingFeedUrl = null
                    )
                }
            }
        }
    }

    private fun observeSubscribedPodcasts() {
        viewModelScope.launch {
            podcastRepository.getPodcasts().collect { podcasts ->
                _uiState.update {
                    it.copy(subscribedPodcastIdsByFeedUrl = buildSubscribedPodcastMap(podcasts))
                }
            }
        }
    }

    @OptIn(FlowPreview::class)
    private fun observeSearchQuery() {
        viewModelScope.launch {
            uiState
                .map { it.query.trim() }
                .distinctUntilChanged()
                .debounce(SEARCH_DEBOUNCE_MS)
                .collectLatest { query ->
                    when {
                        query.isBlank() || isLikelyFeedUrl(query) || query.length < MIN_SEARCH_QUERY_LENGTH -> {
                            _uiState.update {
                                it.copy(
                                    searchResults = emptyList(),
                                    searchPerformed = false,
                                    isSearching = false,
                                    searchError = null
                                )
                            }
                        }

                        else -> performSearch(query)
                    }
                }
        }
    }

    private suspend fun performSearch(query: String) {
        _uiState.update {
            it.copy(
                isSearching = true,
                searchError = null,
                searchPerformed = false
            )
        }

        try {
            val results = podcastRepository.search(query = query, limit = SEARCH_LIMIT)
            _uiState.update { currentState ->
                if (currentState.query.trim() != query) {
                    currentState
                } else {
                    currentState.copy(
                        searchResults = results,
                        searchPerformed = true,
                        isSearching = false,
                        searchError = null
                    )
                }
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            _uiState.update { currentState ->
                if (currentState.query.trim() != query) {
                    currentState
                } else {
                    currentState.copy(
                        searchResults = emptyList(),
                        searchPerformed = true,
                        isSearching = false,
                        searchError = "Podcastsuche fehlgeschlagen"
                    )
                }
            }
        }
    }

    private fun loadChartOptions() {
        viewModelScope.launch {
            try {
                val options = podcastRepository.getChartOptions()
                _uiState.update { currentState ->
                    currentState.copy(
                        chartCountries = if (options.countries.isNotEmpty()) options.countries else currentState.chartCountries,
                        chartCategories = if (options.categories.isNotEmpty()) options.categories else currentState.chartCategories
                    )
                }
            } catch (_: Exception) {
                // Keep bundled defaults when chart options are temporarily unavailable.
            }
        }
    }

    private fun loadCharts() {
        viewModelScope.launch {
            val currentState = _uiState.value
            _uiState.update { it.copy(isLoadingCharts = true, chartError = null) }

            try {
                val charts = podcastRepository.getCharts(
                    country = currentState.selectedChartCountry,
                    category = currentState.selectedChartCategory,
                    limit = CHARTS_LIMIT
                )

                _uiState.update {
                    it.copy(
                        chartResults = charts.results,
                        isLoadingCharts = false,
                        chartError = null
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _uiState.update {
                    it.copy(
                        chartResults = emptyList(),
                        isLoadingCharts = false,
                        chartError = "Podcast-Charts konnten nicht geladen werden"
                    )
                }
            }
        }
    }

    private suspend fun syncAndResolvePodcastId(feedUrl: String): Int? {
        podcastRepository.syncFromServer(forceFullSync = false)
        val subscribedMap = buildSubscribedPodcastMap(podcastRepository.getPodcasts().first())
        _uiState.update { it.copy(subscribedPodcastIdsByFeedUrl = subscribedMap) }
        return subscribedMap[feedUrl.trim()] ?: subscribedMap[normalizeFeedUrl(feedUrl)]
    }

    private fun findSubscribedPodcastId(feedUrl: String): Int? {
        val normalized = normalizeFeedUrl(feedUrl)
        return _uiState.value.subscribedPodcastIdsByFeedUrl[feedUrl.trim()]
            ?: _uiState.value.subscribedPodcastIdsByFeedUrl[normalized]
    }

    private fun buildSubscribedPodcastMap(podcasts: List<Podcast>): Map<String, Int> {
        val subscribed = LinkedHashMap<String, Int>()
        for (podcast in podcasts) {
            val rawFeedUrl = podcast.feedUrl.trim()
            if (rawFeedUrl.isEmpty()) {
                continue
            }

            subscribed.putIfAbsent(rawFeedUrl, podcast.id)
            subscribed.putIfAbsent(normalizeFeedUrl(rawFeedUrl), podcast.id)
        }
        return subscribed
    }

    private fun isLikelyFeedUrl(value: String): Boolean {
        return try {
            val uri = URI(value)
            uri.scheme == "http" || uri.scheme == "https"
        } catch (_: Exception) {
            false
        }
    }

    private fun normalizeFeedUrl(value: String): String {
        val trimmedValue = value.trim()

        return try {
            val uri = URI(trimmedValue)
            val normalizedPath = uri.path?.let { path ->
                if (path != "/" && path.endsWith('/')) path.dropLast(1) else path
            }
            URI(
                uri.scheme,
                uri.userInfo,
                uri.host,
                uri.port,
                normalizedPath,
                uri.query,
                uri.fragment
            ).toString()
        } catch (_: Exception) {
            trimmedValue
        }
    }
}

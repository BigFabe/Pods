package com.podcastclient.ui.screens.addPodcast

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.podcastclient.R
import com.podcastclient.domain.model.ChartOption
import com.podcastclient.domain.model.Podcast
import com.podcastclient.domain.model.PodcastChartResult
import com.podcastclient.domain.model.PodcastSearchResult
import com.podcastclient.domain.repository.PodcastRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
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
    val chartCountries: List<ChartOption> = emptyList(),
    val chartCategories: List<ChartOption> = emptyList(),
    val selectedChartCountry: String = "de",
    val selectedChartCategory: String = "all",
    val chartResults: List<PodcastChartResult> = emptyList(),
    val isLoadingCharts: Boolean = true,
    val chartError: String? = null,
    val subscribedPodcastIdsByFeedUrl: Map<String, Int> = emptyMap()
)

private const val SEARCH_DEBOUNCE_MS = 350L
private const val SEARCH_LIMIT = 12
private const val CHARTS_LIMIT = 100
private const val MIN_SEARCH_QUERY_LENGTH = 2

@HiltViewModel
class AddPodcastViewModel @Inject constructor(
    private val podcastRepository: PodcastRepository,
    @ApplicationContext private val context: Context
) : ViewModel() {

    private val defaultCountryOptions = listOf(
        ChartOption(value = "de", label = context.getString(R.string.add_podcast_country_germany)),
        ChartOption(value = "us", label = context.getString(R.string.add_podcast_country_united_states)),
        ChartOption(value = "gb", label = context.getString(R.string.add_podcast_country_united_kingdom))
    )
    private val defaultCategoryOptions = listOf(
        ChartOption(value = "all", label = context.getString(R.string.add_podcast_category_all)),
        ChartOption(value = "1303", label = context.getString(R.string.add_podcast_category_comedy)),
        ChartOption(value = "1489", label = context.getString(R.string.add_podcast_category_news))
    )

    private val _uiState = MutableStateFlow(
        AddPodcastUiState(
            chartCountries = defaultCountryOptions,
            chartCategories = defaultCategoryOptions,
            selectedChartCountry = defaultCountryOptions.first().value,
            selectedChartCategory = defaultCategoryOptions.first().value
        )
    )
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
            _uiState.update { it.copy(error = context.getString(R.string.add_podcast_error_empty_input)) }
            return
        }

        if (!isLikelyFeedUrl(url)) {
            _uiState.update {
                it.copy(error = context.getString(R.string.add_podcast_error_choose_search_or_feed))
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
                            it.copy(error = context.getString(R.string.add_podcast_error_already_subscribed_missing_local))
                        }
                    }
                } else {
                    _uiState.update { it.copy(error = context.getString(R.string.add_podcast_error_add_failed)) }
                }
            } catch (e: Exception) {
                _uiState.update { it.copy(error = e.message ?: context.getString(R.string.add_podcast_error_add_failed)) }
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
                        searchError = context.getString(R.string.add_podcast_error_search_failed)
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
                        chartCategories = if (options.categories.isNotEmpty()) options.categories else currentState.chartCategories,
                        selectedChartCountry = if (options.countries.any { option -> option.value == currentState.selectedChartCountry }) {
                            currentState.selectedChartCountry
                        } else {
                            (options.countries.firstOrNull() ?: currentState.chartCountries.firstOrNull())?.value
                                ?: currentState.selectedChartCountry
                        },
                        selectedChartCategory = if (options.categories.any { option -> option.value == currentState.selectedChartCategory }) {
                            currentState.selectedChartCategory
                        } else {
                            (options.categories.firstOrNull() ?: currentState.chartCategories.firstOrNull())?.value
                                ?: currentState.selectedChartCategory
                        }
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
                        chartError = context.getString(R.string.add_podcast_error_charts_failed)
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

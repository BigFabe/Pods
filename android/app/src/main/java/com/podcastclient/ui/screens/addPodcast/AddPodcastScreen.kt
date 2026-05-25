package com.podcastclient.ui.screens.addPodcast

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.OpenInNew
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import coil.compose.AsyncImage
import com.podcastclient.R
import com.podcastclient.domain.model.ChartOption
import com.podcastclient.domain.model.PodcastChartResult
import com.podcastclient.ui.components.HtmlDescription
import java.net.URI

private const val MIN_SEARCH_QUERY_LENGTH = 2

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AddPodcastScreen(
    onBackClick: () -> Unit,
    onPodcastAdded: (Int) -> Unit,
    viewModel: AddPodcastViewModel = hiltViewModel()
) {
    val uiState by viewModel.uiState.collectAsState()
    val trimmedQuery = uiState.query.trim()
    val isInputFeedUrl = remember(trimmedQuery) { isLikelyFeedUrl(trimmedQuery) }
    val showSearchSection = !isInputFeedUrl && (
        trimmedQuery.length >= MIN_SEARCH_QUERY_LENGTH
            || uiState.isSearching
            || uiState.searchPerformed
            || uiState.searchError != null
    )

    var selectedChart by remember { mutableStateOf<PodcastChartResult?>(null) }

    if (selectedChart != null) {
        AlertDialog(
            onDismissRequest = { selectedChart = null },
            title = { Text(selectedChart?.title ?: stringResource(R.string.common_podcast)) },
            text = {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 320.dp)
                        .verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    selectedChart?.author
                        ?.takeIf { it.isNotBlank() }
                        ?.let { author ->
                            Text(
                                text = author,
                                style = MaterialTheme.typography.titleSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }

                    HtmlDescription(
                        html = selectedChart?.description ?: stringResource(R.string.common_no_description_available)
                    )
                }
            },
            confirmButton = {
                TextButton(onClick = { selectedChart = null }) {
                    Text(stringResource(R.string.common_close))
                }
            }
        )
    }

    Scaffold(
        topBar = {
            LargeTopAppBar(
                title = { Text(stringResource(R.string.add_podcast_title)) },
                navigationIcon = {
                    IconButton(onClick = onBackClick) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = stringResource(R.string.common_back))
                    }
                }
            )
        }
    ) { paddingValues ->
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(paddingValues),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            item {
                SearchInputCard(
                    uiState = uiState,
                    isInputFeedUrl = isInputFeedUrl,
                    onQueryChange = viewModel::updateQuery,
                    onSubscribeClick = { viewModel.subscribeFromInput(onPodcastAdded) }
                )
            }

            if (showSearchSection) {
                item {
                    SectionIntro(
                        title = stringResource(R.string.add_podcast_search_results),
                        subtitle = stringResource(R.string.add_podcast_search_subtitle)
                    )
                }

                when {
                    uiState.isSearching -> {
                        item {
                            StatusCard(message = stringResource(R.string.add_podcast_searching)) {
                                CircularProgressIndicator()
                            }
                        }
                    }

                    uiState.searchError != null -> {
                        item {
                            StatusCard(message = uiState.searchError ?: stringResource(R.string.add_podcast_search_failed))
                        }
                    }

                    uiState.searchPerformed && uiState.searchResults.isEmpty() -> {
                        item {
                            StatusCard(message = stringResource(R.string.add_podcast_no_results))
                        }
                    }

                    else -> {
                        items(uiState.searchResults, key = { it.feedUrl }) { result ->
                            val localPodcastId = findSubscribedPodcastId(
                                subscribedPodcastIdsByFeedUrl = uiState.subscribedPodcastIdsByFeedUrl,
                                feedUrl = result.feedUrl
                            )
                            val isPending = uiState.subscribingFeedUrl == result.feedUrl

                            DiscoveryResultCard(
                                title = result.title,
                                author = result.author,
                                supportingText = result.feedUrl,
                                imageUrl = result.imageUrl,
                                actionLabel = when {
                                    isPending -> stringResource(R.string.add_podcast_adding)
                                    localPodcastId != null -> stringResource(R.string.common_open)
                                    else -> stringResource(R.string.add_podcast_subscribe)
                                },
                                actionIcon = if (localPodcastId != null) Icons.AutoMirrored.Filled.OpenInNew else Icons.Default.Add,
                                actionEnabled = !uiState.isSubscribing,
                                onActionClick = {
                                    if (localPodcastId != null) {
                                        onPodcastAdded(localPodcastId)
                                    } else {
                                        viewModel.subscribeToFeed(result.feedUrl, onPodcastAdded)
                                    }
                                }
                            )
                        }
                    }
                }
            }

            item {
                ChartsHeaderCard(
                    countries = uiState.chartCountries,
                    categories = uiState.chartCategories,
                    selectedCountry = uiState.selectedChartCountry,
                    selectedCategory = uiState.selectedChartCategory,
                    onCountrySelected = viewModel::updateSelectedChartCountry,
                    onCategorySelected = viewModel::updateSelectedChartCategory,
                    filtersEnabled = !uiState.isLoadingCharts && !uiState.isSubscribing
                )
            }

            when {
                uiState.isLoadingCharts -> {
                    item {
                        StatusCard(message = stringResource(R.string.add_podcast_topcharts_loading)) {
                            CircularProgressIndicator()
                        }
                    }
                }

                uiState.chartError != null -> {
                    item {
                        StatusCard(message = uiState.chartError ?: stringResource(R.string.add_podcast_charts_failed)) {
                            Button(onClick = viewModel::retryCharts) {
                                Text(stringResource(R.string.common_retry))
                            }
                        }
                    }
                }

                else -> {
                    items(
                        items = uiState.chartResults,
                        key = { result -> "${result.podcastId}-${result.rank}" }
                    ) { result ->
                        val localPodcastId = findSubscribedPodcastId(
                            subscribedPodcastIdsByFeedUrl = uiState.subscribedPodcastIdsByFeedUrl,
                            feedUrl = result.feedUrl
                        )
                        val isPending = result.feedUrl != null && uiState.subscribingFeedUrl == result.feedUrl
                        val hasFeedUrl = !result.feedUrl.isNullOrBlank()

                        DiscoveryResultCard(
                            title = "#${result.rank} ${result.title}",
                            author = result.author,
                            supportingText = result.category ?: stringResource(R.string.common_podcast),
                            imageUrl = result.imageUrl,
                            actionLabel = when {
                                !hasFeedUrl -> stringResource(R.string.common_no_feed)
                                isPending -> stringResource(R.string.add_podcast_adding)
                                result.isSubscribed || localPodcastId != null -> stringResource(R.string.common_open)
                                else -> stringResource(R.string.add_podcast_subscribe)
                            },
                            actionIcon = if (result.isSubscribed || localPodcastId != null) Icons.AutoMirrored.Filled.OpenInNew else Icons.Default.Add,
                            actionEnabled = hasFeedUrl && !uiState.isSubscribing,
                            onActionClick = {
                                if (localPodcastId != null) {
                                    onPodcastAdded(localPodcastId)
                                } else if (result.feedUrl != null) {
                                    val feedUrl = result.feedUrl
                                    viewModel.subscribeToFeed(feedUrl, onPodcastAdded)
                                }
                            },
                            onCardClick = {
                                if (!result.description.isNullOrBlank() || result.author.isNotBlank()) {
                                    selectedChart = result
                                }
                            }
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun SearchInputCard(
    uiState: AddPodcastUiState,
    isInputFeedUrl: Boolean,
    onQueryChange: (String) -> Unit,
    onSubscribeClick: () -> Unit
) {
    Card {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(
                text = stringResource(R.string.add_podcast_input_title),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold
            )
            Text(
                text = stringResource(R.string.add_podcast_input_copy),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            OutlinedTextField(
                value = uiState.query,
                onValueChange = onQueryChange,
                modifier = Modifier.fillMaxWidth(),
                label = { Text(stringResource(R.string.add_podcast_input_label)) },
                placeholder = { Text(stringResource(R.string.add_podcast_input_placeholder)) },
                leadingIcon = {
                    Icon(
                        imageVector = if (isInputFeedUrl) Icons.Default.Add else Icons.Default.Search,
                        contentDescription = null
                    )
                },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    keyboardType = if (isInputFeedUrl) KeyboardType.Uri else KeyboardType.Text,
                    imeAction = ImeAction.Search
                ),
                keyboardActions = KeyboardActions(
                    onSearch = {
                        if (isInputFeedUrl) {
                            onSubscribeClick()
                        }
                    }
                ),
                enabled = !uiState.isSubscribing,
                isError = uiState.error != null,
                supportingText = {
                    Text(
                        text = when {
                            uiState.error != null -> uiState.error
                            isInputFeedUrl -> stringResource(R.string.add_podcast_input_direct_feed)
                            uiState.query.trim().length in 1 until MIN_SEARCH_QUERY_LENGTH -> stringResource(R.string.add_podcast_input_more_text)
                            else -> stringResource(R.string.add_podcast_input_live_search)
                        }
                    )
                }
            )

            if (isInputFeedUrl) {
                Button(
                    onClick = onSubscribeClick,
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !uiState.isSubscribing
                ) {
                    if (uiState.isSubscribing) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(20.dp),
                            color = MaterialTheme.colorScheme.onPrimary,
                            strokeWidth = 2.dp
                        )
                    } else {
                        Icon(Icons.Default.Add, contentDescription = null)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text(stringResource(R.string.add_podcast_subscribe_feed))
                    }
                }
            }
        }
    }
}

@Composable
private fun SectionIntro(
    title: String,
    subtitle: String
) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = title,
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.SemiBold
        )
        Text(
            text = subtitle,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )
    }
}

@Composable
private fun ChartsHeaderCard(
    countries: List<ChartOption>,
    categories: List<ChartOption>,
    selectedCountry: String,
    selectedCategory: String,
    onCountrySelected: (String) -> Unit,
    onCategorySelected: (String) -> Unit,
    filtersEnabled: Boolean
) {
    Card {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            SectionIntro(
                title = stringResource(R.string.add_podcast_charts_title),
                subtitle = stringResource(R.string.add_podcast_charts_subtitle)
            )

            ChartFilterDropdown(
                label = stringResource(R.string.add_podcast_country),
                selectedValue = selectedCountry,
                options = countries,
                enabled = filtersEnabled,
                onSelected = onCountrySelected
            )

            ChartFilterDropdown(
                label = stringResource(R.string.add_podcast_category),
                selectedValue = selectedCategory,
                options = categories,
                enabled = filtersEnabled,
                onSelected = onCategorySelected
            )
        }
    }
}

@Composable
private fun ChartFilterDropdown(
    label: String,
    selectedValue: String,
    options: List<ChartOption>,
    enabled: Boolean,
    onSelected: (String) -> Unit
) {
    var expanded by remember { mutableStateOf(false) }
    val selectedLabel = options.firstOrNull { it.value == selectedValue }?.label ?: selectedValue

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant
        )

        Box {
            OutlinedButton(
                onClick = { expanded = true },
                modifier = Modifier.fillMaxWidth(),
                enabled = enabled,
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)
            ) {
                Text(
                    text = selectedLabel,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                Icon(Icons.Default.ArrowDropDown, contentDescription = null)
            }

            DropdownMenu(
                expanded = expanded,
                onDismissRequest = { expanded = false }
            ) {
                options.forEach { option ->
                    DropdownMenuItem(
                        text = { Text(option.label) },
                        onClick = {
                            expanded = false
                            onSelected(option.value)
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun DiscoveryResultCard(
    title: String,
    author: String,
    supportingText: String,
    imageUrl: String?,
    actionLabel: String,
    actionIcon: androidx.compose.ui.graphics.vector.ImageVector,
    actionEnabled: Boolean,
    onActionClick: () -> Unit,
    onCardClick: (() -> Unit)? = null
) {
    Card {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .then(
                    if (onCardClick != null) {
                        Modifier.clickable(onClick = onCardClick)
                    } else {
                        Modifier
                    }
                )
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.Top,
                horizontalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                PodcastArtwork(
                    imageUrl = imageUrl,
                    title = title,
                    modifier = Modifier.size(72.dp)
                )

                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        text = title,
                        style = MaterialTheme.typography.titleMedium,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                    if (author.isNotBlank()) {
                        Text(
                            text = author,
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Text(
                        text = supportingText,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            HorizontalDivider()

            OutlinedButton(
                onClick = onActionClick,
                enabled = actionEnabled,
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(actionIcon, contentDescription = null)
                Spacer(modifier = Modifier.width(8.dp))
                Text(actionLabel)
            }
        }
    }
}

@Composable
private fun PodcastArtwork(
    imageUrl: String?,
    title: String,
    modifier: Modifier = Modifier
) {
    Box(
        modifier = modifier
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surfaceVariant),
        contentAlignment = Alignment.Center
    ) {
        if (imageUrl.isNullOrBlank()) {
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.primaryContainer,
                modifier = Modifier.size(36.dp)
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Default.Search, contentDescription = null)
                }
            }
        } else {
            AsyncImage(
                model = imageUrl,
                contentDescription = title,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop
            )
        }
    }
}

@Composable
private fun StatusCard(
    message: String,
    content: @Composable (() -> Unit)? = null
) {
    Card {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            content?.invoke()
            Text(
                text = message,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

private fun findSubscribedPodcastId(
    subscribedPodcastIdsByFeedUrl: Map<String, Int>,
    feedUrl: String?
): Int? {
    if (feedUrl.isNullOrBlank()) {
        return null
    }

    val trimmed = feedUrl.trim()
    val normalized = normalizeFeedUrl(trimmed)
    return subscribedPodcastIdsByFeedUrl[trimmed] ?: subscribedPodcastIdsByFeedUrl[normalized]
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

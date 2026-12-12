package com.podcastclient.ui.components

import androidx.compose.animation.core.tween
import com.podcastclient.ui.theme.Motion
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarScrollBehavior
import androidx.compose.runtime.Composable
import androidx.compose.runtime.produceState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import com.podcastclient.R
import com.podcastclient.domain.model.Episode
import com.podcastclient.domain.model.Podcast
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SearchTopAppBar(
    title: String,
    searchActive: Boolean,
    query: String,
    onQueryChange: (String) -> Unit,
    onSearchClick: () -> Unit,
    onCloseSearch: () -> Unit,
    navigationIcon: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    scrollBehavior: TopAppBarScrollBehavior? = null,
    actions: @Composable () -> Unit = {}
) {
    androidx.activity.compose.BackHandler(enabled = searchActive, onBack = onCloseSearch)
    TopAppBar(
        modifier = modifier,
        title = {
            AnimatedContent(
                targetState = searchActive,
                label = "searchTopAppBar",
                transitionSpec = {
                    fadeIn(tween(180, easing = Motion.EaseOut)) togetherWith
                        fadeOut(tween(140, easing = Motion.EaseOut)) using SizeTransform(clip = false)
                }
            ) { active ->
                if (active) {
                    HeaderSearchField(
                        query = query,
                        onQueryChange = onQueryChange
                    )
                } else {
                    Text(title)
                }
            }
        },
        navigationIcon = navigationIcon,
        actions = {
            if (searchActive) {
                IconButton(onClick = onCloseSearch) {
                    Icon(Icons.Default.Close, contentDescription = stringResource(R.string.common_close))
                }
            } else {
                IconButton(onClick = onSearchClick) {
                    Icon(Icons.Default.Search, contentDescription = stringResource(R.string.common_search))
                }
                actions()
            }
        },
        scrollBehavior = scrollBehavior
    )
}

@Composable
private fun HeaderSearchField(
    query: String,
    onQueryChange: (String) -> Unit
) {
    val focusRequester = androidx.compose.runtime.remember { FocusRequester() }
    val keyboardController = LocalSoftwareKeyboardController.current
    val textStyle = LocalTextStyle.current.copy(
        color = MaterialTheme.colorScheme.onSurface,
        fontSize = MaterialTheme.typography.titleLarge.fontSize,
        lineHeight = MaterialTheme.typography.titleLarge.lineHeight
    )

    LaunchedEffect(Unit) {
        focusRequester.requestFocus()
        keyboardController?.show()
    }

    BasicTextField(
        value = query,
        onValueChange = onQueryChange,
        modifier = Modifier
            .fillMaxWidth()
            .focusRequester(focusRequester),
        singleLine = true,
        textStyle = textStyle,
        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
        decorationBox = { innerTextField ->
            Box(modifier = Modifier.fillMaxWidth()) {
                if (query.isBlank()) {
                    Text(
                        text = stringResource(R.string.common_search),
                        style = textStyle,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                innerTextField()
            }
        }
    )
}

@Composable
fun <T> rememberSearchResults(items: List<T>, query: String, score: (T, String) -> Int?): List<T> {
    if (query.isBlank()) return items
    return produceState<List<T>>(initialValue = emptyList(), key1 = items, key2 = query) {
        value = withContext(Dispatchers.Default) {
            items.mapNotNull { item ->
                ensureActive()
                score(item, query)?.let { it to item }
            }.sortedBy { it.first }.map { it.second }
        }
    }.value
}

fun Podcast.matchesSearch(query: String): Boolean = searchScore(query) != null

fun Episode.matchesSearch(query: String): Boolean = searchScore(query) != null

fun Podcast.searchScore(query: String): Int? {
    return weightedScore(
        query = query,
        fields = listOf(
            0 to title,
            60 to author,
            100 to description,
            120 to feedUrl
        )
    )
}

fun Episode.searchScore(query: String): Int? {
    return weightedScore(
        query = query,
        fields = listOf(
            0 to title,
            50 to podcastTitle,
            100 to description,
            120 to pubDate
        )
    )
}

private fun weightedScore(query: String, fields: List<Pair<Int, String?>>): Int? {
    val normalizedQuery = query.searchNormalize()
    if (normalizedQuery.isBlank()) return 0
    return fields.minOfOrNull { (weight, value) ->
        value.fieldSearchScore(normalizedQuery)?.plus(weight) ?: Int.MAX_VALUE
    }?.takeIf { it != Int.MAX_VALUE }
}

private fun String?.fieldSearchScore(query: String): Int? {
    val value = searchNormalize()
    if (value.isBlank()) return null
    if (value == query) return 0
    if (value.startsWith(query)) return 10
    value.indexOf(query).takeIf { it >= 0 }?.let { return 20 + it.coerceAtMost(40) }

    val queryWords = query.split(' ').filter { it.isNotBlank() }
    if (queryWords.isNotEmpty() && queryWords.all { value.contains(it) }) return 70 + queryWords.size
    if (value.wordsStartWith(queryWords)) return 80
    if (value.isSubsequenceMatch(query)) return 200 + (value.length - query.length).coerceAtLeast(0).coerceAtMost(80)
    return null
}

private fun String?.searchNormalize(): String {
    val source = orEmpty().lowercase(Locale.getDefault())
    return buildString(source.length) {
        var separator = false
        for (char in source) {
            if (char.isLetterOrDigit()) {
                if (separator && isNotEmpty()) append(' ')
                append(char)
                separator = false
            } else {
                separator = true
            }
        }
    }
}

private fun String.wordsStartWith(queryWords: List<String>): Boolean {
    if (queryWords.isEmpty()) return false
    val words = split(' ').filter { it.isNotBlank() }
    return queryWords.all { queryWord -> words.any { it.startsWith(queryWord) } }
}

private fun String.isSubsequenceMatch(query: String): Boolean {
    if (query.isEmpty()) return true
    var queryIndex = 0
    for (char in this) {
        if (char == query[queryIndex]) {
            queryIndex++
            if (queryIndex == query.length) return true
        }
    }
    return false
}

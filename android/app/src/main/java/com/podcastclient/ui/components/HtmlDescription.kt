package com.podcastclient.ui.components

import android.text.Html
import android.text.method.LinkMovementMethod
import android.widget.TextView
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.viewinterop.AndroidView
import com.podcastclient.R
import org.commonmark.parser.Parser
import org.commonmark.renderer.html.HtmlRenderer

private val htmlTagRegex = Regex("<\\s*/?\\s*[a-zA-Z][^>]*>")
private val chapterTimestampRegex = Regex("(?<=\\S)\\s+(?=\\d{1,2}:\\d{2}:\\d{2}\\b)")
private val markdownParser: Parser = Parser.builder().build()
private val markdownRenderer: HtmlRenderer = HtmlRenderer.builder()
    .softbreak("<br />\n")
    .build()

private fun formatChapterTimestamps(description: String, lineBreak: String): String {
    return description.replace(chapterTimestampRegex, lineBreak)
}

private fun toDisplayHtml(description: String, emptyText: String): String {
    val normalized = description.trim()
    if (normalized.isEmpty()) return "<p>$emptyText</p>"

    return if (htmlTagRegex.containsMatchIn(normalized)) {
        formatChapterTimestamps(normalized, "<br />")
    } else {
        markdownRenderer.render(markdownParser.parse(formatChapterTimestamps(normalized, "\n")))
    }
}

@Composable
fun HtmlDescription(
    html: String?,
    modifier: Modifier = Modifier
) {
    val textColor = MaterialTheme.colorScheme.onSurface
    val emptyText = stringResource(R.string.common_no_description_available)
    val description = html ?: ""
    val renderedHtml = remember(description, emptyText) {
        toDisplayHtml(description, emptyText)
    }
    val parsedHtml = remember(renderedHtml) {
        Html.fromHtml(renderedHtml, Html.FROM_HTML_MODE_LEGACY)
    }

    AndroidView(
        modifier = modifier
            .fillMaxWidth(),
        factory = { context ->
            TextView(context).apply {
                movementMethod = LinkMovementMethod.getInstance()
                includeFontPadding = false
                textSize = 15f
                setLineSpacing(0f, 1f)
            }
        },
        update = { textView ->
            textView.text = parsedHtml
            textView.setTextColor(textColor.toArgb())
        }
    )
}

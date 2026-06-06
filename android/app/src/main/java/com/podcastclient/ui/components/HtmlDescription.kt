package com.podcastclient.ui.components

import android.os.Build
import android.text.Html
import android.text.Layout
import android.text.SpannableString
import android.text.Spanned
import android.text.method.LinkMovementMethod
import android.text.style.ClickableSpan
import android.view.View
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
private val chapterTimestampRegex = Regex("(?<=\\S)\\s+(?=\\(?\\d{1,2}:\\d{2}(?::\\d{2})?\\)?)")
private val clickableTimestampRegex = Regex("\\b(?:\\d{1,2}:)?\\d{1,3}:\\d{2}\\b")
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

private fun parseTimestampMs(timestamp: String): Long? {
    val parts = timestamp.split(":").mapNotNull { it.toLongOrNull() }
    if (parts.size !in 2..3) return null

    val totalSeconds = if (parts.size == 3) {
        parts[0] * 3600 + parts[1] * 60 + parts[2]
    } else {
        parts[0] * 60 + parts[1]
    }
    return totalSeconds * 1000
}

private fun withClickableTimestamps(
    text: Spanned,
    onTimestampClick: ((Long) -> Unit)?
): Spanned {
    if (onTimestampClick == null) return text

    val spannable = SpannableString(text)
    clickableTimestampRegex.findAll(text).forEach { match ->
        val timestampMs = parseTimestampMs(match.value) ?: return@forEach
        spannable.setSpan(
            object : ClickableSpan() {
                override fun onClick(widget: View) {
                    onTimestampClick(timestampMs)
                }
            },
            match.range.first,
            match.range.last + 1,
            Spanned.SPAN_EXCLUSIVE_EXCLUSIVE
        )
    }
    return spannable
}

@Composable
fun HtmlDescription(
    html: String?,
    modifier: Modifier = Modifier,
    onTimestampClick: ((Long) -> Unit)? = null
) {
    val textColor = MaterialTheme.colorScheme.onSurface
    val linkColor = MaterialTheme.colorScheme.primary
    val emptyText = stringResource(R.string.common_no_description_available)
    val description = html ?: ""
    val renderedHtml = remember(description, emptyText) {
        toDisplayHtml(description, emptyText)
    }
    val parsedHtml = remember(renderedHtml, onTimestampClick) {
        withClickableTimestamps(
            Html.fromHtml(renderedHtml, Html.FROM_HTML_MODE_LEGACY),
            onTimestampClick
        )
    }

    AndroidView(
        modifier = modifier
            .fillMaxWidth(),
        factory = { context ->
            TextView(context).apply {
                movementMethod = LinkMovementMethod.getInstance()
                includeFontPadding = false
                textSize = 16f
                setLineSpacing(4f, 1.05f)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    justificationMode = Layout.JUSTIFICATION_MODE_INTER_WORD
                }
            }
        },
        update = { textView ->
            textView.text = parsedHtml
            textView.setTextColor(textColor.toArgb())
            textView.setLinkTextColor(linkColor.toArgb())
        }
    )
}

package com.podcastclient.ui.components

import android.text.Html
import android.text.Layout
import android.text.method.LinkMovementMethod
import android.widget.TextView
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView

@Composable
fun HtmlDescription(
    html: String?,
    modifier: Modifier = Modifier
) {
    val textColor = MaterialTheme.colorScheme.onSurface
    val cleanHtml = html ?: "No description available"

    AndroidView(
        modifier = modifier
            .fillMaxWidth()
            .padding(16.dp),
        factory = { context ->
            TextView(context).apply {
                movementMethod = LinkMovementMethod.getInstance()
                textSize = 18f
                setLineSpacing(4f, 1f)
                justificationMode = Layout.JUSTIFICATION_MODE_INTER_WORD
            }
        },
        update = { textView ->
            textView.text = Html.fromHtml(cleanHtml, Html.FROM_HTML_MODE_COMPACT)
            textView.setTextColor(textColor.hashCode())
        }
    )
}

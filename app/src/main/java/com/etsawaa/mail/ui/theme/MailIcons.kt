package com.etsawaa.mail.ui.theme

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.path
import androidx.compose.ui.unit.dp

/**
 * Clean 24x24 Lucide-style stroke vector icons matching Webmail (`lucide-react` stroke 1.75)
 * with `autoMirror = true` on directional icons for full Arabic RTL support. Zero emojis.
 */
object MailIcons {
    private fun strokeIcon(
        name: String,
        autoMirror: Boolean = false,
        block: ImageVector.Builder.() -> Unit,
    ): ImageVector = ImageVector.Builder(
        name = name,
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
        autoMirror = autoMirror,
    ).apply(block).build()

    private fun ImageVector.Builder.strokePath(block: androidx.compose.ui.graphics.vector.PathBuilder.() -> Unit) {
        path(
            fill = null,
            stroke = SolidColor(Color.Black),
            strokeLineWidth = 1.75f,
            strokeLineCap = StrokeCap.Round,
            strokeLineJoin = StrokeJoin.Round,
            pathBuilder = block,
        )
    }

    val Inbox: ImageVector = strokeIcon("Inbox") {
        strokePath {
            moveTo(22f, 12f); horizontalLineTo(16f); lineTo(14f, 15f); horizontalLineTo(10f); lineTo(8f, 12f); horizontalLineTo(2f)
            moveTo(5.45f, 5.11f); lineTo(2f, 12f); verticalLineTo(18f); curveTo(2f, 19.1f, 2.9f, 20f, 4f, 20f)
            horizontalLineTo(20f); curveTo(21.1f, 20f, 22f, 19.1f, 22f, 18f); verticalLineTo(12f); lineTo(18.55f, 5.11f)
            curveTo(18.21f, 4.43f, 17.52f, 4f, 16.76f, 4f); horizontalLineTo(7.24f); curveTo(6.48f, 4f, 5.79f, 4.43f, 5.45f, 5.11f); close()
        }
    }

    val Drafts: ImageVector = strokeIcon("Drafts") {
        strokePath {
            moveTo(14f, 2f); horizontalLineTo(6f); curveTo(4.9f, 2f, 4f, 2.9f, 4f, 4f); verticalLineTo(20f)
            curveTo(4f, 21.1f, 4.9f, 22f, 6f, 22f); horizontalLineTo(18f); curveTo(19.1f, 22f, 20f, 21.1f, 20f, 20f)
            verticalLineTo(8f); close()
            moveTo(14f, 2f); verticalLineTo(8f); horizontalLineTo(20f)
            moveTo(8f, 13f); horizontalLineTo(16f)
            moveTo(8f, 17f); horizontalLineTo(13f)
        }
    }

    val Sent: ImageVector = strokeIcon("Sent", autoMirror = true) {
        strokePath {
            moveTo(22f, 2f); lineTo(11f, 13f)
            moveTo(22f, 2f); lineTo(15f, 22f); lineTo(11f, 13f); lineTo(2f, 9f); close()
        }
    }

    val Archive: ImageVector = strokeIcon("Archive") {
        strokePath {
            moveTo(3f, 4f); horizontalLineTo(21f); verticalLineTo(8f); horizontalLineTo(3f); close()
            moveTo(5f, 8f); verticalLineTo(19f); curveTo(5f, 20.1f, 5.9f, 21f, 7f, 21f); horizontalLineTo(17f)
            curveTo(18.1f, 21f, 19f, 20.1f, 19f, 19f); verticalLineTo(8f)
            moveTo(10f, 12f); horizontalLineTo(14f)
        }
    }

    val Spam: ImageVector = strokeIcon("Spam") {
        strokePath {
            moveTo(12f, 22f); curveTo(12f, 22f, 20f, 18f, 20f, 12f); verticalLineTo(5f); lineTo(12f, 2f); lineTo(4f, 5f)
            verticalLineTo(12f); curveTo(4f, 18f, 12f, 22f, 12f, 22f); close()
            moveTo(12f, 8f); verticalLineTo(12f)
            moveTo(12f, 16f); horizontalLineTo(12.01f)
        }
    }

    val NotSpam: ImageVector = strokeIcon("NotSpam") {
        strokePath {
            moveTo(12f, 22f); curveTo(12f, 22f, 20f, 18f, 20f, 12f); verticalLineTo(5f); lineTo(12f, 2f); lineTo(4f, 5f)
            verticalLineTo(12f); curveTo(4f, 18f, 12f, 22f, 12f, 22f); close()
            moveTo(9f, 12f); lineTo(11f, 14f); lineTo(15f, 10f)
        }
    }

    val Trash: ImageVector = strokeIcon("Trash") {
        strokePath {
            moveTo(3f, 6f); horizontalLineTo(21f)
            moveTo(8f, 6f); verticalLineTo(4f); curveTo(8f, 3.45f, 8.45f, 3f, 9f, 3f); horizontalLineTo(15f)
            curveTo(15.55f, 3f, 16f, 3.45f, 16f, 4f); verticalLineTo(6f)
            moveTo(19f, 6f); verticalLineTo(20f); curveTo(19f, 21.1f, 18.1f, 22f, 17f, 22f); horizontalLineTo(7f)
            curveTo(5.9f, 22f, 5f, 21.1f, 5f, 20f); verticalLineTo(6f)
            moveTo(10f, 11f); verticalLineTo(17f)
            moveTo(14f, 11f); verticalLineTo(17f)
        }
    }

    val Folder: ImageVector = strokeIcon("Folder") {
        strokePath {
            moveTo(4f, 20f); horizontalLineTo(20f); curveTo(21.1f, 20f, 22f, 19.1f, 22f, 18f); verticalLineTo(8f)
            curveTo(22f, 6.9f, 21.1f, 6f, 20f, 6f); horizontalLineTo(12f); lineTo(10f, 4f); horizontalLineTo(4f)
            curveTo(2.9f, 4f, 2f, 4.9f, 2f, 6f); verticalLineTo(18f); curveTo(2f, 19.1f, 2.9f, 20f, 4f, 20f); close()
        }
    }

    val Compose: ImageVector = strokeIcon("Compose") {
        strokePath {
            moveTo(11f, 4f); horizontalLineTo(4f); curveTo(2.9f, 4f, 2f, 4.9f, 2f, 6f); verticalLineTo(20f)
            curveTo(2f, 21.1f, 2.9f, 22f, 4f, 22f); horizontalLineTo(18f); curveTo(19.1f, 22f, 20f, 21.1f, 20f, 20f); verticalLineTo(13f)
            moveTo(18.5f, 2.5f); curveTo(19.33f, 1.67f, 20.67f, 1.67f, 21.5f, 2.5f); curveTo(22.33f, 3.33f, 22.33f, 4.67f, 21.5f, 5.5f)
            lineTo(12f, 15f); lineTo(8f, 16f); lineTo(9f, 12f); close()
        }
    }

    val Search: ImageVector = strokeIcon("Search") {
        strokePath {
            moveTo(18f, 11f); curveTo(18f, 14.87f, 14.87f, 18f, 11f, 18f); curveTo(7.13f, 18f, 4f, 14.87f, 4f, 11f)
            curveTo(4f, 7.13f, 7.13f, 4f, 11f, 4f); curveTo(14.87f, 4f, 18f, 7.13f, 18f, 11f); close()
            moveTo(21f, 21f); lineTo(16.65f, 16.65f)
        }
    }

    val Close: ImageVector = strokeIcon("Close") {
        strokePath {
            moveTo(18f, 6f); lineTo(6f, 18f)
            moveTo(6f, 6f); lineTo(18f, 18f)
        }
    }

    val Menu: ImageVector = strokeIcon("Menu") {
        strokePath {
            moveTo(4f, 6f); horizontalLineTo(20f)
            moveTo(4f, 12f); horizontalLineTo(20f)
            moveTo(4f, 18f); horizontalLineTo(20f)
        }
    }

    val Back: ImageVector = strokeIcon("Back", autoMirror = true) {
        strokePath {
            moveTo(19f, 12f); horizontalLineTo(5f)
            moveTo(12f, 19f); lineTo(5f, 12f); lineTo(12f, 5f)
        }
    }

    val ArrowForward: ImageVector = strokeIcon("ArrowForward", autoMirror = true) {
        strokePath {
            moveTo(5f, 12f); horizontalLineTo(19f)
            moveTo(12f, 5f); lineTo(19f, 12f); lineTo(12f, 19f)
        }
    }

    val Reply: ImageVector = strokeIcon("Reply", autoMirror = true) {
        strokePath {
            moveTo(9f, 17f); lineTo(4f, 12f); lineTo(9f, 7f)
            moveTo(20f, 18f); verticalLineTo(16f); curveTo(20f, 13.79f, 18.21f, 12f, 16f, 12f); horizontalLineTo(4f)
        }
    }

    val ReplyAll: ImageVector = strokeIcon("ReplyAll", autoMirror = true) {
        strokePath {
            moveTo(7f, 17f); lineTo(2f, 12f); lineTo(7f, 7f)
            moveTo(12f, 17f); lineTo(7f, 12f); lineTo(12f, 7f)
            moveTo(22f, 18f); verticalLineTo(16f); curveTo(22f, 13.79f, 20.21f, 12f, 18f, 12f); horizontalLineTo(7f)
        }
    }

    val Forward: ImageVector = strokeIcon("Forward", autoMirror = true) {
        strokePath {
            moveTo(15f, 17f); lineTo(20f, 12f); lineTo(15f, 7f)
            moveTo(4f, 18f); verticalLineTo(16f); curveTo(4f, 13.79f, 5.79f, 12f, 8f, 12f); horizontalLineTo(20f)
        }
    }

    val LogOut: ImageVector = strokeIcon("LogOut", autoMirror = true) {
        strokePath {
            moveTo(9f, 21f); horizontalLineTo(5f); curveTo(3.9f, 21f, 3f, 20.1f, 3f, 19f); verticalLineTo(5f)
            curveTo(3f, 3.9f, 3.9f, 3f, 5f, 3f); horizontalLineTo(9f)
            moveTo(16f, 17f); lineTo(21f, 12f); lineTo(16f, 7f)
            moveTo(21f, 12f); horizontalLineTo(9f)
        }
    }

    val StarOutline: ImageVector = strokeIcon("StarOutline") {
        strokePath {
            moveTo(12f, 2f); lineTo(15.09f, 8.26f); lineTo(22f, 9.27f); lineTo(17f, 14.14f)
            lineTo(18.18f, 21.02f); lineTo(12f, 17.77f); lineTo(5.82f, 21.02f); lineTo(7f, 14.14f)
            lineTo(2f, 9.27f); lineTo(8.91f, 8.26f); close()
        }
    }

    val StarFilled: ImageVector = ImageVector.Builder(
        name = "StarFilled",
        defaultWidth = 24.dp,
        defaultHeight = 24.dp,
        viewportWidth = 24f,
        viewportHeight = 24f,
    ).apply {
        path(fill = SolidColor(Color.Black)) {
            moveTo(12f, 2f); lineTo(15.09f, 8.26f); lineTo(22f, 9.27f); lineTo(17f, 14.14f)
            lineTo(18.18f, 21.02f); lineTo(12f, 17.77f); lineTo(5.82f, 21.02f); lineTo(7f, 14.14f)
            lineTo(2f, 9.27f); lineTo(8.91f, 8.26f); close()
        }
    }.build()

    val Paperclip: ImageVector = strokeIcon("Paperclip") {
        strokePath {
            moveTo(21.44f, 11.05f); lineTo(12.25f, 20.24f); curveTo(10.0f, 22.49f, 6.35f, 22.49f, 4.1f, 20.24f)
            curveTo(1.85f, 17.99f, 1.85f, 14.34f, 4.1f, 12.09f); lineTo(13.29f, 2.9f)
            curveTo(14.79f, 1.4f, 17.22f, 1.4f, 18.72f, 2.9f); curveTo(20.22f, 4.4f, 20.22f, 6.83f, 18.72f, 8.33f)
            lineTo(9.52f, 17.52f); curveTo(8.77f, 18.27f, 7.56f, 18.27f, 6.81f, 17.52f)
            curveTo(6.06f, 16.77f, 6.06f, 15.56f, 6.81f, 14.81f); lineTo(15.29f, 6.34f)
        }
    }

    val Download: ImageVector = strokeIcon("Download") {
        strokePath {
            moveTo(21f, 15f); verticalLineTo(19f); curveTo(21f, 20.1f, 20.1f, 21f, 19f, 21f); horizontalLineTo(5f)
            curveTo(3.9f, 21f, 3f, 20.1f, 3f, 19f); verticalLineTo(15f)
            moveTo(7f, 10f); lineTo(12f, 15f); lineTo(17f, 10f)
            moveTo(12f, 15f); verticalLineTo(3f)
        }
    }

    val MailUnread: ImageVector = strokeIcon("MailUnread") {
        strokePath {
            moveTo(4f, 4f); horizontalLineTo(20f); curveTo(21.1f, 4f, 22f, 4.9f, 22f, 6f); verticalLineTo(18f)
            curveTo(22f, 19.1f, 21.1f, 20f, 20f, 20f); horizontalLineTo(4f); curveTo(2.9f, 20f, 2f, 19.1f, 2f, 18f)
            verticalLineTo(6f); curveTo(2f, 4.9f, 2.9f, 4f, 4f, 4f); close()
            moveTo(22f, 6f); lineTo(12f, 13f); lineTo(2f, 6f)
        }
    }

    val MailOpen: ImageVector = strokeIcon("MailOpen") {
        strokePath {
            moveTo(21.2f, 8.4f); lineTo(12f, 2f); lineTo(2.8f, 8.4f); curveTo(2.3f, 8.75f, 2f, 9.35f, 2f, 10f)
            verticalLineTo(19f); curveTo(2f, 20.1f, 2.9f, 21f, 4f, 21f); horizontalLineTo(20f)
            curveTo(21.1f, 21f, 22f, 20.1f, 22f, 19f); verticalLineTo(10f); curveTo(22f, 9.35f, 21.7f, 8.75f, 21.2f, 8.4f); close()
            moveTo(22f, 10f); lineTo(12f, 16f); lineTo(2f, 10f)
        }
    }

    val ImageOff: ImageVector = strokeIcon("ImageOff") {
        strokePath {
            moveTo(2f, 2f); lineTo(22f, 22f)
            moveTo(10.4f, 5f); horizontalLineTo(19f); curveTo(20.1f, 5f, 21f, 5.9f, 21f, 7f); verticalLineTo(15.6f)
            moveTo(19f, 19f); horizontalLineTo(5f); curveTo(3.9f, 19f, 3f, 18.1f, 3f, 17f); verticalLineTo(7f); curveTo(3f, 6.2f, 3.45f, 5.5f, 4.1f, 5.2f)
        }
    }

    val Settings: ImageVector = strokeIcon("Settings") {
        strokePath {
            moveTo(15f, 12f); curveTo(15f, 13.66f, 13.66f, 15f, 12f, 15f); curveTo(10.34f, 15f, 9f, 13.66f, 9f, 12f)
            curveTo(9f, 10.34f, 10.34f, 9f, 12f, 9f); curveTo(13.66f, 9f, 15f, 10.34f, 15f, 12f); close()
            moveTo(12f, 2f); verticalLineTo(4f); moveTo(12f, 20f); verticalLineTo(22f)
            moveTo(4.93f, 4.93f); lineTo(6.34f, 6.34f); moveTo(17.66f, 17.66f); lineTo(19.07f, 19.07f)
            moveTo(2f, 12f); horizontalLineTo(4f); moveTo(20f, 12f); horizontalLineTo(22f)
            moveTo(4.93f, 19.07f); lineTo(6.34f, 17.66f); moveTo(17.66f, 6.34f); lineTo(19.07f, 4.93f)
        }
    }

    val Check: ImageVector = strokeIcon("Check") {
        strokePath { moveTo(20f, 6f); lineTo(9f, 17f); lineTo(4f, 12f) }
    }

    val Eye: ImageVector = strokeIcon("Eye") {
        strokePath {
            moveTo(2f, 12f); curveTo(2f, 12f, 5.5f, 5f, 12f, 5f); curveTo(18.5f, 5f, 22f, 12f, 22f, 12f)
            curveTo(22f, 12f, 18.5f, 19f, 12f, 19f); curveTo(5.5f, 19f, 2f, 12f, 2f, 12f); close()
            moveTo(15f, 12f); curveTo(15f, 13.66f, 13.66f, 15f, 12f, 15f); curveTo(10.34f, 15f, 9f, 13.66f, 9f, 12f)
            curveTo(9f, 10.34f, 10.34f, 9f, 12f, 9f); curveTo(13.66f, 9f, 15f, 10.34f, 15f, 12f); close()
        }
    }

    val EyeOff: ImageVector = strokeIcon("EyeOff") {
        strokePath {
            moveTo(3f, 3f); lineTo(21f, 21f)
            moveTo(10.6f, 5.1f); curveTo(11.06f, 5.03f, 11.53f, 5f, 12f, 5f); curveTo(18.5f, 5f, 22f, 12f, 22f, 12f)
            curveTo(21.35f, 13.28f, 20.47f, 14.55f, 19.4f, 15.6f)
            moveTo(6.6f, 6.6f); curveTo(4.2f, 8.3f, 2.6f, 10.9f, 2f, 12f); curveTo(2f, 12f, 5.5f, 19f, 12f, 19f)
            curveTo(13.8f, 19f, 15.4f, 18.4f, 16.8f, 17.5f)
        }
    }

    val Languages: ImageVector = strokeIcon("Languages") {
        strokePath {
            moveTo(5f, 8f); lineTo(11f, 14f)
            moveTo(4f, 14f); lineTo(10f, 8f); lineTo(12f, 5f)
            moveTo(2f, 5f); horizontalLineTo(14f)
            moveTo(7f, 2f); horizontalLineTo(8f)
            moveTo(22f, 22f); lineTo(17f, 12f); lineTo(12f, 22f)
            moveTo(14f, 18f); horizontalLineTo(20f)
        }
    }

    val Refresh: ImageVector = strokeIcon("Refresh") {
        strokePath {
            moveTo(21f, 12f); curveTo(21f, 16.97f, 16.97f, 21f, 12f, 21f); curveTo(7.03f, 21f, 3f, 16.97f, 3f, 12f)
            curveTo(3f, 7.03f, 7.03f, 3f, 12f, 3f); curveTo(15.3f, 3f, 18.18f, 4.78f, 19.74f, 7.43f)
            moveTo(21f, 3f); verticalLineTo(8f); horizontalLineTo(16f)
        }
    }

    val Sun: ImageVector = strokeIcon("Sun") {
        strokePath {
            moveTo(16f, 12f); curveTo(16f, 14.21f, 14.21f, 16f, 12f, 16f); curveTo(9.79f, 16f, 8f, 14.21f, 8f, 12f)
            curveTo(8f, 9.79f, 9.79f, 8f, 12f, 8f); curveTo(14.21f, 8f, 16f, 9.79f, 16f, 12f); close()
            moveTo(12f, 2f); verticalLineTo(4f); moveTo(12f, 20f); verticalLineTo(22f)
            moveTo(4.93f, 4.93f); lineTo(6.34f, 6.34f); moveTo(17.66f, 17.66f); lineTo(19.07f, 19.07f)
            moveTo(2f, 12f); horizontalLineTo(4f); moveTo(20f, 12f); horizontalLineTo(22f)
        }
    }

    val Moon: ImageVector = strokeIcon("Moon") {
        strokePath {
            moveTo(21f, 12.79f); curveTo(19.95f, 17.53f, 15.22f, 20.55f, 10.48f, 19.5f)
            curveTo(5.74f, 18.45f, 2.72f, 13.72f, 3.77f, 8.98f); curveTo(4.53f, 5.56f, 7.21f, 2.95f, 10.65f, 2.27f)
            curveTo(9.45f, 5.47f, 11.08f, 9.04f, 14.28f, 10.24f); curveTo(16.45f, 11.05f, 18.88f, 10.89f, 21f, 9.8f); close()
        }
    }

    // Rich-text formatting icons
    val Bold: ImageVector = strokeIcon("Bold") {
        strokePath {
            moveTo(6f, 4f); horizontalLineTo(14f); curveTo(16.21f, 4f, 18f, 5.79f, 18f, 8f); curveTo(18f, 10.21f, 16.21f, 12f, 14f, 12f); horizontalLineTo(6f); close()
            moveTo(6f, 12f); horizontalLineTo(15f); curveTo(17.21f, 12f, 19f, 13.79f, 19f, 16f); curveTo(19f, 18.21f, 17.21f, 20f, 15f, 20f); horizontalLineTo(6f); close()
        }
    }

    val Italic: ImageVector = strokeIcon("Italic") {
        strokePath {
            moveTo(19f, 4f); horizontalLineTo(10f)
            moveTo(14f, 20f); horizontalLineTo(5f)
            moveTo(15f, 4f); lineTo(9f, 20f)
        }
    }

    val Underline: ImageVector = strokeIcon("Underline") {
        strokePath {
            moveTo(6f, 4f); verticalLineTo(10f); curveTo(6f, 13.31f, 8.69f, 16f, 12f, 16f); curveTo(15.31f, 16f, 18f, 13.31f, 18f, 10f); verticalLineTo(4f)
            moveTo(4f, 20f); horizontalLineTo(20f)
        }
    }

    val Strikethrough: ImageVector = strokeIcon("Strikethrough") {
        strokePath {
            moveTo(16f, 4f); horizontalLineTo(9f); curveTo(7.34f, 4f, 6f, 5.34f, 6f, 7f); curveTo(6f, 8.66f, 7.34f, 10f, 9f, 10f)
            moveTo(4f, 12f); horizontalLineTo(20f)
            moveTo(15f, 12f); curveTo(16.66f, 12f, 18f, 13.79f, 18f, 16f); curveTo(18f, 18.21f, 16.66f, 20f, 14f, 20f); horizontalLineTo(6f)
        }
    }

    val BulletList: ImageVector = strokeIcon("BulletList") {
        strokePath {
            moveTo(8f, 6f); horizontalLineTo(21f)
            moveTo(8f, 12f); horizontalLineTo(21f)
            moveTo(8f, 18f); horizontalLineTo(21f)
            moveTo(3f, 6f); horizontalLineTo(3.01f)
            moveTo(3f, 12f); horizontalLineTo(3.01f)
            moveTo(3f, 18f); horizontalLineTo(3.01f)
        }
    }

    val NumberedList: ImageVector = strokeIcon("NumberedList") {
        strokePath {
            moveTo(10f, 6f); horizontalLineTo(21f)
            moveTo(10f, 12f); horizontalLineTo(21f)
            moveTo(10f, 18f); horizontalLineTo(21f)
            moveTo(4f, 6f); horizontalLineTo(5f); verticalLineTo(10f)
            moveTo(4f, 10f); horizontalLineTo(6f)
            moveTo(6f, 18f); horizontalLineTo(4f); lineTo(6f, 15.5f); curveTo(6f, 14.7f, 5.3f, 14f, 4.5f, 14f); horizontalLineTo(4f)
        }
    }

    val Quote: ImageVector = strokeIcon("Quote") {
        strokePath {
            moveTo(3f, 21f); curveTo(6f, 21f, 7f, 19f, 7f, 16f); verticalLineTo(11f); horizontalLineTo(3f); verticalLineTo(15f); horizontalLineTo(7f)
            moveTo(15f, 21f); curveTo(18f, 21f, 19f, 19f, 19f, 16f); verticalLineTo(11f); horizontalLineTo(15f); verticalLineTo(15f); horizontalLineTo(19f)
        }
    }

    val Link: ImageVector = strokeIcon("Link") {
        strokePath {
            moveTo(10f, 13f); curveTo(11.1f, 14.5f, 13.2f, 14.8f, 14.7f, 13.7f); lineTo(17.7f, 10.7f)
            curveTo(19.2f, 9.2f, 19.2f, 6.8f, 17.7f, 5.3f); curveTo(16.2f, 3.8f, 13.8f, 3.8f, 12.3f, 5.3f); lineTo(10.8f, 6.8f)
            moveTo(14f, 11f); curveTo(12.9f, 9.5f, 10.8f, 9.2f, 9.3f, 10.3f); lineTo(6.3f, 13.3f)
            curveTo(4.8f, 14.8f, 4.8f, 17.2f, 6.3f, 18.7f); curveTo(7.8f, 20.2f, 10.2f, 20.2f, 11.7f, 18.7f); lineTo(13.2f, 17.2f)
        }
    }

    val ClearFormat: ImageVector = strokeIcon("ClearFormat") {
        strokePath {
            moveTo(4f, 7f); verticalLineTo(4f); horizontalLineTo(20f); verticalLineTo(7f)
            moveTo(9f, 20f); horizontalLineTo(15f)
            moveTo(12f, 4f); lineTo(8f, 20f)
            moveTo(3f, 3f); lineTo(21f, 21f)
        }
    }

    fun forFolderRole(role: String?): ImageVector = when (role) {
        "inbox" -> Inbox
        "drafts" -> Drafts
        "sent" -> Sent
        "archive" -> Archive
        "junk" -> Spam
        "trash" -> Trash
        else -> Folder
    }
}

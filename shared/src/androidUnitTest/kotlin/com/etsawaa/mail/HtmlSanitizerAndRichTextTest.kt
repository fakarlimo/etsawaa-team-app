package com.etsawaa.mail

import com.etsawaa.mail.domain.BlockFormat
import com.etsawaa.mail.domain.HtmlSanitizer
import com.etsawaa.mail.domain.InlineFormattingSpan
import com.etsawaa.mail.domain.LineBlockMeta
import com.etsawaa.mail.domain.ParagraphDir
import com.etsawaa.mail.domain.RichEditorSnapshot
import com.etsawaa.mail.domain.RichTextCodec
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HtmlSanitizerAndRichTextTest {

    @Test
    fun sanitizeIncomingEmailHtml_stripsScriptsAndBlocksRemoteImagesByDefault() {
        val maliciousHtml = """
            <div onclick="evil()">
                <script>alert('xss')</script>
                <iframe src="https://evil.example/frame"></iframe>
                <p style="background: url('https://tracker.example/pixel.gif')">Hello Team</p>
                <img src="https://tracker.example/open.png" onerror="evil()" alt="Tracker">
                <img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" alt="InlineLogo">
                <a href="javascript:alert(1)">BadLink</a>
                <a href="https://etsawaa.com/orders">ValidLink</a>
            </div>
        """.trimIndent()

        val blockedResult = HtmlSanitizer.sanitizeIncomingEmailHtml(maliciousHtml, showImages = false)
        assertTrue(blockedResult.blockedRemoteImages)
        assertFalse(blockedResult.html.contains("<script", ignoreCase = true))
        assertFalse(blockedResult.html.contains("<iframe", ignoreCase = true))
        assertFalse(blockedResult.html.contains("onclick", ignoreCase = true))
        assertFalse(blockedResult.html.contains("onerror", ignoreCase = true))
        assertFalse(blockedResult.html.contains("javascript:", ignoreCase = true))
        assertFalse(blockedResult.html.contains("tracker.example", ignoreCase = true))
        // Safe inline data:image/png is preserved
        assertTrue(blockedResult.html.contains("data:image/png;base64,", ignoreCase = true))
        // Safe https link is preserved with rel="noopener noreferrer nofollow"
        assertTrue(blockedResult.html.contains("https://etsawaa.com/orders"))

        val allowedResult = HtmlSanitizer.sanitizeIncomingEmailHtml(maliciousHtml, showImages = true)
        assertFalse(allowedResult.blockedRemoteImages)
        assertTrue(allowedResult.html.contains("https://tracker.example/open.png"))
        assertFalse(allowedResult.html.contains("<script", ignoreCase = true))
    }

    @Test
    fun richTextCodec_exportsSanitizedHtmlAndPlainAlternativeAndRoundTrips() {
        val text = "Project Update\nShip mobile API\nVerify signed APK\nمرحبا بفريق اتسوق"
        val snapshot = RichEditorSnapshot(
            text = text,
            spans = listOf(
                InlineFormattingSpan(start = 0, end = 7, bold = true),
                InlineFormattingSpan(start = 8, end = 14, italic = true, linkUrl = "https://etsawaa.com"),
            ),
            lineBlocks = listOf(
                LineBlockMeta(format = BlockFormat.PARAGRAPH, dir = ParagraphDir.LTR),
                LineBlockMeta(format = BlockFormat.BULLET_LIST, dir = ParagraphDir.LTR),
                LineBlockMeta(format = BlockFormat.BULLET_LIST, dir = ParagraphDir.LTR),
                LineBlockMeta(format = BlockFormat.QUOTE, dir = ParagraphDir.RTL),
            ),
        )

        val (html, plain) = RichTextCodec.toSanitizedHtmlAndPlain(snapshot)

        assertTrue(html.contains("<strong>Project</strong>"))
        assertTrue(html.contains("href=\"https://etsawaa.com\""))
        assertTrue(html.contains("<ul"))
        assertTrue(html.contains("<blockquote dir=\"rtl\">مرحبا بفريق اتسوق</blockquote>"))

        // Mandatory text/plain alternative preserves structure & URL
        assertTrue(plain.contains("Project"))
        assertTrue(plain.contains("(https://etsawaa.com)"))
        assertTrue(plain.contains("- Ship mobile API"))
        assertTrue(plain.contains("- Verify signed APK"))
        assertTrue(plain.contains("> مرحبا بفريق اتسوق"))

        // Round-trip back into editor snapshot (e.g. reopening a synced draft)
        val reloaded = RichTextCodec.fromHtml(html)
        assertEquals(text, reloaded.text)
        assertEquals(BlockFormat.BULLET_LIST, reloaded.lineBlocks[1].format)
        assertEquals(BlockFormat.QUOTE, reloaded.lineBlocks[3].format)
        assertEquals(ParagraphDir.RTL, reloaded.lineBlocks[3].dir)
        assertTrue(reloaded.spans.any { it.bold && reloaded.text.substring(it.start, it.end) == "Project" })
    }
}

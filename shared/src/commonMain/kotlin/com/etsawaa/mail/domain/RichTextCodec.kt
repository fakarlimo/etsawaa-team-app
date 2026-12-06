package com.etsawaa.mail.domain

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import com.fleeksoft.ksoup.Ksoup
import com.fleeksoft.ksoup.nodes.Element
import com.fleeksoft.ksoup.nodes.Node
import com.fleeksoft.ksoup.nodes.TextNode

enum class BlockFormat {
    PARAGRAPH,
    BULLET_LIST,
    NUMBERED_LIST,
    QUOTE,
}

enum class ParagraphDir(val htmlDir: String) {
    AUTO("auto"),
    LTR("ltr"),
    RTL("rtl"),
}

data class InlineFormattingSpan(
    val start: Int,
    val end: Int,
    val bold: Boolean = false,
    val italic: Boolean = false,
    val underline: Boolean = false,
    val strikethrough: Boolean = false,
    val linkUrl: String? = null,
)

data class LineBlockMeta(
    val format: BlockFormat = BlockFormat.PARAGRAPH,
    val dir: ParagraphDir = ParagraphDir.AUTO,
)

data class RichEditorSnapshot(
    val text: String = "",
    val spans: List<InlineFormattingSpan> = emptyList(),
    val lineBlocks: List<LineBlockMeta> = listOf(LineBlockMeta()),
)

/**
 * Pure Kotlin rich-text converter between structured Compose editor state and
 * sanitised semantic HTML + mandatory `text/plain` alternative.
 */
object RichTextCodec {
    private const val LINK_TAG = "URL"

    fun buildAnnotatedString(
        snapshot: RichEditorSnapshot,
        linkColor: Color = Color(0xFFBE0404),
    ): AnnotatedString {
        val builder = AnnotatedString.Builder(snapshot.text)
        val len = snapshot.text.length
        for (sp in snapshot.spans) {
            val s = sp.start.coerceIn(0, len)
            val e = sp.end.coerceIn(0, len)
            if (s >= e) continue

            val decorations = mutableListOf<TextDecoration>()
            if (sp.underline || !sp.linkUrl.isNullOrBlank()) decorations += TextDecoration.Underline
            if (sp.strikethrough) decorations += TextDecoration.LineThrough

            builder.addStyle(
                SpanStyle(
                    fontWeight = if (sp.bold) FontWeight.Bold else null,
                    fontStyle = if (sp.italic) FontStyle.Italic else null,
                    textDecoration = if (decorations.isNotEmpty()) TextDecoration.combine(decorations) else null,
                    color = if (!sp.linkUrl.isNullOrBlank()) linkColor else Color.Unspecified,
                ),
                start = s,
                end = e,
            )
            if (!sp.linkUrl.isNullOrBlank()) {
                builder.addStringAnnotation(tag = LINK_TAG, annotation = sp.linkUrl, start = s, end = e)
            }
        }
        return builder.toAnnotatedString()
    }

    /**
     * Adjusts formatting spans after text edits (`oldText` -> `newText`) and applies any active typing style
     * to newly inserted characters.
     */
    fun reconcileEdit(
        oldSnapshot: RichEditorSnapshot,
        newText: String,
        activeBold: Boolean,
        activeItalic: Boolean,
        activeUnderline: Boolean,
        activeStrike: Boolean,
    ): RichEditorSnapshot {
        val oldText = oldSnapshot.text
        if (oldText == newText) return oldSnapshot

        // Find common prefix and suffix to locate edit region
        var prefix = 0
        val minLen = minOf(oldText.length, newText.length)
        while (prefix < minLen && oldText[prefix] == newText[prefix]) prefix++

        var oldSuffix = oldText.length
        var newSuffix = newText.length
        while (oldSuffix > prefix && newSuffix > prefix && oldText[oldSuffix - 1] == newText[newSuffix - 1]) {
            oldSuffix--
            newSuffix--
        }

        val delta = newText.length - oldText.length
        val updatedSpans = mutableListOf<InlineFormattingSpan>()

        for (sp in oldSnapshot.spans) {
            val newStart = when {
                sp.start <= prefix -> sp.start
                sp.start >= oldSuffix -> sp.start + delta
                else -> prefix
            }
            val newEnd = when {
                sp.end <= prefix -> sp.end
                sp.end >= oldSuffix -> sp.end + delta
                else -> prefix
            }
            if (newEnd > newStart) {
                updatedSpans += sp.copy(
                    start = newStart.coerceIn(0, newText.length),
                    end = newEnd.coerceIn(0, newText.length),
                )
            }
        }

        // Apply active typing attributes on newly inserted range [prefix, newSuffix)
        if (newSuffix > prefix && (activeBold || activeItalic || activeUnderline || activeStrike)) {
            updatedSpans += InlineFormattingSpan(
                start = prefix,
                end = newSuffix,
                bold = activeBold,
                italic = activeItalic,
                underline = activeUnderline,
                strikethrough = activeStrike,
            )
        }

        val newLinesCount = newText.split('\n').size.coerceAtLeast(1)
        val oldBlocks = oldSnapshot.lineBlocks.ifEmpty { listOf(LineBlockMeta()) }
        val newBlocks = MutableList(newLinesCount) { idx ->
            oldBlocks.getOrElse(idx.coerceAtMost(oldBlocks.lastIndex)) { LineBlockMeta() }
        }

        return RichEditorSnapshot(
            text = newText,
            spans = mergeCompactSpans(updatedSpans, newText.length),
            lineBlocks = newBlocks,
        )
    }

    fun applySpanToggle(
        snapshot: RichEditorSnapshot,
        selStart: Int,
        selEnd: Int,
        toggleBold: Boolean = false,
        toggleItalic: Boolean = false,
        toggleUnderline: Boolean = false,
        toggleStrike: Boolean = false,
        setLink: String? = null,
        clearAll: Boolean = false,
    ): RichEditorSnapshot {
        val s = minOf(selStart, selEnd).coerceIn(0, snapshot.text.length)
        val e = maxOf(selStart, selEnd).coerceIn(0, snapshot.text.length)
        if (s == e) return snapshot

        if (clearAll) {
            val trimmed = mutableListOf<InlineFormattingSpan>()
            for (sp in snapshot.spans) {
                if (sp.end <= s || sp.start >= e) {
                    trimmed += sp
                } else {
                    if (sp.start < s) trimmed += sp.copy(end = s)
                    if (sp.end > e) trimmed += sp.copy(start = e)
                }
            }
            return snapshot.copy(spans = trimmed)
        }

        // Per-character attribute map for clean, bug-free overlapping span edits
        data class CharFmt(
            var bold: Boolean = false,
            var italic: Boolean = false,
            var underline: Boolean = false,
            var strike: Boolean = false,
            var link: String? = null,
        )

        val chars = Array(snapshot.text.length) { CharFmt() }
        for (sp in snapshot.spans) {
            for (i in sp.start.coerceAtLeast(0) until sp.end.coerceAtMost(chars.size)) {
                if (sp.bold) chars[i].bold = true
                if (sp.italic) chars[i].italic = true
                if (sp.underline) chars[i].underline = true
                if (sp.strikethrough) chars[i].strike = true
                if (sp.linkUrl != null) chars[i].link = sp.linkUrl
            }
        }

        val rangeSlice = (s until e).map { chars[it] }
        val nextBold = if (toggleBold) !rangeSlice.all { it.bold } else null
        val nextItalic = if (toggleItalic) !rangeSlice.all { it.italic } else null
        val nextUnderline = if (toggleUnderline) !rangeSlice.all { it.underline } else null
        val nextStrike = if (toggleStrike) !rangeSlice.all { it.strike } else null

        for (i in s until e) {
            nextBold?.let { chars[i].bold = it }
            nextItalic?.let { chars[i].italic = it }
            nextUnderline?.let { chars[i].underline = it }
            nextStrike?.let { chars[i].strike = it }
            if (setLink != null) {
                chars[i].link = setLink.trim().takeIf { it.isNotEmpty() }
            }
        }

        val rebuilt = mutableListOf<InlineFormattingSpan>()
        var idx = 0
        while (idx < chars.size) {
            val c = chars[idx]
            if (!c.bold && !c.italic && !c.underline && !c.strike && c.link == null) {
                idx++
                continue
            }
            var end = idx + 1
            while (end < chars.size && chars[end] == c) end++
            rebuilt += InlineFormattingSpan(
                start = idx,
                end = end,
                bold = c.bold,
                italic = c.italic,
                underline = c.underline,
                strikethrough = c.strike,
                linkUrl = c.link,
            )
            idx = end
        }
        return snapshot.copy(spans = rebuilt)
    }

    fun updateParagraphBlock(
        snapshot: RichEditorSnapshot,
        cursorPos: Int,
        newFormat: BlockFormat? = null,
        newDir: ParagraphDir? = null,
    ): RichEditorSnapshot {
        val safeCursor = cursorPos.coerceIn(0, snapshot.text.length)
        val lineIdx = snapshot.text.substring(0, safeCursor).count { it == '\n' }
        val linesCount = snapshot.text.split('\n').size.coerceAtLeast(1)
        val blocks = MutableList(linesCount) { i -> snapshot.lineBlocks.getOrElse(i) { LineBlockMeta() } }
        val current = blocks[lineIdx]
        blocks[lineIdx] = current.copy(
            format = if (newFormat != null) {
                if (current.format == newFormat) BlockFormat.PARAGRAPH else newFormat
            } else current.format,
            dir = newDir ?: current.dir,
        )
        return snapshot.copy(lineBlocks = blocks)
    }

    private fun mergeCompactSpans(spans: List<InlineFormattingSpan>, textLen: Int): List<InlineFormattingSpan> {
        if (textLen == 0 || spans.isEmpty()) return emptyList()
        return applySpanToggle(RichEditorSnapshot(" ".repeat(textLen), spans), 0, 0).spans.ifEmpty {
            spans.filter { it.end > it.start }
        }
    }

    /**
     * Exports rich editor content into sanitised semantic HTML + plain-text alternative.
     */
    fun toSanitizedHtmlAndPlain(snapshot: RichEditorSnapshot): Pair<String, String> {
        val text = snapshot.text
        val lines = text.split('\n')

        data class CharStyle(
            var bold: Boolean = false,
            var italic: Boolean = false,
            var underline: Boolean = false,
            var strike: Boolean = false,
            var link: String? = null,
        )
        val styles = Array(text.length) { CharStyle() }
        for (sp in snapshot.spans) {
            for (i in sp.start.coerceAtLeast(0) until sp.end.coerceAtMost(styles.size)) {
                if (sp.bold) styles[i].bold = true
                if (sp.italic) styles[i].italic = true
                if (sp.underline) styles[i].underline = true
                if (sp.strikethrough) styles[i].strike = true
                if (!sp.linkUrl.isNullOrBlank()) styles[i].link = sp.linkUrl
            }
        }

        fun escapeText(s: String): String = s
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")

        fun renderLineInlineHtml(lineStartOffset: Int, lineText: String): String {
            if (lineText.isEmpty()) return "<br>"
            val out = StringBuilder()
            var i = 0
            while (i < lineText.length) {
                val st = styles[lineStartOffset + i]
                var j = i + 1
                while (j < lineText.length && styles[lineStartOffset + j] == st) j++
                var chunk = escapeText(lineText.substring(i, j))
                if (st.strike) chunk = "<s>$chunk</s>"
                if (st.underline) chunk = "<u>$chunk</u>"
                if (st.italic) chunk = "<em>$chunk</em>"
                if (st.bold) chunk = "<strong>$chunk</strong>"
                val link = st.link
                if (!link.isNullOrBlank()) {
                    val safeLink = if (link.startsWith("http://", true) || link.startsWith("https://", true) || link.startsWith("mailto:", true) || link.startsWith("tel:", true)) {
                        escapeText(link)
                    } else {
                        "https://${escapeText(link)}"
                    }
                    chunk = "<a href=\"$safeLink\">$chunk</a>"
                }
                out.append(chunk)
                i = j
            }
            return out.toString()
        }

        val htmlSb = StringBuilder()
        var offset = 0
        var openListType: BlockFormat? = null

        fun closeOpenList() {
            if (openListType == BlockFormat.BULLET_LIST) htmlSb.append("</ul>")
            else if (openListType == BlockFormat.NUMBERED_LIST) htmlSb.append("</ol>")
            openListType = null
        }

        for ((idx, line) in lines.withIndex()) {
            val meta = snapshot.lineBlocks.getOrElse(idx) { LineBlockMeta() }
            val dirAttr = " dir=\"${meta.dir.htmlDir}\""
            val inner = renderLineInlineHtml(offset, line)

            when (meta.format) {
                BlockFormat.BULLET_LIST -> {
                    if (openListType != BlockFormat.BULLET_LIST) {
                        closeOpenList()
                        htmlSb.append("<ul$dirAttr>")
                        openListType = BlockFormat.BULLET_LIST
                    }
                    htmlSb.append("<li$dirAttr>$inner</li>")
                }
                BlockFormat.NUMBERED_LIST -> {
                    if (openListType != BlockFormat.NUMBERED_LIST) {
                        closeOpenList()
                        htmlSb.append("<ol$dirAttr>")
                        openListType = BlockFormat.NUMBERED_LIST
                    }
                    htmlSb.append("<li$dirAttr>$inner</li>")
                }
                BlockFormat.QUOTE -> {
                    closeOpenList()
                    htmlSb.append("<blockquote$dirAttr>$inner</blockquote>")
                }
                BlockFormat.PARAGRAPH -> {
                    closeOpenList()
                    htmlSb.append("<p$dirAttr>$inner</p>")
                }
            }
            offset += line.length + 1
        }
        closeOpenList()

        val cleanHtml = HtmlSanitizer.sanitizeComposedHtml(htmlSb.toString())
        val plain = HtmlSanitizer.htmlToPlainText(cleanHtml)
        return cleanHtml to plain
    }

    /**
     * Parses saved draft HTML back into a `RichEditorSnapshot` so synced drafts reopen with rich formatting intact.
     */
    fun fromHtml(html: String): RichEditorSnapshot {
        if (html.isBlank()) return RichEditorSnapshot()
        val doc = Ksoup.parseBodyFragment(HtmlSanitizer.sanitizeComposedHtml(html))
        val textSb = StringBuilder()
        val spans = mutableListOf<InlineFormattingSpan>()
        val blocks = mutableListOf<LineBlockMeta>()

        data class ActiveCtx(
            val bold: Boolean = false,
            val italic: Boolean = false,
            val underline: Boolean = false,
            val strike: Boolean = false,
            val link: String? = null,
        )

        fun appendInline(node: Node, ctx: ActiveCtx) {
            when (node) {
                is TextNode -> {
                    val t = node.getWholeText().replace('\u00A0', ' ').replace("\r", "")
                    if (t.isNotEmpty()) {
                        val s = textSb.length
                        textSb.append(t)
                        val e = textSb.length
                        if (ctx.bold || ctx.italic || ctx.underline || ctx.strike || ctx.link != null) {
                            spans += InlineFormattingSpan(s, e, ctx.bold, ctx.italic, ctx.underline, ctx.strike, ctx.link)
                        }
                    }
                }
                is Element -> {
                    val tag = node.tagName().lowercase()
                    if (tag == "br") {
                        textSb.append("\n")
                        blocks += LineBlockMeta()
                        return
                    }
                    val nextCtx = ctx.copy(
                        bold = ctx.bold || tag == "strong" || tag == "b",
                        italic = ctx.italic || tag == "em" || tag == "i",
                        underline = ctx.underline || tag == "u",
                        strike = ctx.strike || tag == "s" || tag == "del" || tag == "strike",
                        link = if (tag == "a") node.attr("href").takeIf { it.isNotBlank() } ?: ctx.link else ctx.link,
                    )
                    node.childNodes().forEach { appendInline(it, nextCtx) }
                }
            }
        }

        fun parseDir(el: Element): ParagraphDir = when (el.attr("dir").lowercase()) {
            "rtl" -> ParagraphDir.RTL
            "ltr" -> ParagraphDir.LTR
            else -> ParagraphDir.AUTO
        }

        fun appendBlock(el: Element, fmt: BlockFormat, dir: ParagraphDir) {
            if (blocks.isNotEmpty()) textSb.append("\n")
            blocks += LineBlockMeta(format = fmt, dir = dir)
            val children = el.childNodes()
            if (children.size == 1 && (children[0] as? Element)?.tagName()?.equals("br", true) == true) {
                return
            }
            children.forEach { appendInline(it, ActiveCtx()) }
        }

        val bodyChildren = doc.body().children()
        if (bodyChildren.isEmpty()) {
            val raw = doc.body().text()
            return RichEditorSnapshot(text = raw, lineBlocks = listOf(LineBlockMeta()))
        }

        for (child in bodyChildren) {
            when (child.tagName().lowercase()) {
                "ul" -> child.select("> li").forEach { li -> appendBlock(li, BlockFormat.BULLET_LIST, parseDir(li)) }
                "ol" -> child.select("> li").forEach { li -> appendBlock(li, BlockFormat.NUMBERED_LIST, parseDir(li)) }
                "blockquote" -> appendBlock(child, BlockFormat.QUOTE, parseDir(child))
                else -> appendBlock(child, BlockFormat.PARAGRAPH, parseDir(child))
            }
        }

        if (blocks.isEmpty()) blocks += LineBlockMeta()
        return RichEditorSnapshot(text = textSb.toString(), spans = spans, lineBlocks = blocks)
    }
}

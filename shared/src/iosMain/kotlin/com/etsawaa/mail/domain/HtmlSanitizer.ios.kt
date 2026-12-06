package com.etsawaa.mail.domain

import com.fleeksoft.ksoup.Ksoup
import com.fleeksoft.ksoup.nodes.Document
import com.fleeksoft.ksoup.nodes.Element
import com.fleeksoft.ksoup.nodes.TextNode
import com.fleeksoft.ksoup.safety.Safelist

actual object HtmlSanitizer {
    private val URL_IN_CSS_REGEX = Regex("url\\(\\s*['\"]?https?:[^)]*\\)", RegexOption.IGNORE_CASE)
    private val CSS_IMPORT_REGEX = Regex("@import[^;]+;", RegexOption.IGNORE_CASE)
    private val CSS_EXPRESSION_REGEX = Regex("expression\\s*\\([^)]*\\)", RegexOption.IGNORE_CASE)
    private val PLAIN_URL_REGEX = Regex("\\bhttps?://[^\\s<]+", RegexOption.IGNORE_CASE)

    /**
     * Defense-in-depth device-side HTML email sanitizer matching webmail's `cleanEmailHtml`.
     * Strips scripts, iframes, forms, event handlers, and blocks remote http/https images & CSS URLs
     * unless `showImages == true`. Preserves safe inline `data:image/(png|jpeg|gif|webp);base64,...` images.
     */
    actual fun sanitizeIncomingEmailHtml(rawHtml: String, showImages: Boolean): SanitizedEmailResult {
        var blocked = false
        val doc = Ksoup.parseBodyFragment(rawHtml)
        doc.outputSettings().prettyPrint(false)

        // Remove dangerous active elements completely before Safelist cleaning
        doc.select("script, iframe, frame, frameset, object, embed, applet, form, input, button, textarea, select, meta, base, link").remove()

        // Inspect & sanitize <img> elements
        for (img in doc.select("img")) {
            val src = img.attr("src").trim()
            when {
                src.startsWith("http://", ignoreCase = true) || src.startsWith("https://", ignoreCase = true) -> {
                    if (!showImages) {
                        blocked = true
                        img.removeAttr("src")
                        img.removeAttr("srcset")
                        img.attr("style", "display:none")
                    } else {
                        img.removeAttr("srcset")
                    }
                }
                src.startsWith("data:image/", ignoreCase = true) -> {
                    val safeData = Regex("^data:image/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\\s]+$", RegexOption.IGNORE_CASE)
                        .matches(src)
                    if (!safeData) img.remove()
                }
                else -> {
                    // Strip unresolved cid:, javascript:, file:, etc.
                    img.remove()
                }
            }
        }

        // Clean inline style attributes & <style> blocks
        for (el in doc.getAllElements()) {
            // Strip any inline event handler attributes (onload, onclick, onerror...)
            val toRemove = el.attributes().map { it.key }.filter { it.lowercase().startsWith("on") }
            toRemove.forEach { el.removeAttr(it) }

            if (el.hasAttr("style")) {
                var st = el.attr("style")
                st = CSS_EXPRESSION_REGEX.replace(st, "")
                if (!showImages && URL_IN_CSS_REGEX.containsMatchIn(st)) {
                    blocked = true
                    st = URL_IN_CSS_REGEX.replace(st, "none")
                }
                el.attr("style", st)
            }
        }

        for (styleTag in doc.select("style")) {
            var css = styleTag.data()
            css = CSS_EXPRESSION_REGEX.replace(css, "")
            css = CSS_IMPORT_REGEX.replace(css, "")
            if (!showImages && URL_IN_CSS_REGEX.containsMatchIn(css)) {
                blocked = true
                css = URL_IN_CSS_REGEX.replace(css, "none")
            }
            styleTag.text("")
            styleTag.appendChild(com.fleeksoft.ksoup.nodes.DataNode(css))
        }

        val safelist = Safelist.relaxed()
            .addTags(
                "center", "font", "span", "div", "table", "thead", "tbody", "tfoot",
                "tr", "td", "th", "colgroup", "col", "hr", "s", "del", "ins", "style"
            )
            .addAttributes(":all", "style", "align", "valign", "width", "height", "bgcolor", "color", "dir", "lang", "class", "border", "cellpadding", "cellspacing", "colspan", "rowspan", "title")
            .addAttributes("a", "href", "target", "rel")
            .addAttributes("img", "src", "alt", "width", "height", "style")
            .addProtocols("a", "href", "http", "https", "mailto", "tel")
            .addProtocols("img", "src", "http", "https", "data")
            .addEnforcedAttribute("a", "rel", "noopener noreferrer nofollow")

        val cleanedBody = Ksoup.clean(doc.body().html(), safelist, outputSettings = Document.OutputSettings().prettyPrint(false))
        return SanitizedEmailResult(html = cleanedBody, blockedRemoteImages = blocked)
    }

    /**
     * Strict whitelist sanitizer for rich-text HTML composed inside the app before draft save or send.
     */
    actual fun sanitizeComposedHtml(rawHtml: String): String {
        val safelist = Safelist.none()
            .addTags(
                "p", "div", "br", "strong", "b", "em", "i", "u", "s", "del", "strike",
                "ul", "ol", "li", "blockquote", "a", "span", "hr"
            )
            .addAttributes(":all", "dir", "align")
            .addAttributes("a", "href", "target", "rel")
            .addProtocols("a", "href", "http", "https", "mailto", "tel")
            .addEnforcedAttribute("a", "rel", "noopener noreferrer nofollow")

        return Ksoup.clean(rawHtml, safelist, outputSettings = Document.OutputSettings().prettyPrint(false))
    }

    actual fun plainTextToHtml(text: String): String {
        val escaped = text
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
        val linked = PLAIN_URL_REGEX.replace(escaped) { m ->
            val u = m.value
            "<a href=\"$u\" rel=\"noopener noreferrer nofollow\">$u</a>"
        }
        return "<div dir=\"auto\" style=\"white-space:pre-wrap;word-wrap:break-word\">$linked</div>"
    }

    /**
     * Converts sanitised rich-text HTML into a clean, readable `text/plain` alternative
     * preserving paragraphs, bullet/numbered lists, blockquotes, and link URLs.
     */
    actual fun htmlToPlainText(html: String): String {
        val doc = Ksoup.parseBodyFragment(html)
        val sb = StringBuilder()

        fun renderNode(node: com.fleeksoft.ksoup.nodes.Node, listIndex: Int? = null, inQuote: Boolean = false) {
            when (node) {
                is TextNode -> {
                    sb.append(node.getWholeText().replace('\u00A0', ' '))
                }
                is Element -> {
                    val tag = node.tagName().lowercase()
                    when (tag) {
                        "br" -> sb.append("\n")
                        "hr" -> sb.append("\n---\n")
                        "a" -> {
                            val start = sb.length
                            node.childNodes().forEach { renderNode(it, inQuote = inQuote) }
                            val label = sb.substring(start).trim()
                            val href = node.attr("href").trim()
                            if (href.isNotEmpty() && label != href && !href.startsWith("mailto:$label")) {
                                sb.append(" (").append(href).append(")")
                            }
                        }
                        "ul" -> {
                            if (sb.isNotEmpty() && !sb.endsWith("\n")) sb.append("\n")
                            for (child in node.children()) {
                                if (child.tagName().equals("li", ignoreCase = true)) {
                                    sb.append("- ")
                                    child.childNodes().forEach { renderNode(it, inQuote = inQuote) }
                                    if (!sb.endsWith("\n")) sb.append("\n")
                                }
                            }
                            sb.append("\n")
                        }
                        "ol" -> {
                            if (sb.isNotEmpty() && !sb.endsWith("\n")) sb.append("\n")
                            var idx = 1
                            for (child in node.children()) {
                                if (child.tagName().equals("li", ignoreCase = true)) {
                                    sb.append(idx++).append(". ")
                                    child.childNodes().forEach { renderNode(it, inQuote = inQuote) }
                                    if (!sb.endsWith("\n")) sb.append("\n")
                                }
                            }
                            sb.append("\n")
                        }
                        "blockquote" -> {
                            if (sb.isNotEmpty() && !sb.endsWith("\n")) sb.append("\n")
                            val inner = StringBuilder()
                            val subText = htmlToPlainText(node.html())
                            subText.lines().forEach { line ->
                                inner.append("> ").append(line).append("\n")
                            }
                            sb.append(inner)
                            sb.append("\n")
                        }
                        "p", "div" -> {
                            if (sb.isNotEmpty() && !sb.endsWith("\n")) sb.append("\n")
                            node.childNodes().forEach { renderNode(it, listIndex, inQuote) }
                            if (!sb.endsWith("\n")) sb.append("\n\n")
                        }
                        else -> {
                            node.childNodes().forEach { renderNode(it, listIndex, inQuote) }
                        }
                    }
                }
            }
        }

        doc.body().childNodes().forEach { renderNode(it) }
        return sb.toString()
            .replace("\r\n", "\n")
            .replace(Regex("\n{3,}"), "\n\n")
            .trim()
    }
}

@file:OptIn(
    kotlinx.cinterop.ExperimentalForeignApi::class,
    androidx.compose.ui.ExperimentalComposeUiApi::class,
    org.jetbrains.compose.resources.ExperimentalResourceApi::class,
)

package com.etsawaa.mail.ui.components

import androidx.compose.runtime.Composable
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.viewinterop.UIKitView
import com.etsawaa.mail.platform.LocalIosServices
import com.etsawaa.mail.resources.Res
import kotlin.io.encoding.Base64
import kotlin.io.encoding.ExperimentalEncodingApi
import platform.WebKit.*
import platform.darwin.NSObject

@OptIn(ExperimentalEncodingApi::class)
@Composable
actual fun SafeMailWebView(
    sanitizedHtml: String,
    allowRemoteImages: Boolean,
    useDarkSurface: Boolean,
    isRtlUi: Boolean,
    modifier: Modifier,
) {
    val services = LocalIosServices.current
    val fonts = produceState<String?>(null) {
        val regular = Base64.encode(Res.readBytes("font/tajawal_regular.ttf"))
        val bold = Base64.encode(Res.readBytes("font/tajawal_bold.ttf"))
        value = """@font-face { font-family:Tajawal; src:url(data:font/ttf;base64,$regular); }
            @font-face { font-family:Tajawal; font-weight:700; src:url(data:font/ttf;base64,$bold); }"""
    }.value ?: return
    val client = remember(services) {
        object : NSObject(), WKNavigationDelegateProtocol {
            override fun webView(webView: WKWebView, decidePolicyForNavigationAction: WKNavigationAction, decisionHandler: (WKNavigationActionPolicy) -> Unit) {
                val url = decidePolicyForNavigationAction.request.URL
                val scheme = url?.scheme?.lowercase()
                if (decidePolicyForNavigationAction.navigationType == WKNavigationTypeLinkActivated) {
                    if (scheme in listOf("https", "http", "mailto", "tel")) url?.absoluteString?.let(services::openUrl)
                    decisionHandler(WKNavigationActionPolicy.WKNavigationActionPolicyCancel)
                } else {
                    decisionHandler(if (scheme == "about" || scheme == "data") WKNavigationActionPolicy.WKNavigationActionPolicyAllow else WKNavigationActionPolicy.WKNavigationActionPolicyCancel)
                }
            }
        }
    }
    val html = remember(sanitizedHtml, allowRemoteImages, useDarkSurface, isRtlUi, fonts) {
        val images = if (allowRemoteImages) "data: https: http:" else "data:"
        val background = if (useDarkSurface) "#1e1d1a" else "#ffffff"
        val foreground = if (useDarkSurface) "#f0ede6" else "#262521"
        val direction = if (isRtlUi) "rtl" else "ltr"
        """<!doctype html><html dir="$direction"><head><meta charset="utf-8">
            <meta name="viewport" content="width=device-width,initial-scale=1">
            <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src $images; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
            <style>$fonts body { background:$background; color:$foreground; margin:0; padding:12px; font:15px Tajawal; overflow-wrap:anywhere }
            img { max-width:100%; height:auto } table { max-width:100% } pre { white-space:pre-wrap }</style></head>
            <body>$sanitizedHtml</body></html>"""
    }
    val current = remember { arrayOfNulls<String>(1) }
    UIKitView(
        factory = {
            val config = WKWebViewConfiguration().apply {
                websiteDataStore = WKWebsiteDataStore.nonPersistentDataStore()
                defaultWebpagePreferences.allowsContentJavaScript = false
            }
            WKWebView(frame = kotlinx.cinterop.cValue(), configuration = config).apply {
                navigationDelegate = client
                clipsToBounds = true
                opaque = false
            }
        },
        modifier = modifier.clipToBounds(),
        update = { web ->
            if (current[0] != html) {
                current[0] = html
                web.loadHTMLString(html, baseURL = null)
            }
        },
        onRelease = { web -> web.stopLoading(); web.navigationDelegate = null; current[0] = null },
    )
}

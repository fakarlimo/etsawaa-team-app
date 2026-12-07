package com.etsawaa.mail.ui.components

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.graphics.Color as AndroidColor
import android.net.Uri
import android.view.ViewGroup
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream

private fun Context.unwrapActivityContext(): Context {
    var cur = this
    while (cur is ContextWrapper) {
        if (cur is Activity) return cur
        cur = cur.baseContext
    }
    return this
}

/**
 * Strictly isolated email HTML viewer:
 * - `javaScriptEnabled = false`, `allowFileAccess = false`, `allowContentAccess = false`, `domStorageEnabled = false`
 * - Clipped inside a native `FrameLayout` + Compose `clipToBounds()` so WebView never draws outside its pane bounds
 * - Serves bundled Tajawal fonts offline via `WebViewAssetLoader`
 * - Blocks 100% of external http/https subresource requests at the network layer unless `allowRemoteImages == true`
 * - Opens safe external links (`https`, `http`, `mailto`, `tel`) outside the app
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
actual fun SafeMailWebView(
    sanitizedHtml: String,
    allowRemoteImages: Boolean,
    useDarkSurface: Boolean,
    isRtlUi: Boolean,
    modifier: Modifier,
) {
    val rawContext = LocalContext.current
    val activityContext = remember(rawContext) { rawContext.unwrapActivityContext() }
    val assetLoader = remember(activityContext) {
        WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(activityContext))
            .build()
    }

    val bgHex = if (useDarkSurface) "#161922" else "#FFFFFF"
    val fgHex = if (useDarkSurface) "#E5E7EB" else "#2B2B2B"
    val linkHex = if (useDarkSurface) "#FF6B70" else "#BE0404"
    val borderHex = if (useDarkSurface) "#383F52" else "#CFCFCF"
    val mutedHex = if (useDarkSurface) "#9CA3AF" else "#6B6B6B"
    val defaultDir = if (isRtlUi) "rtl" else "auto"

    val wrappedDoc = remember(sanitizedHtml, useDarkSurface, isRtlUi) {
        """<!doctype html>
<html dir="$defaultDir">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<style>
@font-face {
  font-family: 'Tajawal';
  font-weight: 400;
  src: url('https://appassets.androidplatform.net/assets/fonts/tajawal_regular.ttf') format('truetype');
}
@font-face {
  font-family: 'Tajawal';
  font-weight: 700;
  src: url('https://appassets.androidplatform.net/assets/fonts/tajawal_bold.ttf') format('truetype');
}
html, body {
  margin: 0;
  padding: 0;
  background-color: $bgHex;
  color: $fgHex;
}
body {
  padding: 16px 18px 28px 18px;
  font-family: 'Tajawal', sans-serif;
  font-size: 15px;
  line-height: 1.72;
  overflow-wrap: anywhere;
  word-break: break-word;
}
img { max-width: 100%; height: auto; }
table { max-width: 100%; border-collapse: collapse; }
th, td { border-color: $borderHex; }
a { color: $linkHex; text-underline-offset: 2px; }
blockquote {
  margin: 12px 0;
  padding-inline-start: 14px;
  border-inline-start: 2px solid $borderHex;
  color: $mutedHex;
}
pre { white-space: pre-wrap; }
</style>
</head>
<body>$sanitizedHtml</body>
</html>"""
    }

    Box(modifier = modifier.clipToBounds()) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = {
                FrameLayout(activityContext).apply {
                    layoutParams = ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
                    clipChildren = true
                    clipToPadding = true

                    val wv = WebView(activityContext).apply {
                        layoutParams = FrameLayout.LayoutParams(
                            FrameLayout.LayoutParams.MATCH_PARENT,
                            FrameLayout.LayoutParams.MATCH_PARENT,
                        )
                        setLayerType(android.view.View.LAYER_TYPE_SOFTWARE, null)
                        setBackgroundColor(AndroidColor.parseColor(bgHex))
                        settings.apply {
                            javaScriptEnabled = false
                            allowFileAccess = false
                            allowContentAccess = false
                            domStorageEnabled = false
                            @Suppress("DEPRECATION")
                            databaseEnabled = false
                            @Suppress("DEPRECATION")
                            allowFileAccessFromFileURLs = false
                            @Suppress("DEPRECATION")
                            allowUniversalAccessFromFileURLs = false
                            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                            setSupportZoom(true)
                            builtInZoomControls = true
                            displayZoomControls = false
                            loadsImagesAutomatically = true
                        }
                    }
                    addView(wv)
                }
            },
            update = { container ->
                val webView = container.getChildAt(0) as WebView
                webView.setBackgroundColor(AndroidColor.parseColor(bgHex))
                webView.webViewClient = object : WebViewClient() {
                    override fun shouldInterceptRequest(
                        view: WebView?,
                        request: WebResourceRequest?,
                    ): WebResourceResponse? {
                        val req = request ?: return emptyBlockedResponse()
                        // Never block the inline HTML document passed via loadDataWithBaseURL
                        if (req.isForMainFrame) return null

                        val uri = req.url ?: return emptyBlockedResponse()
                        // Serve local bundled fonts safely
                        assetLoader.shouldInterceptRequest(uri)?.let { return it }
                        if (uri.host.equals("appassets.androidplatform.net", ignoreCase = true)) {
                            return emptyBlockedResponse()
                        }

                        val scheme = uri.scheme?.lowercase().orEmpty()
                        if (scheme == "data" || scheme == "about" || scheme == "blob") return null

                        // Network-level guard: block all remote subresource requests unless user chose "Show images"
                        if (!allowRemoteImages) {
                            return emptyBlockedResponse()
                        }
                        if (scheme != "https" && scheme != "http") {
                            return emptyBlockedResponse()
                        }
                        return null
                    }

                    override fun shouldOverrideUrlLoading(
                        view: WebView?,
                        request: WebResourceRequest?,
                    ): Boolean {
                        val uri = request?.url ?: return true
                        val scheme = uri.scheme?.lowercase().orEmpty()
                        if (scheme in setOf("https", "http", "mailto", "tel")) {
                            runCatching {
                                val intent = Intent(Intent.ACTION_VIEW, Uri.parse(uri.toString())).apply {
                                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                                }
                                activityContext.startActivity(intent)
                            }
                        }
                        return true
                    }
                }

                val desiredState = Pair(wrappedDoc, allowRemoteImages)
                if (webView.tag != desiredState) {
                    webView.tag = desiredState
                    webView.loadDataWithBaseURL(
                        "https://appassets.androidplatform.net/",
                        wrappedDoc,
                        "text/html",
                        "utf-8",
                        null,
                    )
                }
            },
        )
    }
}

private fun emptyBlockedResponse(): WebResourceResponse =
    WebResourceResponse(
        "text/plain",
        "utf-8",
        204,
        "Blocked",
        emptyMap(),
        ByteArrayInputStream(ByteArray(0)),
    )

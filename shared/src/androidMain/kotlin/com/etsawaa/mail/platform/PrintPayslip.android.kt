package com.etsawaa.mail.platform

import android.content.Context
import android.print.PrintAttributes
import android.print.PrintManager
import android.webkit.WebView
import android.webkit.WebViewClient

internal fun print(context: Context, html: String, jobName: String) {
        val web = WebView(context)
        web.settings.javaScriptEnabled = false
        web.webViewClient = object : WebViewClient() {
            override fun onPageFinished(view: WebView, url: String?) {
                val manager = context.getSystemService(Context.PRINT_SERVICE) as PrintManager
                manager.print(jobName, view.createPrintDocumentAdapter(jobName), PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build())
                held.remove(view)
            }
        }
        held.add(web)
        web.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
    }

    private val held = mutableListOf<WebView>()

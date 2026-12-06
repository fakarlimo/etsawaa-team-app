package com.etsawaa.mail.data

import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import java.util.concurrent.TimeUnit

internal actual fun createHttpClient(connectSeconds: Long, readSeconds: Long, writeSeconds: Long): HttpClient =
    HttpClient(OkHttp) {
        expectSuccess = false
        engine {
            config {
                connectTimeout(connectSeconds, TimeUnit.SECONDS)
                readTimeout(readSeconds, TimeUnit.SECONDS)
                writeTimeout(writeSeconds, TimeUnit.SECONDS)
            }
        }
    }

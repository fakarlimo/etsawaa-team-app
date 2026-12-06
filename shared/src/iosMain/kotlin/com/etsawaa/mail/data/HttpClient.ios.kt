package com.etsawaa.mail.data

import io.ktor.client.HttpClient
import io.ktor.client.engine.darwin.Darwin

internal actual fun createHttpClient(connectSeconds: Long, readSeconds: Long, writeSeconds: Long): HttpClient =
    HttpClient(Darwin) {
        expectSuccess = false
        engine {
            configureSession {
                timeoutIntervalForRequest = maxOf(connectSeconds, readSeconds, writeSeconds).toDouble()
            }
        }
    }

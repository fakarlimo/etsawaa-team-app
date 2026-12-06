package com.etsawaa.mail.platform

internal expect class PlatformLock() {
    fun <T> locked(block: () -> T): T
}

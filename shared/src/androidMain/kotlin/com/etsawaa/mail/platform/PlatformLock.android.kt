package com.etsawaa.mail.platform

internal actual class PlatformLock actual constructor() {
    private val lock = Any()

    actual fun <T> locked(block: () -> T): T = synchronized(lock, block)
}

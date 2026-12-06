@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.etsawaa.mail.platform

import platform.Foundation.NSRecursiveLock

internal actual class PlatformLock actual constructor() {
    private val lock = NSRecursiveLock()

    actual fun <T> locked(block: () -> T): T {
        lock.lock()
        try {
            return block()
        } finally {
            lock.unlock()
        }
    }
}

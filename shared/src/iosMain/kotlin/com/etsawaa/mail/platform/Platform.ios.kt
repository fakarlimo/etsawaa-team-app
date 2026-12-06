@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.etsawaa.mail.platform

import platform.Foundation.NSUUID

actual fun newId(): String = NSUUID().UUIDString.lowercase()

internal actual val isIosPlatform: Boolean = true

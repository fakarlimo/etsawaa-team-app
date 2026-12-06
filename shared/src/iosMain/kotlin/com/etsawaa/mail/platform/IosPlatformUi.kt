@file:OptIn(kotlinx.cinterop.ExperimentalForeignApi::class)

package com.etsawaa.mail.platform

import kotlinx.coroutines.IO
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.toComposeImageBitmap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.PlatformTextStyle
import com.etsawaa.mail.IosFilesReceiver
import com.etsawaa.mail.IosPermissionReceiver
import com.etsawaa.mail.IosServices
import kotlinx.cinterop.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okio.FileSystem
import okio.Path
import okio.Path.Companion.toPath
import org.jetbrains.skia.Image
import platform.CoreGraphics.CGRectMake
import platform.Foundation.NSData
import platform.Foundation.create
import platform.UIKit.*

internal val LocalIosServices = staticCompositionLocalOf<IosServices> { error("iOS native services not provided") }
internal val LocalIosBack = staticCompositionLocalOf<IosBack> { error("iOS navigation not provided") }

internal class IosBack {
    private val callbacks = mutableListOf<() -> Unit>()
    fun add(callback: () -> Unit) { callbacks.add(callback) }
    fun remove(callback: () -> Unit) { callbacks.remove(callback) }
    fun dispatch() { callbacks.lastOrNull()?.invoke() }
}

internal actual val appTextStyle: PlatformTextStyle? = null

@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
@Composable internal actual fun screenWidthDp(): Int =
    with(LocalDensity.current) { LocalWindowInfo.current.containerSize.width.toDp().value.toInt() }

@OptIn(androidx.compose.ui.ExperimentalComposeUiApi::class)
@Composable internal actual fun screenHeightDp(): Int =
    with(LocalDensity.current) { LocalWindowInfo.current.containerSize.height.toDp().value.toInt() }

@Composable internal actual fun BackHandler(enabled: Boolean, onBack: () -> Unit) {
    val back = LocalIosBack.current
    val current by rememberUpdatedState(onBack)
    DisposableEffect(back, enabled) {
        val callback: () -> Unit = { current() }
        if (enabled) back.add(callback)
        onDispose { if (enabled) back.remove(callback) }
    }
}

@Composable internal actual fun FoldSafeContent(content: @Composable BoxScope.() -> Unit) {
    Box(Modifier.fillMaxSize(), content = content)
}

@Composable internal actual fun rememberFoldPosture() = FoldPostureInfo()

@Composable internal actual fun rememberPlatformUi(): PlatformUi {
    val services = LocalIosServices.current
    return remember(services) { IosPlatformUi(services) }
}

internal class IosPlatformUi(private val services: IosServices) : PlatformUi {
    override fun openUrl(url: String) { check(services.openUrl(url)) { "Unable to open link" } }
    override fun openSettings() = services.openSettings()
    override fun finish() = Unit
    override fun copy(title: String, text: String, sensitive: Boolean) = services.setClipboard(text, sensitive)
    override fun printHtml(html: String, jobName: String) = services.printHtml(html, jobName)

    override suspend fun readFile(handle: String, maxBytes: Int): PickedFile = withContext(Dispatchers.IO) {
        val path = handle.toPath()
        require((FileSystem.SYSTEM.metadata(path).size ?: Long.MAX_VALUE) <= maxBytes) { "TOO_LARGE" }
        val bytes = FileSystem.SYSTEM.read(path) {
            readByteArray(maxBytes.toLong().coerceAtMost(FileSystem.SYSTEM.metadata(path).size ?: 0L))
        }
        PickedFile(path.name, services.mimeType(handle), bytes)
    }

    override fun recordVoice(): VoiceRecording {
        val path = services.cacheDirectory.toPath() / "voice-${newId()}.m4a"
        val recording = services.recordVoice(path.toString()) ?: error("Could not record audio")
        return object : VoiceRecording {
            override val file = path
            override fun close() = recording.close()
        }
    }

    override fun voicePlayer(): VoicePlayer {
        val player = services.createVoicePlayer()
        return object : VoicePlayer {
            override fun play(url: String, completed: () -> Unit, failed: () -> Unit) =
                player.play(url, object : IosPermissionReceiver {
                    override fun received(allowed: Boolean) { if (allowed) completed() else failed() }
                })
            override fun pause() = player.pause()
            override fun resume() = player.resume()
            override fun dispose() = player.dispose()
        }
    }
}

@Composable internal actual fun rememberPicker(mode: PickMode, types: Array<String>, onPicked: (List<String>) -> Unit): () -> Unit {
    val services = LocalIosServices.current
    val callback by rememberUpdatedState(onPicked)
    return { services.pick(mode.name, types.toList(), object : IosFilesReceiver {
        override fun received(paths: List<String>) = callback(paths)
    }) }
}

@Composable internal actual fun rememberExporter(mime: String, onError: () -> Unit): (String, ByteArray) -> Unit {
    val services = LocalIosServices.current
    val scope = rememberCoroutineScope()
    return { name, bytes ->
        scope.launch {
            val fs = FileSystem.SYSTEM
            val dir = services.cacheDirectory.toPath() / "exports" / newId()
            val file = dir / name
            runCatching {
                withContext(Dispatchers.IO) {
                    fs.createDirectories(dir)
                    fs.write(file) { write(bytes) }
                }
                services.share(file.toString(), object : IosPermissionReceiver {
                    override fun received(allowed: Boolean) {
                        runCatching { fs.deleteRecursively(dir) }
                        if (!allowed) onError()
                    }
                })
            }.onFailure { onError() }
        }
    }
}

@Composable internal actual fun rememberMicrophonePermission(onResult: (Boolean) -> Unit): () -> Unit {
    val services = LocalIosServices.current
    return { services.requestMicrophone(object : IosPermissionReceiver {
        override fun received(allowed: Boolean) = onResult(allowed)
    }) }
}

@Composable internal actual fun rememberMailNotificationPermission(onResult: () -> Unit): (() -> Unit)? = null
@Composable internal actual fun AndroidHealthCard() = Unit

internal actual fun decodeImage(bytes: ByteArray, maxSide: Int): ImageBitmap? = runCatching {
    val shrunk = prepareImage(bytes, maxSide, false, jpeg = false).first
    Image.makeFromEncoded(shrunk).toComposeImageBitmap()
}.getOrNull()

internal actual fun preparePhoto(bytes: ByteArray, square: Boolean): Triple<ByteArray, Int, Int> =
    prepareImage(bytes, if (square) 400 else 2000, square, jpeg = true)

private fun prepareImage(bytes: ByteArray, limit: Int, square: Boolean, jpeg: Boolean): Triple<ByteArray, Int, Int> {
    require(bytes.isNotEmpty())
    val input = bytes.usePinned { NSData.create(bytes = it.addressOf(0), length = bytes.size.toULong()) }
    val image = UIImage.imageWithData(input) ?: error("Image unavailable")
    val (width, height) = image.size.useContents { width to height }
    require(width >= 1 && height >= 1)
    val axis = if (square) minOf(width, height) else maxOf(width, height)
    val scale = minOf(1.0, limit / axis)
    val outputWidth = (if (square) minOf(width, height) * scale else width * scale).toInt().coerceAtLeast(1)
    val outputHeight = (if (square) minOf(width, height) * scale else height * scale).toInt().coerceAtLeast(1)
    UIGraphicsBeginImageContextWithOptions(platform.CoreGraphics.CGSizeMake(outputWidth.toDouble(), outputHeight.toDouble()), jpeg, 1.0)
    val rendered = try {
        image.drawInRect(CGRectMake((outputWidth - width * scale) / 2, (outputHeight - height * scale) / 2, width * scale, height * scale))
        UIGraphicsGetImageFromCurrentImageContext() ?: error("Image unavailable")
    } finally {
        UIGraphicsEndImageContext()
    }
    val data = (if (jpeg) UIImageJPEGRepresentation(rendered, 0.85) else UIImagePNGRepresentation(rendered))
        ?: error("Image unavailable")
    require(data.length <= (10 * 1024 * 1024).toULong())
    return Triple(data.bytes?.readBytes(data.length.toInt()) ?: error("Image unavailable"), outputWidth, outputHeight)
}

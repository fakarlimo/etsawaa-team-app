package com.etsawaa.mail.platform

import androidx.compose.foundation.layout.BoxScope
import androidx.compose.runtime.Composable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.staff.StaffRepository
import okio.Path

internal expect val appTextStyle: PlatformTextStyle?

data class AppInfo(val version: String, val build: Int, val android: Boolean)
val LocalAppInfo = staticCompositionLocalOf { AppInfo("", 0, false) }
const val APP_DOWNLOAD_URL = "https://apps.etsawaa.com"

internal data class PickedFile(val name: String, val mime: String, val bytes: ByteArray)
internal enum class PickMode { DOCUMENT, DOCUMENTS, PHOTO, PHOTOS, CAMERA }

internal interface PlatformUi {
    fun openUrl(url: String)
    fun openSettings()
    fun finish()
    fun copy(title: String, text: String, sensitive: Boolean = false)
    suspend fun readFile(handle: String, maxBytes: Int): PickedFile
    fun printHtml(html: String, jobName: String)
    fun recordVoice(): VoiceRecording
    fun voicePlayer(): VoicePlayer
}

internal interface VoiceRecording {
    val file: Path
    fun close()
}

internal interface VoicePlayer {
    fun play(url: String, completed: () -> Unit, failed: () -> Unit)
    fun pause()
    fun resume()
    fun dispose()
}

@Composable internal expect fun rememberPlatformUi(): PlatformUi
@Composable internal expect fun screenWidthDp(): Int
@Composable internal expect fun screenHeightDp(): Int
@Composable internal expect fun BackHandler(enabled: Boolean = true, onBack: () -> Unit)

@Composable
internal expect fun rememberPicker(
    mode: PickMode,
    types: Array<String> = arrayOf("*/*"),
    onPicked: (List<String>) -> Unit,
): () -> Unit

@Composable
internal expect fun rememberExporter(
    mime: String,
    onError: () -> Unit = {},
): (String, ByteArray) -> Unit

@Composable
internal expect fun rememberMicrophonePermission(onResult: (Boolean) -> Unit): () -> Unit

@Composable
internal expect fun rememberMailNotificationPermission(onResult: () -> Unit): (() -> Unit)?

@Composable
internal expect fun AndroidHealthCard()

@Composable internal expect fun FoldSafeContent(content: @Composable BoxScope.() -> Unit)

internal data class FoldPostureInfo(
    val isBookPosture: Boolean = false,
    val isTabletopPosture: Boolean = false,
    val hingeLeftDp: Dp? = null,
    val hingeWidthDp: Dp = 0.dp,
)

@Composable internal expect fun rememberFoldPosture(): FoldPostureInfo
internal expect fun decodeImage(bytes: ByteArray, maxSide: Int): ImageBitmap?
internal expect fun preparePhoto(bytes: ByteArray, square: Boolean = false): Triple<ByteArray, Int, Int>

interface StaffDevice {
    suspend fun registerStaffPush(repo: StaffRepository)
    suspend fun onStaffForeground(repo: StaffRepository)
}

val LocalStaffDevice = staticCompositionLocalOf<StaffDevice> { error("Staff device not provided") }

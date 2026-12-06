package com.etsawaa.mail.platform

import android.Manifest
import android.annotation.SuppressLint
import androidx.core.app.NotificationManagerCompat
import androidx.compose.material3.Icon
import android.app.Activity
import android.content.ClipData
import android.content.ClipDescription
import android.content.ClipboardManager
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.os.PersistableBundle
import android.os.PowerManager
import android.provider.OpenableColumns
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.PlatformTextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.window.layout.FoldingFeature
import androidx.window.layout.WindowInfoTracker
import androidx.window.layout.WindowLayoutInfo
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.kit.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import okio.Path
import okio.Path.Companion.toOkioPath
import java.io.ByteArrayOutputStream
import java.io.File

internal actual val appTextStyle: PlatformTextStyle? = PlatformTextStyle(includeFontPadding = false)

@Composable internal actual fun screenWidthDp(): Int = LocalConfiguration.current.screenWidthDp
@Composable internal actual fun screenHeightDp(): Int = LocalConfiguration.current.screenHeightDp

@Composable
internal actual fun BackHandler(enabled: Boolean, onBack: () -> Unit) {
    androidx.activity.compose.BackHandler(enabled, onBack)
}

@Composable
internal actual fun rememberPlatformUi(): PlatformUi {
    val context = LocalContext.current
    return remember(context) { AndroidPlatformUi(context) }
}

internal class AndroidPlatformUi(private val context: Context) : PlatformUi {
    override fun openUrl(url: String) {
        val uri = Uri.parse(url)
        val action = if (uri.scheme == "tel") Intent.ACTION_DIAL else Intent.ACTION_VIEW
        context.startActivity(Intent(action, uri))
    }

    override fun openSettings() {
        context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
    }

    override fun finish() {
        context.findActivity()?.finish()
    }

    override fun copy(title: String, text: String, sensitive: Boolean) {
        val clip = ClipData.newPlainText(title, text)
        if (sensitive && Build.VERSION.SDK_INT >= 33) {
            clip.description.extras = PersistableBundle().apply { putBoolean(ClipDescription.EXTRA_IS_SENSITIVE, true) }
        }
        context.getSystemService(ClipboardManager::class.java).setPrimaryClip(clip)
    }

    override suspend fun readFile(handle: String, maxBytes: Int): PickedFile = withContext(Dispatchers.IO) {
        val uri = Uri.parse(handle)
        val resolver = context.contentResolver
        val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use { cursor ->
            if (!cursor.moveToFirst()) return@use null
            if (!cursor.isNull(1)) require(cursor.getLong(1) <= maxBytes) { "TOO_LARGE" }
            cursor.getString(0)
        } ?: "attachment"
        val bytes = resolver.openInputStream(uri)?.use { input ->
            val buffer = ByteArray(8192)
            val output = ByteArrayOutputStream()
            while (true) {
                val count = input.read(buffer)
                if (count < 0) break
                require(output.size() + count <= maxBytes) { "TOO_LARGE" }
                output.write(buffer, 0, count)
            }
            output.toByteArray()
        } ?: error("File unavailable")
        PickedFile(name, resolver.getType(uri) ?: "application/octet-stream", bytes)
    }

    override fun printHtml(html: String, jobName: String) = print(context, html, jobName)

    override fun recordVoice(): VoiceRecording {
        val file = File(context.cacheDir, "voice-${newId()}.m4a")
        val recorder = if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()
        try {
            with(recorder) {
                setAudioSource(MediaRecorder.AudioSource.MIC)
                setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
                setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
                setAudioEncodingBitRate(64_000)
                setAudioSamplingRate(44_100)
                setMaxDuration(600_000)
                setOutputFile(file.absolutePath)
                prepare()
                start()
            }
        } catch (e: Exception) {
            recorder.release()
            file.delete()
            throw e
        }
        return object : VoiceRecording {
            override val file: Path = file.toOkioPath()
            override fun close() {
                runCatching { recorder.stop() }
                recorder.release()
            }
        }
    }

    override fun voicePlayer(): VoicePlayer {
        val player = MediaPlayer()
        return object : VoicePlayer {
            override fun play(url: String, completed: () -> Unit, failed: () -> Unit) {
                player.reset()
                player.setDataSource(url)
                player.setOnCompletionListener { completed() }
                player.setOnErrorListener { _, _, _ -> failed(); true }
                player.setOnPreparedListener { it.start() }
                player.prepareAsync()
            }

            override fun pause() = player.pause()
            override fun resume() = player.start()
            override fun dispose() = player.release()
        }
    }
}

@Composable internal actual fun rememberPicker(mode: PickMode, types: Array<String>, onPicked: (List<String>) -> Unit): () -> Unit {
    val context = LocalContext.current
    fun picked(uris: List<Uri>) {
        uris.forEach {
            runCatching { context.contentResolver.takePersistableUriPermission(it, Intent.FLAG_GRANT_READ_URI_PERMISSION) }
        }
        onPicked(uris.map(Uri::toString))
    }
    return when (mode) {
        PickMode.DOCUMENT -> {
            val launcher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri -> picked(listOfNotNull(uri)) }
            ({ launcher.launch(types) })
        }
        PickMode.DOCUMENTS -> {
            val launcher = rememberLauncherForActivityResult(ActivityResultContracts.OpenMultipleDocuments(), ::picked)
            ({ launcher.launch(types) })
        }
        PickMode.PHOTO -> {
            val launcher = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> picked(listOfNotNull(uri)) }
            ({ launcher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) })
        }
        PickMode.PHOTOS -> {
            val launcher = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(10), ::picked)
            ({ launcher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) })
        }
        PickMode.CAMERA -> {
            val target = remember { mutableStateOf<Uri?>(null) }
            val launcher = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok ->
                val uri = target.value
                target.value = null
                if (ok && uri != null) onPicked(listOf(uri.toString()))
            }
            ({
                val file = File(context.cacheDir, "attachments/camera-${newId()}.jpg")
                file.parentFile?.mkdirs()
                val uri = androidx.core.content.FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
                target.value = uri
                launcher.launch(uri)
            })
        }
    }
}

@Composable
internal actual fun rememberExporter(mime: String, onError: () -> Unit): (String, ByteArray) -> Unit {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf<ByteArray?>(null) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(mime)) { uri ->
        val bytes = pending
        pending = null
        if (uri != null && bytes != null) scope.launch {
            runCatching {
                withContext(Dispatchers.IO) {
                    context.contentResolver.openOutputStream(uri)?.use { it.write(bytes) } ?: error("File unavailable")
                }
            }.onFailure { onError() }
        }
    }
    return { name, bytes -> pending = bytes; launcher.launch(name) }
}

@Composable
internal actual fun rememberMicrophonePermission(onResult: (Boolean) -> Unit): () -> Unit {
    val context = LocalContext.current
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission(), onResult = onResult)
    return {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) onResult(true)
        else launcher.launch(Manifest.permission.RECORD_AUDIO)
    }
}

@Composable
internal actual fun rememberMailNotificationPermission(onResult: () -> Unit): (() -> Unit)? {
    val context = LocalContext.current
    val requester = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { onResult() }
    if (Build.VERSION.SDK_INT < 33 || ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) return null
    return { requester.launch(Manifest.permission.POST_NOTIFICATIONS) }
}

private fun Context.findActivity(): Activity? {
    var ctx = this
    while (ctx is ContextWrapper) {
        if (ctx is Activity) return ctx
        ctx = ctx.baseContext
    }
    return null
}

@Composable
internal actual fun rememberFoldPosture(): FoldPostureInfo {
    val context = LocalContext.current
    val density = LocalDensity.current
    val activity = remember(context) { context.findActivity() }
    var posture by remember { mutableStateOf(FoldPostureInfo()) }
    LaunchedEffect(activity, density) {
        if (activity == null) {
            posture = FoldPostureInfo()
            return@LaunchedEffect
        }
        WindowInfoTracker.getOrCreate(activity).windowLayoutInfo(activity).collect { layoutInfo ->
            val fold = layoutInfo.displayFeatures.filterIsInstance<FoldingFeature>().firstOrNull()
            posture = if (fold == null) {
                FoldPostureInfo()
            } else {
                val isBook = fold.orientation == FoldingFeature.Orientation.VERTICAL &&
                    (fold.state == FoldingFeature.State.HALF_OPENED || fold.isSeparating)
                val isTabletop = fold.orientation == FoldingFeature.Orientation.HORIZONTAL &&
                    fold.state == FoldingFeature.State.HALF_OPENED
                val leftDp = with(density) { fold.bounds.left.toDp() }
                val widthDp = with(density) { fold.bounds.width().toDp() }
                FoldPostureInfo(
                    isBookPosture = isBook,
                    isTabletopPosture = isTabletop,
                    hingeLeftDp = if (isBook) leftDp else null,
                    hingeWidthDp = widthDp,
                )
            }
        }
    }
    return posture
}

/** Keep a staff form or list on one usable pane of a separating hinge, in window coordinates. */
@Composable
internal actual fun FoldSafeContent(content: @Composable BoxScope.() -> Unit) {
    val context=LocalContext.current
    val activity=remember(context){generateSequence(context){(it as? ContextWrapper)?.baseContext}.filterIsInstance<Activity>().firstOrNull()}
    val owner=LocalLifecycleOwner.current
    val info by produceState<WindowLayoutInfo?>(null,activity,owner){
        if(activity!=null)owner.lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED){WindowInfoTracker.getOrCreate(context).windowLayoutInfo(activity).collect{value=it}}
    }
    val density=LocalDensity.current
    val rtl=LocalLayoutDirection.current==LayoutDirection.Rtl
    var origin by remember{mutableStateOf(Offset.Zero)}
    BoxWithConstraints(Modifier.fillMaxSize().onGloballyPositioned{origin=it.positionInWindow()}) {
        val hinge=info?.displayFeatures?.filterIsInstance<FoldingFeature>()?.firstOrNull{it.isSeparating}
        var width=maxWidth;var height=maxHeight;var alignment=Alignment.TopStart
        if(hinge!=null){with(density){
            if(hinge.orientation==FoldingFeature.Orientation.VERTICAL){
                val left=(hinge.bounds.left-origin.x).toDp().coerceIn(0.dp,maxWidth)
                val right=(origin.x+maxWidth.toPx()-hinge.bounds.right).toDp().coerceIn(0.dp,maxWidth)
                if(left>0.dp && right>0.dp){val preferRight=if(rtl)right>=minOf(280.dp,left) else left<minOf(280.dp,right);width=if(preferRight)right else left;alignment=if(preferRight==rtl)Alignment.TopStart else Alignment.TopEnd}
            }else{
                val top=(hinge.bounds.top-origin.y).toDp().coerceIn(0.dp,maxHeight)
                val bottom=(origin.y+maxHeight.toPx()-hinge.bounds.bottom).toDp().coerceIn(0.dp,maxHeight)
                if(top>0.dp && bottom>0.dp){val preferBottom=top<minOf(240.dp,bottom);height=if(preferBottom)bottom else top;alignment=if(preferBottom)Alignment.BottomStart else Alignment.TopStart}
            }
        }}
        Box(Modifier.align(alignment).width(width).height(height),content=content)
    }
}

internal actual fun decodeImage(bytes: ByteArray, maxSide: Int): ImageBitmap? {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
        var sample = 1
        while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxSide) sample *= 2
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size, BitmapFactory.Options().apply { inSampleSize = sample })?.asImageBitmap()
    }
internal actual fun preparePhoto(bytes: ByteArray, square: Boolean): Triple<ByteArray, Int, Int> {
    val raw = bytes
    if (square) return squareJpeg(raw)
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 2000) sample *= 2
    var bmp = BitmapFactory.decodeByteArray(raw, 0, raw.size, BitmapFactory.Options().apply { inSampleSize = sample })
        ?: error("decode")
    val orientation = runCatching { android.media.ExifInterface(java.io.ByteArrayInputStream(raw)).getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION,1) }.getOrDefault(1)
    val matrix = android.graphics.Matrix().apply {
        when(orientation) {
            2 -> setScale(-1f,1f); 3 -> setRotate(180f); 4 -> setScale(1f,-1f)
            5 -> { setRotate(90f); postScale(-1f,1f) }; 6 -> setRotate(90f)
            7 -> { setRotate(270f); postScale(-1f,1f) }; 8 -> setRotate(270f)
        }
    }
    if(orientation != 1) bmp = Bitmap.createBitmap(bmp,0,0,bmp.width,bmp.height,matrix,true)
    val scale = 2000f / maxOf(bmp.width, bmp.height)
    if (scale < 1f) bmp = Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt(), (bmp.height * scale).toInt(), true)
    val out = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
    val bytes = out.toByteArray()
    require(bytes.size <= 10 * 1024 * 1024)
    return Triple(bytes, bmp.width, bmp.height)
}
private fun squareJpeg(raw: ByteArray): Triple<ByteArray, Int, Int> {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
    var sample = 1
    while (minOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 400) sample *= 2
    val bmp = BitmapFactory.decodeByteArray(raw, 0, raw.size, BitmapFactory.Options().apply { inSampleSize = sample }) ?: error("decode")
    val side = minOf(bmp.width, bmp.height)
    val crop = Bitmap.createBitmap(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side)
    val out = ByteArrayOutputStream()
    Bitmap.createScaledBitmap(crop, 400, 400, true).compress(Bitmap.CompressFormat.JPEG, 90, out)
    return Triple(out.toByteArray(), 400, 400)
}
@SuppressLint("BatteryLife")
@Composable
internal actual fun AndroidHealthCard() {
    val t = tr()
    val context = LocalContext.current
    var tick by remember { mutableIntStateOf(0) }
    val owner = LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_RESUME) tick++ }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    val notificationsOn = remember(tick) { NotificationManagerCompat.from(context).areNotificationsEnabled() }
    val batteryFree = remember(tick) { (context.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(context.packageName) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { tick++ }
    if (notificationsOn && batteryFree) return
    AppCard(color = pal.statusWarningSoft) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(AppIcons.Bell, null, Modifier.size(22.dp), tint = pal.statusWarning)
            T(t.pick("حتى تصلك الإشعارات فورًا حتى والتطبيق مغلق", "So notifications arrive instantly, even with the app closed"), Modifier.weight(1f), size = 14.sp, weight = FontWeight.Bold, color = pal.statusWarning)
        }
        if (!notificationsOn) Btn(t.pick("السماح بالإشعارات", "Allow notifications"), {
            if (Build.VERSION.SDK_INT >= 33) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
            else context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
        }, Modifier.fillMaxWidth(), height = 46.dp, icon = AppIcons.Bell)
        if (!batteryFree) {
            T(t.pick("استثنِ التطبيق من توفير البطارية حتى لا يوقف الهاتف الإشعارات.", "Exclude the app from battery saving so the phone does not stop notifications."), size = 13.sp, color = pal.statusWarning)
            Btn(t.pick("استثناء من توفير البطارية", "Exclude from battery saving"), {
                runCatching { context.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))) }
                    .onFailure { context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
            }, Modifier.fillMaxWidth(), kind = BtnKind.Dark, height = 46.dp, icon = AppIcons.Battery)
            val brand = Build.MANUFACTURER.lowercase()
            if (brand in setOf("xiaomi", "redmi", "poco", "oppo", "realme", "vivo", "huawei", "honor", "samsung", "oneplus", "infinix", "tecno"))
                T(t.pick("على بعض الهواتف (مثل شاومي وأوبو وسامسونج) فعّل أيضًا «التشغيل التلقائي» للتطبيق من إعدادات الهاتف.", "On some phones (such as Xiaomi, Oppo and Samsung) also turn on auto-start for the app in the phone settings."), size = 12.sp, color = pal.statusWarning)
        }
    }
}

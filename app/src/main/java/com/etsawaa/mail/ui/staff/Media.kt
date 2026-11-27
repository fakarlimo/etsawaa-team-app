@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.etsawaa.mail.ui.staff

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.BtnKind
import com.etsawaa.mail.ui.kit.EmptyState
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.Field
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.Notice
import com.etsawaa.mail.ui.kit.RoundIcon
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID

// ---------- photo posts (up to 10 photos with captions; admins delete) ----------

private class Draft(val uri: Uri) { var caption by mutableStateOf(""); var progress by mutableStateOf(0f) }

@Composable
fun PhotoPosts(businessId: String, admin: Boolean) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var reload by remember { mutableIntStateOf(0) }
    val posts = produceState<List<JsonObject>?>(null, businessId, reload) {
        value = runCatching { (repo.rpc("list_photo_posts", buildJsonObject { put("p_business", businessId) }) as? JsonArray)?.map { it.jsonObject } }.getOrNull() ?: emptyList()
    }.value
    val drafts = remember { mutableStateListOf<Draft>() }
    var note by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    // The system photo picker needs no storage permission on any supported Android version.
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(10)) { uris ->
        uris.take(10 - drafts.size).forEach { drafts.add(Draft(it)) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        AppCard {
            T(t.pick("منشور صور جديد", "New photo post"), size = 15.sp, weight = FontWeight.Bold)
            if (drafts.isNotEmpty()) drafts.forEachIndexed { i, d ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    LocalThumb(d.uri, Modifier.size(64.dp).clip(RoundedCornerShape(12.dp)))
                    Column(Modifier.weight(1f)) {
                        Field(d.caption, { d.caption = it }, t.pick("تعليق على الصورة (اختياري)", "Caption (optional)"))
                        if (busy) LinearProgressIndicator({ d.progress }, Modifier.fillMaxWidth(), color = pal.brandAction)
                    }
                    if (!busy) RoundIcon(AppIcons.Close, t("Delete"), { drafts.removeAt(i) })
                }
            }
            Field(note, { note = it }, t.pick("ملاحظة (اختياري)", "Note (optional)"), singleLine = false)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(t.pick("اختيار صور", "Choose photos"), { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
                    Modifier.weight(1f), kind = BtnKind.Outline, icon = AppIcons.Image, enabled = !busy && drafts.size < 10, height = 46.dp)
                Btn(t.pick("نشر", "Post"), {
                    busy = true; error = null
                    scope.launch {
                        try {
                            val me = repo.client.userId().orEmpty()
                            val postId = UUID.randomUUID().toString()
                            val photos = buildJsonArray {
                                drafts.forEach { d ->
                                    val (bytes, w, h) = withContext(Dispatchers.Default) { compress(context, d.uri) }
                                    val path = "$businessId/$me/$postId/${UUID.randomUUID()}.jpg"
                                    d.progress = 0.3f
                                    repo.client.upload("merchant-photos", path, bytes, "image/jpeg", upsert = false)
                                    d.progress = 1f
                                    add(buildJsonObject { put("storage_path", path); put("width", w); put("height", h); put("caption", d.caption.trim()); put("size_bytes", bytes.size) })
                                }
                            }
                            repo.rpc("add_photo_post", buildJsonObject { put("p_business", businessId); put("p_note", note.trim()); put("p_photos", photos) })
                            drafts.clear(); note = ""; reload++
                        } catch (e: com.etsawaa.mail.staff.StaffException) { error = e.code } catch (e: Exception) { error = "PHOTO_SIZE" }
                        busy = false
                    }
                }, Modifier.weight(1f), busy = busy, enabled = drafts.isNotEmpty(), height = 46.dp)
            }
            error?.let { ErrorBanner(if (it == "PHOTO_SIZE") t.pick("تعذر تجهيز الصورة. اختر صورة أخرى.", "The photo could not be prepared. Choose another photo.") else t.error(it)) }
        }
        when {
            posts == null -> Loading()
            posts.isEmpty() -> EmptyState(t.pick("لا توجد صور", "No photos"), icon = AppIcons.Image)
            else -> posts.forEach { p ->
                AppCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Avatar(p.str("author_id"), repo.name(p.str("author_id")), 32.dp)
                        Column(Modifier.weight(1f)) {
                            T(repo.name(p.str("author_id")), size = 13.sp, weight = FontWeight.Bold)
                            T(dateTime(p.str("created_at"), ar), size = 11.sp, color = pal.textMuted)
                        }
                        if (admin) RoundIcon(AppIcons.Trash, t("Delete"), {
                            scope.launch {
                                runCatching {
                                    val paths = repo.rpc("delete_photo_post", buildJsonObject { put("p_id", p.str("id")) })
                                    val list = (paths as? JsonArray)?.map { it.toString().trim('"') }.orEmpty()
                                    runCatching { repo.client.removeObjects("merchant-photos", list) }
                                }
                                reload++
                            }
                        })
                    }
                    p.strOrNull("note")?.takeIf { it.isNotBlank() }?.let { T(it, size = 14.sp, color = pal.textBody) }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        (p["photos"] as? JsonArray)?.map { it.jsonObject }?.forEach { f ->
                            Column(Modifier.width(150.dp)) {
                                PortalImage("merchant-photos", f.str("storage_path"), f.strOrNull("caption"), Modifier.fillMaxWidth().aspectRatio(1f).clip(RoundedCornerShape(14.dp)))
                                f.strOrNull("caption")?.takeIf { it.isNotBlank() }?.let { T(it, size = 12.sp, color = pal.textMuted, maxLines = 2) }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun LocalThumb(uri: Uri, modifier: Modifier) {
    val context = LocalContext.current
    val bmp = produceState<androidx.compose.ui.graphics.ImageBitmap?>(null, uri) {
        value = withContext(Dispatchers.IO) {
            runCatching { context.contentResolver.openInputStream(uri)?.use { PortalImages.decode(it.readBytes(), 160) } }.getOrNull()
        }
    }.value
    if (bmp != null) androidx.compose.foundation.Image(bmp, null, modifier, contentScale = androidx.compose.ui.layout.ContentScale.Crop)
    else androidx.compose.foundation.layout.Box(modifier)
}

/** Shrinks to at most 2000 px on the long side and JPEG 85%, like the website. */
private fun compress(context: Context, uri: Uri): Triple<ByteArray, Int, Int> {
    val raw = context.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
    var sample = 1
    while (maxOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 2000) sample *= 2
    var bmp = BitmapFactory.decodeByteArray(raw, 0, raw.size, BitmapFactory.Options().apply { inSampleSize = sample })
        ?: error("decode")
    val scale = 2000f / maxOf(bmp.width, bmp.height)
    if (scale < 1f) bmp = Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt(), (bmp.height * scale).toInt(), true)
    val out = ByteArrayOutputStream()
    bmp.compress(Bitmap.CompressFormat.JPEG, 85, out)
    val bytes = out.toByteArray()
    require(bytes.size <= 10 * 1024 * 1024)
    return Triple(bytes, bmp.width, bmp.height)
}

// ---------- voice notes (record with the microphone, up to 10 minutes) ----------

@Composable
fun VoiceNotes(businessId: String, admin: Boolean) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var reload by remember { mutableIntStateOf(0) }
    val notes = produceState<List<JsonObject>?>(null, businessId, reload) {
        value = runCatching { repo.client.select("business_voice_notes", "business_id=eq.$businessId&order=created_at.desc") }.getOrNull() ?: emptyList()
    }.value
    var recorder by remember { mutableStateOf<MediaRecorder?>(null) }
    var file by remember { mutableStateOf<File?>(null) }
    var seconds by remember { mutableIntStateOf(0) }
    var recorded by remember { mutableStateOf(false) }
    var comment by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var denied by remember { mutableStateOf(false) }
    var playing by remember { mutableStateOf<String?>(null) }
    val player = remember { MediaPlayer() }
    DisposableEffect(Unit) { onDispose { runCatching { player.release() }; runCatching { recorder?.release() } } }

    fun start() {
        val f = File(context.cacheDir, "voice-${System.currentTimeMillis()}.m4a")
        val r = (if (Build.VERSION.SDK_INT >= 31) MediaRecorder(context) else @Suppress("DEPRECATION") MediaRecorder()).apply {
            setAudioSource(MediaRecorder.AudioSource.MIC)
            setOutputFormat(MediaRecorder.OutputFormat.MPEG_4)
            setAudioEncoder(MediaRecorder.AudioEncoder.AAC)
            setAudioEncodingBitRate(64_000)
            setAudioSamplingRate(44_100)
            setMaxDuration(600_000)
            setOutputFile(f.absolutePath)
            prepare(); start()
        }
        recorder = r; file = f; seconds = 0; recorded = false
    }
    fun stop() { runCatching { recorder?.stop() }; runCatching { recorder?.release() }; recorder = null; recorded = file?.exists() == true }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (ok) { denied = false; runCatching { start() } } else denied = true }
    LaunchedEffect(recorder) { while (recorder != null) { delay(1000); seconds++; if (seconds >= 600) stop() } }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        AppCard {
            T(t.pick("ملاحظة صوتية جديدة", "New voice note"), size = 15.sp, weight = FontWeight.Bold)
            if (denied) {
                Notice(t.pick("يحتاج التطبيق إذن الميكروفون لتسجيل الملاحظات الصوتية. يمكنك السماح به من إعدادات التطبيق.", "The app needs microphone access to record voice notes. You can allow it in the app settings."), warning = true, icon = AppIcons.Mic)
                Btn(t.pick("فتح إعدادات التطبيق", "Open app settings"), {
                    context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
                }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, height = 44.dp)
            }
            val clock = "%d:%02d".format(seconds / 60, seconds % 60)
            when {
                recorder != null -> Btn(t.pick("إيقاف التسجيل $clock", "Stop recording $clock"), { stop() }, Modifier.fillMaxWidth(), kind = BtnKind.Danger, icon = AppIcons.Pause)
                recorded -> {
                    T(t.pick("تسجيل جاهز: $clock", "Recording ready: $clock"), size = 13.sp, color = pal.textBody)
                    Field(comment, { comment = it }, t.pick("تعليق (اختياري)", "Comment (optional)"))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Btn(t("Delete"), { file?.delete(); file = null; recorded = false }, Modifier.weight(1f), kind = BtnKind.Outline, height = 46.dp, enabled = !busy)
                        Btn(t("Save"), {
                            busy = true; error = null
                            scope.launch {
                                try {
                                    val f = file!!
                                    val me = repo.client.userId().orEmpty()
                                    val path = "$businessId/$me/${UUID.randomUUID()}.m4a"
                                    repo.client.upload("voice-notes", path, withContext(Dispatchers.IO) { f.readBytes() }, "audio/mp4", upsert = false)
                                    repo.rpc("add_voice_note", buildJsonObject {
                                        put("p_business", businessId); put("p_path", path); put("p_duration", seconds)
                                        if (comment.isBlank()) put("p_comment", JsonNull) else put("p_comment", comment.trim())
                                    })
                                    f.delete(); file = null; recorded = false; comment = ""; reload++
                                } catch (e: com.etsawaa.mail.staff.StaffException) { error = e.code }
                                busy = false
                            }
                        }, Modifier.weight(1f), busy = busy, height = 46.dp)
                    }
                }
                else -> Btn(t.pick("تسجيل ملاحظة صوتية", "Record a voice note"), {
                    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) runCatching { start() }
                    else permission.launch(Manifest.permission.RECORD_AUDIO)
                }, Modifier.fillMaxWidth(), icon = AppIcons.Mic)
            }
            error?.let { ErrorBanner(t.error(it)) }
        }
        when {
            notes == null -> Loading()
            notes.isEmpty() -> EmptyState(t.pick("لا توجد ملاحظات صوتية", "No voice notes"), icon = AppIcons.Mic)
            else -> notes.forEach { n ->
                val id = n.str("id")
                AppCard {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        RoundIcon(if (playing == id) AppIcons.Pause else AppIcons.Play, t.pick("تشغيل", "Play"), {
                            scope.launch {
                                if (playing == id) { runCatching { player.stop() }; playing = null; return@launch }
                                runCatching {
                                    val url = repo.client.signedUrl("voice-notes", n.str("storage_path"), 3600)
                                    player.reset(); player.setDataSource(url); player.setOnCompletionListener { playing = null }
                                    player.prepareAsync(); player.setOnPreparedListener { it.start() }
                                    playing = id
                                }
                            }
                        })
                        Column(Modifier.weight(1f)) {
                            T("${repo.name(n.str("author_id"))} · ${"%d:%02d".format(n.num("duration_seconds").toInt() / 60, n.num("duration_seconds").toInt() % 60)}", size = 13.sp, weight = FontWeight.Bold)
                            T(dateTime(n.str("created_at"), ar), size = 11.sp, color = pal.textMuted)
                        }
                        if (admin || n.str("author_id") == profile()?.str("id")) RoundIcon(AppIcons.Trash, t("Delete"), {
                            scope.launch {
                                runCatching {
                                    val path = repo.rpc("delete_voice_note", buildJsonObject { put("p_id", id) }).toString().trim('"')
                                    repo.client.removeObjects("voice-notes", listOf(path))
                                }
                                reload++
                            }
                        })
                    }
                    n.strOrNull("comment")?.takeIf { it.isNotBlank() }?.let { T(it, size = 13.sp, color = pal.textBody) }
                }
            }
        }
    }
}

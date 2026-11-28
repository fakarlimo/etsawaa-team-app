package com.etsawaa.mail.ui.staff

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.kit.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

private val ID_TYPES = mapOf("image/jpeg" to "jpeg", "image/png" to "png", "image/webp" to "webp", "application/pdf" to "pdf")
private const val ID_MAX_BYTES = 10L * 1024 * 1024

/** Opens a one-minute signed link for a document (the server checks access and records it). */
private suspend fun openDocument(repo: StaffRepository, context: android.content.Context, id: String) {
    val url = repo.client.serverCommand("signed_document", buildJsonObject { put("id", id) }).str("url")
    if (url.isBlank()) throw StaffException("DOCUMENT_UNAVAILABLE")
    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
}

/** Front and back of the national ID for the signed-in employee: upload, view, and request a replacement once locked. */
@Composable
fun MyIdentityDocuments() {
    val t = tr()
    val repo = LocalStaff.current
    val toast = LocalToast.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val me = profile()?.str("id")
    val docs = rows("identity_documents").rows.filter { it.str("employee_id") == me }
    var uploadingSide by remember { mutableStateOf<String?>(null) }
    var pickSide by rememberSaveable { mutableStateOf<String?>(null) }
    var replaceSide by rememberSaveable { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        val side = pickSide ?: return@rememberLauncherForActivityResult
        pickSide = null
        if (uri == null || me == null) return@rememberLauncherForActivityResult
        scope.launch {
            uploadingSide = side; error = null
            try {
                val resolver = context.contentResolver
                val mime = resolver.getType(uri).orEmpty()
                val ext = ID_TYPES[mime] ?: throw StaffException("INVALID_FILE")
                val bytes = withContext(Dispatchers.IO) {
                    val size = resolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: -1L
                    if (size > ID_MAX_BYTES) throw StaffException("FILE_TOO_LARGE")
                    resolver.openInputStream(uri)?.use { input ->
                        val out = java.io.ByteArrayOutputStream()
                        val buf = ByteArray(64 * 1024)
                        var total = 0L
                        while (true) {
                            val n = input.read(buf); if (n < 0) break
                            total += n; if (total > ID_MAX_BYTES) throw StaffException("FILE_TOO_LARGE")
                            out.write(buf, 0, n)
                        }
                        out.toByteArray()
                    } ?: throw StaffException("INVALID_FILE")
                }
                val path = "$me/$side/${java.util.UUID.randomUUID()}.$ext"
                repo.client.upload("identity", path, bytes, mime, upsert = false)
                repo.serverCommand("register_identity", buildJsonObject { put("side", side); put("object_path", path) })
                repo.load("identity_documents")
                toast(t("Saved successfully"))
            } catch (e: kotlinx.coroutines.CancellationException) { throw e }
            catch (e: Exception) { error = (e as? StaffException)?.code ?: "UPLOAD_FAILED" }
            finally { uploadingSide = null }
        }
    }

    AppCard {
        SectionTitle(t("Identity documents"))
        Notice(t("Only you and authorized administrators can access these documents."), icon = AppIcons.Lock)
        error?.let { ErrorBanner(identityError(t, it)) }
        listOf("front", "back").forEach { side ->
            val doc = docs.firstOrNull { it.str("side") == side }
            DocumentSide(side, doc, onView = { id -> scope.launch { try { openDocument(repo, context, id) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { error = (e as? StaffException)?.code ?: "DOCUMENT_UNAVAILABLE" } } }) {
                if (doc == null || doc.bool("unlocked")) {
                    Btn(t("Upload document"), { pickSide = side; picker.launch(ID_TYPES.keys.toTypedArray()) }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, icon = AppIcons.Upload, busy = uploadingSide == side, enabled = uploadingSide == null)
                } else if (replaceSide == side) {
                    NativeForm("Request replacement", listOf(textInput("reason", "Reason")), identity = "replace:$side", submit = "Request replacement", onSaved = { replaceSide = null; toast(t("Saved successfully")) }) { p ->
                        repo.command("request_document_change", JsonObject(p + ("side" to JsonPrimitive(side))))
                    }
                    Btn(t("Cancel"), { replaceSide = null }, Modifier.fillMaxWidth(), kind = BtnKind.Ghost)
                } else {
                    Btn(t("Request replacement"), { replaceSide = side }, Modifier.fillMaxWidth(), kind = BtnKind.Ghost)
                }
            }
        }
        T(t.pick("الصيغ المقبولة: صورة JPG أو PNG أو WEBP أو ملف PDF، بحد أقصى 10 ميجابايت.", "Accepted: JPG, PNG or WEBP image, or a PDF file, up to 10 MB."), size = 12.sp, color = pal.textMuted)
        T(t("Signed document links expire after one minute."), size = 12.sp, color = pal.textMuted)
    }
}

/** The employee's documents as seen by an administrator (view only; every view is recorded). */
@Composable
fun PersonIdentityDocuments(employeeId: String) {
    val t = tr()
    val repo = LocalStaff.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val docs = rows("identity_documents").rows.filter { it.str("employee_id") == employeeId }
    var error by remember { mutableStateOf<String?>(null) }
    AppCard {
        SectionTitle(t("Identity documents"))
        error?.let { ErrorBanner(identityError(t, it)) }
        if (docs.isEmpty()) T(t.pick("لم يرفع الموظف مستندات الهوية بعد.", "The employee has not uploaded identity documents yet."), size = 13.sp, color = pal.textMuted)
        else listOf("front", "back").forEach { side ->
            DocumentSide(side, docs.firstOrNull { it.str("side") == side }, onView = { id -> scope.launch { try { openDocument(repo, context, id) } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { error = (e as? StaffException)?.code ?: "DOCUMENT_UNAVAILABLE" } } })
        }
    }
}

@Composable
private fun DocumentSide(side: String, doc: JsonObject?, onView: (String) -> Unit, actions: @Composable () -> Unit = {}) {
    val t = tr()
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Divider()
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            androidx.compose.material3.Icon(if (doc == null) AppIcons.Upload else AppIcons.Lock, null, tint = pal.textMuted)
            Column(Modifier.weight(1f)) {
                T(t(if (side == "front") "Front" else "Back side"), weight = FontWeight.SemiBold)
                T(
                    if (doc == null) t.pick("لم يتم الرفع", "Not uploaded")
                    else t(if (doc.bool("unlocked")) "Replacement allowed" else "Locked") + " · " + day(doc.str("created_at"), t.arabic),
                    size = 12.sp, color = pal.textMuted,
                )
            }
            if (doc != null) StatusPill(if (doc.bool("unlocked")) "pending" else "approved", t(if (doc.bool("unlocked")) "Replacement allowed" else "Locked"))
        }
        if (doc != null) Btn(t("View document"), { onView(doc.str("id")) }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, icon = AppIcons.Eye)
        actions()
    }
}

private fun identityError(t: Tr, code: String): String = when (code) {
    "INVALID_FILE" -> t.pick("نوع الملف غير مقبول. اختر صورة JPG أو PNG أو WEBP أو ملف PDF.", "This file type is not accepted. Choose a JPG, PNG or WEBP image, or a PDF file.")
    "FILE_TOO_LARGE" -> t.pick("حجم الملف أكبر من 10 ميجابايت.", "The file is larger than 10 MB.")
    "DOCUMENT_LOCKED" -> t.pick("هذا المستند مقفل. اطلب الاستبدال أولًا.", "This document is locked. Request a replacement first.")
    "DOCUMENT_UNAVAILABLE" -> t.pick("تعذر فتح المستند. حاول مرة أخرى.", "The document could not be opened. Try again.")
    else -> t.error(code)
}

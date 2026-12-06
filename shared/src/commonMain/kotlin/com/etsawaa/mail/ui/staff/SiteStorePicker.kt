package com.etsawaa.mail.ui.staff

import io.ktor.http.Url
import io.ktor.http.encodeURLPathPart
import io.ktor.http.decodeURLPart
import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.StaffException
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.obj
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.BtnKind
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.Field
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

internal sealed interface StoreChoice {
    data object Unchanged : StoreChoice
    data object Cleared : StoreChoice
    class Selected(val store: JsonObject) : StoreChoice
}

internal fun StoreChoice.hasStore(record: JsonObject?): Boolean = when (this) {
    StoreChoice.Unchanged -> record?.strOrNull("site_vendor_id") != null ||
        Regex("^https?://[^ /]+/.+").matches(record?.str("store_url").orEmpty())
    StoreChoice.Cleared -> false
    is StoreChoice.Selected -> true
}

internal fun JsonObjectBuilder.putStoreChoice(choice: StoreChoice) {
    when (choice) {
        StoreChoice.Unchanged -> Unit
        StoreChoice.Cleared -> put("site_store", JsonNull)
        is StoreChoice.Selected -> put("site_store", buildJsonObject {
            put("id", choice.store.str("id"))
            put("slug", choice.store.str("slug"))
            put("proof", choice.store.str("proof"))
        })
    }
}

private fun JsonObject.storeRows(): List<JsonObject> = (get("stores") as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()

@Composable
internal fun SiteStorePicker(
    record: JsonObject?,
    choice: StoreChoice,
    onChoice: (StoreChoice) -> Unit,
    editable: Boolean = true,
    canClear: Boolean = false,
) {
    val t = tr()
    val repo = LocalStaff.current
    val saved = choice.hasStore(record)
    var changing by rememberSaveable(record?.str("id")) { mutableStateOf(false) }
    var input by rememberSaveable(record?.str("id")) { mutableStateOf("") }
    var retry by remember { mutableIntStateOf(0) }
    val query = input.trim()
    val searching = editable && (!saved || changing)
    val ready = searching && query.length >= 2
    val results = produceState<Result<List<JsonObject>>?>(null, repo, query, ready, retry, record?.str("id")) {
        value = null
        if (!ready) return@produceState
        delay(275)
        value = try {
            Result.success(repo.serverCommand("site_store_search", buildJsonObject {
                put("query", query)
                record?.strOrNull("id")?.let { put("business_id", it) }
            }).storeRows())
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (failure: Exception) {
            Result.failure(failure)
        }
    }.value
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (saved) {
            LinkedStoreCard(record, (choice as? StoreChoice.Selected)?.store)
            if (editable) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Btn(if (changing) t("Cancel") else t.pick("تغيير المتجر", "Change store"), {
                    changing = !changing
                    if (!changing) input = ""
                }, kind = BtnKind.Outline, height = 44.dp)
                if (canClear || choice is StoreChoice.Selected && !StoreChoice.Unchanged.hasStore(record)) {
                    Btn(t.pick("إزالة المتجر", "Clear store"), {
                        onChoice(StoreChoice.Cleared)
                        changing = false
                        input = ""
                    }, kind = BtnKind.Ghost, height = 44.dp)
                }
            }
        }
        if (searching) {
            Field(input, { input = it.take(100) }, t.pick("اسم المتجر أو الهاتف أو اسم المستخدم", "Store name, phone or @username"))
            if (ready) {
                if (results == null) Loading()
                else results.exceptionOrNull()?.let {
                    val code = (it as? StaffException)?.code
                    val message = if (code == null || code == "SITE_STORE_SEARCH_UNAVAILABLE") t.pick("البحث عن المتاجر غير متاح الآن.", "Store search is unavailable right now.") else t.error(code)
                    ErrorBanner(message, onRetry = { retry++ }, retryLabel = t("Retry"))
                } ?: run {
                    val stores = results.getOrNull().orEmpty()
                    if (stores.isEmpty()) T(t.pick("لا توجد متاجر مطابقة", "No matching stores"), size = 12.sp, color = pal.textMuted)
                    stores.forEach { store ->
                        val locked = store.obj("linked_to")
                        val selectable = locked == null && store.strOrNull("proof") != null && store.str("id").isNotBlank() && store.str("slug").isNotBlank()
                        StoreRow(store, null, if (locked == null) null else t.pick(
                            "مرتبط بالتاجر ${locked.str("merchant")} (${locked.str("employee")})",
                            "Already linked to ${locked.str("merchant")} (${locked.str("employee")})",
                        ), onClick = if (selectable) ({
                            onChoice(StoreChoice.Selected(store))
                            changing = false
                            input = ""
                        }) else null, locked = !selectable)
                    }
                }
            }
        }
    }
}

@Composable
internal fun LinkedStoreCard(record: JsonObject?, picked: JsonObject? = null) {
    val t = tr()
    val repo = LocalStaff.current
    val context = rememberPlatformUi()
    val toast = LocalToast.current
    val vendor = record?.strOrNull("site_vendor_id")
    val legacy = record?.strOrNull("store_url")
    val slug = record?.strOrNull("site_store_slug") ?: legacy?.let { link ->
        val uri = runCatching { Url(link) }.getOrNull() ?: return@let null
        val segments = uri.segments.filter(String::isNotBlank)
        if (uri.host in listOf("etsawaa.com", "www.etsawaa.com")) segments.indexOf("store").takeIf { it >= 0 }?.let { segments.getOrNull(it + 1) } else null
    }
    val resolved = produceState<JsonObject?>(null, repo, vendor, slug, picked) {
        value = if (picked != null || (vendor == null && slug == null)) null else runCatching {
            repo.serverCommand("site_store_search", buildJsonObject {
                if (vendor != null) put("vendor_id", vendor) else put("slug", slug.orEmpty())
            }).storeRows().firstOrNull()
        }.getOrNull()
    }.value
    val store = picked ?: resolved ?: buildJsonObject { slug?.let { put("slug", it) } }
    val storeSlug = store.strOrNull("slug")
    val url = if ((picked != null || vendor != null || legacy == null) && storeSlug != null) "https://etsawaa.com/ar/store/${storeSlug.encodeURLPathPart()}" else legacy
    AppCard(color = pal.statusSuccessSoft) {
        StoreRow(store, record?.strOrNull("name"))
        if (url != null && (url.startsWith("https://") || url.startsWith("http://"))) Btn(t.pick("فتح المتجر", "Open store"), {
            runCatching { context.openUrl(url) }.onFailure { toast(t("No app can open this link")) }
        }, kind = BtnKind.Outline, icon = AppIcons.Link, height = 44.dp)
    }
}

@Composable
private fun StoreRow(store: JsonObject, fallbackName: String?, note: String? = null, onClick: (() -> Unit)? = null, locked: Boolean = false) {
    val t = tr()
    val repo = LocalStaff.current
    val preferred = store.strOrNull(if (t.arabic) "name_ar" else "name_en")
    val alternate = store.strOrNull(if (t.arabic) "name_en" else "name_ar")
    val identity = listOfNotNull(store.strOrNull("slug")?.let { "@$it" }, store.strOrNull("phone"),
        store.strOrNull("status")?.let { t.label(it) }, note).joinToString(" · ")
    val logo = store.strOrNull("logo_url")?.takeIf { it.startsWith("https://") }
    val bitmap = produceState<androidx.compose.ui.graphics.ImageBitmap?>(null, repo, logo) {
        value = logo?.let { runCatching { val bytes = repo.client.download(it, portalStorage = false); withContext(Dispatchers.Default) { PortalImages.decode(bytes, 96) } }.getOrNull() }
    }.value
    ListRow(preferred ?: alternate ?: fallbackName ?: t.pick("المتجر المرتبط", "Linked store"), subtitle = identity, onClick = onClick,
        leading = {
            if (bitmap != null) Image(bitmap, null, Modifier.size(32.dp).clip(RoundedCornerShape(7.dp)))
            else Icon(AppIcons.Store, null, Modifier.size(22.dp), tint = pal.statusSuccess)
        },
        trailing = { if (locked) Icon(AppIcons.Lock, t.pick("غير متاح للاختيار", "Unavailable for selection"), Modifier.size(17.dp), tint = pal.textMuted) },
    )
}

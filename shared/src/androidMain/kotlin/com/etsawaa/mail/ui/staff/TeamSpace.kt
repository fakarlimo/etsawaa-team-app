package com.etsawaa.mail.ui.staff

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.StaffException
import com.etsawaa.mail.staff.bool
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.obj
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.LocalNav
import com.etsawaa.mail.ui.app.LocalViewer
import com.etsawaa.mail.ui.app.Page
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.BtnKind
import com.etsawaa.mail.ui.kit.ChipRow
import com.etsawaa.mail.ui.kit.EmptyState
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.Field
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.util.UUID

internal fun JsonElement?.objects(): List<JsonObject> = (this as? JsonArray)?.mapNotNull { it as? JsonObject }.orEmpty()

@Composable
internal fun staffDocument(
    rpc: String,
    args: JsonObject = JsonObject(emptyMap()),
    reload: Int = 0,
    enabled: Boolean = true,
): Result<JsonElement>? {
    val repo = LocalStaff.current
    val revision by repo.revision.collectAsState()
    return produceState<Result<JsonElement>?>(null, repo, rpc, args, reload, enabled, revision) {
        if (enabled) value = try { Result.success(repo.rpc(rpc, args)) }
        catch (cancelled: CancellationException) { throw cancelled }
        catch (error: Exception) { Result.failure(error) }
    }.value
}

private fun Result<JsonElement>?.document() = this?.getOrNull() as? JsonObject

private fun LazyListScope.loadFeedback(result: Result<JsonElement>?, retry: () -> Unit) {
    if (result == null) item { Loading() }
    else result.exceptionOrNull()?.let { failure ->
        item {
            val t = tr()
            ErrorBanner(t.error((failure as? StaffException)?.code ?: "REQUEST_FAILED"), onRetry = retry, retryLabel = t("Retry"))
        }
    }
}

@Composable
internal fun TeamSpace() {
    val t = tr()
    val repo = LocalStaff.current
    val nav = LocalNav.current
    var q by rememberSaveable { mutableStateOf("") }
    var mine by rememberSaveable { mutableStateOf(false) }
    var limit by rememberSaveable { mutableIntStateOf(12) }
    var create by rememberSaveable { mutableStateOf(false) }
    var reload by remember { mutableIntStateOf(0) }
    val events = staffDocument("team_events_page", buildJsonObject {
        put("p_search", q.trim())
        put("p_mine", mine)
        put("p_limit", limit)
    }, reload)
    val announcement = staffDocument("team_announcement_latest", reload = reload).document()
    val latest = events.document()?.get("rows").objects()
    val unseen = staffDocument("team_unseen_photos", reload = reload).document()?.num("total")?.toInt()
    PageFrame(t.pick("مساحة الفريق", "Team space"), onRefresh = { reload++ }) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(t.pick("الزملاء", "Colleagues"), { nav.open(Page.TEAM_PEOPLE) }, Modifier.weight(1f), kind = BtnKind.Outline, icon = AppIcons.Users)
                Btn(t.pick("الإعلانات", "Announcements"), { nav.open(Page.ANNOUNCEMENT) }, Modifier.weight(1f), kind = BtnKind.Outline, icon = AppIcons.Bell)
            }
        }
        if (announcement != null) item { AnnouncementCard(announcement) }
        if (unseen != null && unseen > 0) item {
            T(t.pick("لديك $unseen صورة جديدة", "$unseen new photos"), size = 12.sp, color = pal.statusInfo)
        }
        item {
            Field(q, { q = it; limit = 12 }, t.pick("ابحث عن مناسبة", "Find an event"))
        }
        item {
            ChipRow(listOf("all" to t("All"), "mine" to t.pick("صوري", "My photos")), if (mine) "mine" else "all", { mine = it == "mine"; limit = 12 })
        }
        item { Btn(t.pick("إضافة مناسبة", "Add event"), { create = !create }, kind = BtnKind.Outline, icon = AppIcons.Plus) }
        if (create) item {
            NativeForm(t.pick("مناسبة جديدة", "New event"), listOf(textInput("p_title", "Title"), dateInput("p_happened_on", "Date")), onSaved = {
                reload++
                create = false
            }) { repo.rpc("team_event_create", it) }
        }
        loadFeedback(events) { reload++ }
        if (events?.isSuccess == true && latest.isEmpty()) item { EmptyState(t.pick("لا توجد مناسبات", "No events"), icon = AppIcons.Calendar) }
        latest.forEach { event ->
            item(key = event.str("id")) {
                AppCard(padding = PaddingValues(0.dp), onClick = { nav.open(Page.TEAM_SPACE, event.str("id")) }) {
                    event.strOrNull("cover")?.let { PortalImage("team-photos", it, null, Modifier.fillMaxWidth().height(122.dp)) }
                    ListRow(event.str("title"), subtitle = "${day(event.str("happened_on"), t.arabic)} · ${t.pick("${event.num("photo_count").toInt()} صورة", "${event.num("photo_count").toInt()} photos")}",
                        leading = { Icon(AppIcons.Calendar, null, Modifier.size(18.dp), tint = pal.statusInfo) })
                }
            }
        }
        if (latest.size < (events.document()?.num("total") ?: 0.0)) item {
            Btn(t.pick("عرض المزيد", "Show more"), { limit += 12 }, kind = BtnKind.Outline)
        }
    }
}

@Composable
internal fun TeamPeople() {
    val t = tr()
    val nav = LocalNav.current
    var query by rememberSaveable { mutableStateOf("") }
    var reload by remember { mutableIntStateOf(0) }
    val people = staffDocument("team_directory", buildJsonObject { put("p_search", query.trim()) }, reload)
    val shown = people?.getOrNull().objects()
    PageFrame(t.pick("الزملاء", "Colleagues"), onRefresh = { reload++ }) {
        item { Field(query, { query = it }, t("Search")) }
        loadFeedback(people) { reload++ }
        if (people?.isSuccess == true && shown.isEmpty()) item { EmptyState(t.pick("لا يوجد زملاء مطابقون", "No matching colleagues"), icon = AppIcons.Users) }
        shown.forEach { person -> item(key = person.str("id")) {
            AppCard(padding = PaddingValues(0.dp)) {
                ListRow(person.str("full_name"), subtitle = person.strOrNull("job_title"), onClick = { nav.open(Page.MY_PROFILE, person.str("id")) },
                    leading = { Avatar(person.str("id"), person.str("full_name"), 34.dp, path = person.strOrNull("avatar_path")) })
            }
        } }
    }
}

@Composable
internal fun TeamAnnouncements() {
    val t = tr()
    val repo = LocalStaff.current
    val admin = LocalViewer.current.admin
    val people = directory().filter { it.str("active") != "false" }
    var reload by remember { mutableIntStateOf(0) }
    var create by rememberSaveable { mutableStateOf(false) }
    val latest = staffDocument("team_announcement_latest", reload = reload)
    PageFrame(t.pick("الإعلانات", "Announcements"), onRefresh = { reload++ }) {
        if (admin) item { Btn(t.pick("إعلان جديد", "New announcement"), { create = !create }, icon = AppIcons.Plus) }
        if (admin && create) item {
            NativeForm(t.pick("نشر إعلان", "Publish announcement"), listOf(
                choiceInput("p_kind", "Type", listOf("promotion", "achievement", "welcome", "occasion").map { it to announcementLabel(it) }, "achievement"),
                choiceInput("p_profile", "Employee", people.map { it.str("id") to it.str("full_name") }),
                textInput("p_new_title", "Job title", required = false),
                textInput("p_message", t.pick("الرسالة", "Message"), required = false),
                boolInput("p_set_title", t.pick("تحديث المسمى الوظيفي عند الترقية", "Update the job title for a promotion")),
            ), onSaved = { create = false; reload++ }) { repo.command("team_announcement_create", it) }
        }
        loadFeedback(latest) { reload++ }
        latest.document()?.let { item { AnnouncementCard(it) } }
        if (latest?.isSuccess == true && latest.document() == null) item {
            EmptyState(t.pick("لا توجد إعلانات", "No announcements"), icon = AppIcons.Bell)
        }
    }
}

@Composable
private fun announcementLabel(kind: String): String {
    val t = tr()
    return when (kind) {
        "promotion" -> t.pick("ترقية", "Promotion")
        "welcome" -> t.pick("زميل جديد", "New colleague")
        "occasion" -> t.pick("مناسبة", "Occasion")
        else -> t.pick("إنجاز", "Achievement")
    }
}

@Composable
internal fun AnnouncementCard(card: JsonObject, clickable: Boolean = true) {
    val t = tr()
    val nav = LocalNav.current
    AppCard(onClick = if (clickable) ({ nav.open(Page.ANNOUNCEMENT, card.str("id")) }) else null) {
        SectionTitle(announcementLabel(card.str("kind")))
        ListRow(card.str("full_name"), subtitle = card.strOrNull("new_title") ?: dateTime(card.str("created_at"), t.arabic),
            leading = { Avatar(card.str("profile_id"), card.str("full_name"), 36.dp, path = card.strOrNull("avatar_path")) })
        card.strOrNull("message")?.let { T(it, size = 13.sp) }
    }
}

@Composable
internal fun TeamEvent(id: String) {
    val t = tr()
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val context = LocalContext.current
    val me = profile()?.str("id")
    var limit by rememberSaveable { mutableIntStateOf(24) }
    var reload by remember { mutableIntStateOf(0) }
    val args = buildJsonObject { put("p_id", id) }
    val info = staffDocument("team_event_info", args, reload).document()
    val result = staffDocument("team_event_photos", buildJsonObject { put("p_event", id); put("p_limit", limit) }, reload)
    val photos = result.document()?.get("rows").objects()
    val (action, run) = rememberAction()
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null && me != null) run({
            val (bytes, width, height) = withContext(Dispatchers.IO) { compress(context, uri) }
            val photoId = UUID.randomUUID().toString()
            val path = "$id/$me/$photoId.jpg"
            repo.client.upload("team-photos", path, bytes, "image/jpeg", upsert = false)
            try {
                repo.command("team_photo_add", buildJsonObject {
                    put("p_event", id)
                    put("p_photos", buildJsonArray { add(buildJsonObject {
                        put("id", photoId); put("storage_path", path); put("width", width); put("height", height)
                    }) })
                })
            } catch (failure: StaffException) {
                if (failure.status in 400..499) runCatching { repo.client.removeObjects("team-photos", listOf(path)) }
                throw failure
            }
        }) { reload++ }
    }
    PageFrame(info?.str("title") ?: t("Events"), info?.strOrNull("happened_on")?.let { day(it, t.arabic) }, onRefresh = { reload++ }) {
        item { Btn(t.pick("إضافة صورة", "Add photo"), { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) },
            icon = AppIcons.Image, busy = action.busy) }
        action.error?.let { item { ErrorBanner(t.error(it)) } }
        loadFeedback(result) { reload++ }
        if (result?.isSuccess == true && photos.isEmpty()) item { EmptyState(t.pick("لا توجد صور", "No photos"), icon = AppIcons.Image) }
        photos.chunked(2).forEach { group -> item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                group.forEach { photo ->
                    AppCard(Modifier.weight(1f), padding = PaddingValues(0.dp), onClick = { nav.open(Page.TEAM_PHOTO, photo.str("id")) }) {
                        PortalImage("team-photos", photo.str("storage_path"), t("Photos"), Modifier.fillMaxWidth().height(132.dp))
                    }
                }
            }
        } }
        if (photos.size < (result.document()?.num("total") ?: 0.0)) item {
            Btn(t.pick("عرض المزيد", "Show more"), { limit += 24 }, kind = BtnKind.Outline)
        }
    }
}

@Composable
internal fun TeamItem(kind: String, id: String) {
    val t = tr()
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val me = profile()?.str("id")
    val admin = LocalViewer.current.admin
    var reload by remember { mutableIntStateOf(0) }
    var body by rememberSaveable(id) { mutableStateOf("") }
    val (action, run) = rememberAction()
    val data = staffDocument("team_item", buildJsonObject { put("p_kind", kind); put("p_id", id) }, reload)
    val item = data.document()
    val photo = item?.obj("photo")
    val announcement = staffDocument("team_announcement", buildJsonObject { put("p_id", id) }, reload, enabled = kind == "announcement").document()
    val reactions = item?.get("reactions").objects()
    val comments = item?.get("comments").objects()
    val tags = photo?.get("tags").objects()
    val people = directory()
    var tagPerson by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(photo?.str("id")) {
        if (photo != null) runCatching { repo.rpc("team_photos_seen", buildJsonObject { put("p_photos", buildJsonArray { add(JsonPrimitive(id)) }) }) }
    }
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(body.isNotBlank(), action.busy) { body = "" }
    PageFrame(if (kind == "photo") t("Photos") else t.pick("الإعلان", "Announcement"), onRefresh = { reload++ }) {
        loadFeedback(data) { reload++ }
        if (photo != null) item {
            AppCard {
                PortalImage("team-photos", photo.str("storage_path"), t("Photos"), Modifier.fillMaxWidth().height(235.dp))
                Info(t("Date"), dateTime(photo.str("created_at"), t.arabic))
                val hidden = photo.bool("hidden")
                if (photo.bool("tagged_me") || photo.bool("is_mine") || photo.str("uploaded_by") == me) {
                    Btn(if (hidden) t.pick("إظهار في ملفي", "Show on my profile") else t.pick("إخفاء من ملفي", "Hide from my profile"), {
                        run({ repo.rpc("team_photo_hide", buildJsonObject { put("p_photo", id); put("p_hidden", !hidden) }) }) { reload++ }
                    }, kind = BtnKind.Outline, icon = if (hidden) AppIcons.Eye else AppIcons.EyeOff, busy = action.busy)
                }
                if (photo.str("uploaded_by") == me || admin) {
                    Select(t.pick("الإشارة إلى زميل", "Tag a colleague"), tagPerson, people.map { it.str("id") to it.str("full_name") }) { tagPerson = it }
                    Btn(t.pick("إضافة الإشارة", "Add tag"), {
                        run({ repo.rpc("team_photo_tag", buildJsonObject { put("p_photo", id); put("p_profile", tagPerson) }) }) { tagPerson = ""; reload++ }
                    }, enabled = tagPerson.isNotBlank(), busy = action.busy, kind = BtnKind.Outline)
                }
                tags.forEach { person ->
                    ListRow(person.str("full_name"), onClick = { nav.open(Page.MY_PROFILE, person.str("id")) })
                }
            }
        }
        announcement?.let { item { AnnouncementCard(it, clickable = false) } }
        if (item != null) {
            item {
                val labels = listOf("like" to t.pick("إعجاب", "Like"), "love" to t.pick("أحببته", "Love"), "care" to t.pick("دعم", "Care"),
                    "congrats" to t.pick("تهنئة", "Congrats"), "haha" to t.pick("ضحك", "Laugh"))
                ChipRow(labels.map { (key, label) -> key to "$label ${reactions.count { it.str("reaction") == key }}" }, item.str("mine"), { selected ->
                    run({ repo.rpc("team_react", buildJsonObject { put("p_kind", kind); put("p_id", id); put("p_reaction", selected) }) }) { reload++ }
                })
            }
            comments.forEach { comment -> item(key = comment.str("id")) {
                AppCard {
                    ListRow(comment.str("full_name"), subtitle = dateTime(comment.str("created_at"), t.arabic),
                        leading = { Avatar(comment.str("author_id"), comment.str("full_name"), 30.dp, path = comment.strOrNull("avatar_path")) },
                        onClick = { nav.open(Page.MY_PROFILE, comment.str("author_id")) })
                    T(comment.str("body"), size = 13.sp)
                    if (comment.str("author_id") == me || admin) Btn(t("Delete"), {
                        run({ repo.command("team_comment_delete", buildJsonObject { put("p_id", comment.str("id")) }) }) { reload++ }
                    }, kind = BtnKind.Ghost, busy = action.busy)
                }
            } }
            item {
                AppCard {
                    Field(body, { body = it.take(1000) }, t("Add comment"), singleLine = false, minLines = 2)
                    action.error?.let { ErrorBanner(t.error(it)) }
                    Btn(t("Add comment"), {
                        run({ repo.command("team_comment_add", buildJsonObject { put("p_kind", kind); put("p_id", id); put("p_body", body.trim()) }) }) {
                            body = ""; reload++
                        }
                    }, enabled = body.isNotBlank(), busy = action.busy, icon = AppIcons.Send)
                }
            }
        }
    }
}

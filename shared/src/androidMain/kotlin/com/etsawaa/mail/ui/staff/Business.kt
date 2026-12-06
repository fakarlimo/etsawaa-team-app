package com.etsawaa.mail.ui.staff

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.staff.bool
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.LocalNav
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
import com.etsawaa.mail.ui.kit.InitialsAvatar
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.Notice
import com.etsawaa.mail.ui.kit.Pill
import com.etsawaa.mail.ui.kit.RoundIcon
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.StatusPill
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import com.etsawaa.mail.ui.theme.CairoFontFamily
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

val MERCHANT_STATUSES = listOf("lead", "awaiting_response", "initial_approval", "onboarded", "rejected")
val SUPPLIER_STATUSES = listOf("best_offer", "on_hold", "rejected")
val GOVERNORATES = listOf("Cairo", "Giza", "Alexandria", "Dakahlia", "Red Sea", "Beheira", "Fayoum", "Gharbia", "Ismailia", "Monufia", "Minya",
    "Qalyubia", "New Valley", "Suez", "Aswan", "Assiut", "Beni Suef", "Port Said", "Damietta", "Sharqia", "South Sinai", "Kafr El Sheikh",
    "Matrouh", "Luxor", "Qena", "North Sinai", "Sohag")

private fun pageTitle(kind: String) = when (kind) { "shipping" -> "Shipping"; "packaging" -> "Packaging"; else -> "Merchants" }

@Composable
fun BusinessListScreen(kind: String, initialFilter: String? = null) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val me = profile()
    val admin = Roles.isAdmin(me?.str("role"))
    val state = rows("business_records")
    directory()
    val date = today().toString()
    val statusRules = rows("status_filter_visibility")
    val overrides = rows("employee_filter_visibility")
    val employee = me?.str("id")
    val visibility = BusinessVisibility(kind, employee, statusRules.rows, overrides.rows)
    val visibilityReady = admin || (statusRules.loaded && overrides.loaded)
    val statuses = visibility.statuses().filter { admin || visibilityReady && visibility.statusVisible(it) }
    val filterRows = rows("admin_filters").rows
    val filters = filterRows.filter { it.str("kind") == kind && it.str("active") != "false" && (admin || visibilityReady && visibility.filterVisible(it)) }
        .sortedBy { it.num("position") }
    val filterMembers = rows("admin_filter_members").rows.groupBy { it.str("filter_id") }
    val comments = rows("business_comments").rows.groupBy { it.str("business_id") }
    val voice = rows("business_voice_notes").rows.mapTo(hashSetOf()) { it.str("business_id") }
    val photos = rows("business_photo_posts").rows.mapTo(hashSetOf()) { it.str("business_id") }
    val threads = if (kind == "merchant") rows("business_threads").rows.mapTo(hashSetOf()) { it.str("business_id") } else emptySet()
    val daily = if (kind == "merchant") rows("daily_list_items").rows.filter { it.str("day") == date && it.str("employee_id") == employee }
        .mapTo(hashSetOf()) { it.str("business_id") } else emptySet()
    var q by rememberSaveable(kind) { mutableStateOf("") }
    var status by rememberSaveable(kind) { mutableStateOf("all") }
    var custom by rememberSaveable(kind) { mutableStateOf("") }
    var todayOnly by rememberSaveable(kind, initialFilter) { mutableStateOf(initialFilter == "today") }
    var category by rememberSaveable(kind) { mutableStateOf("") }
    var archived by rememberSaveable(kind) { mutableStateOf(false) }
    var transferring by rememberSaveable(kind) { mutableStateOf(false) }
    var selectedJson by rememberSaveable(kind) { mutableStateOf("[]") }
    val selected = (kotlinx.serialization.json.Json.parseToJsonElement(selectedJson) as JsonArray).map { it.toString().trim('"') }.toSet()
    fun select(id: String) { selectedJson = JsonArray((if(id in selected) selected-id else selected+id).map { JsonPrimitive(it) }).toString() }
    val base = state.rows.filter { it.str("kind") == kind && it.bool("archived") == archived &&
        (admin || visibilityReady && !it.bool("hidden") && visibility.statusVisible(it.str("status"))) }
    val selectedFilter = filters.firstOrNull { it.str("id") == custom }
    fun inFilter(row: JsonObject, filter: JsonObject): Boolean =
        matchesBusinessFilter(row, filter, filterMembers[filter.str("id")].orEmpty().mapTo(hashSetOf()) { it.str("business_id") },
            comments[row.str("id")]?.maxOfOrNull { it.str("created_at") })
    val shown = base.filter { r ->
        (status !in statuses || r.str("status") == status) &&
            (selectedFilter == null || inFilter(r, selectedFilter)) &&
            (!todayOnly || r.str("id") in daily) && (category.isEmpty() || r.str("category") == category) &&
            (q.isBlank() || listOf("name", "contact_name", "category", "governorate", "address").any { k -> r.str(k).contains(q.trim(), true) } ||
                (admin && repo.name(r.str("owner_id")).contains(q.trim(), true)))
    }.sortedByDescending { it.str("updated_at") }
    PageFrame(
        t(pageTitle(kind)),
        t.pick("${number(shown.size, ar)} من ${number(base.size, ar)}", "${shown.size} of ${base.size}"),
        onRefresh = { repo.refreshAll() },
        actions = { if (kind != "merchant") RoundIcon(AppIcons.Chart, t("Compare"), { nav.open(Page.COMPARE, kind) }) },
        floating = { m -> Btn(t(if (kind == "merchant") "Add merchant" else if (kind == "shipping") "Add company" else "Add supplier"), { nav.open(Page.MERCHANT, "new:$kind") }, m, icon = AppIcons.Plus) },
    ) {
        item { Field(q, { q = it }, t("Search")) }
        if (kind == "merchant" && !admin && visibilityReady) item {
            DailyListCard(base, employee, date, openList = { todayOnly = !todayOnly })
        }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                statuses.forEach { s ->
                    val n = base.count { it.str("status") == s }
                    AppCard(Modifier.widthIn(min = 84.dp, max = 132.dp), color = if (status == s) pal.brandSoft else pal.surfaceCard,
                        padding = PaddingValues(8.dp), onClick = { status = if (status == s) "all" else s; custom = "" }) {
                        T(number(n, ar), size = 18.sp, weight = FontWeight.Bold)
                        T(t.label(s), size = 11.sp, color = pal.textMuted, maxLines = 1)
                    }
                }
                val teal = if (pal.isDark) androidx.compose.ui.graphics.Color(0xFF8BDCD2) else androidx.compose.ui.graphics.Color(0xFF0F766E)
                val tealSoft = if (pal.isDark) androidx.compose.ui.graphics.Color(0xFF213C39) else androidx.compose.ui.graphics.Color(0xFFE4F4F0)
                filters.forEach { filter ->
                    val id = filter.str("id")
                    AppCard(Modifier.widthIn(min = 84.dp, max = 132.dp), padding = PaddingValues(8.dp), color = tealSoft,
                        onClick = { custom = if (custom == id) "" else id; status = "all" }) {
                        T(number(base.count { inFilter(it, filter) }, ar), size = 18.sp, weight = FontWeight.Bold, color = teal)
                        T(filter.str("name"), size = 11.sp, color = teal, maxLines = 1)
                    }
                }
            }
        }
        if(admin) item { Btn(t("Move to employee"), { transferring=!transferring },kind=BtnKind.Outline) }
        if(admin && transferring && selected.isNotEmpty()) item {
            NativeForm("Move to employee",listOf(choiceInput("to_id","Move to",repo.directory.collectAsState().value.filter{it["active"]?.toString()!="false"}.map{it.str("id") to it.str("full_name")}),choiceInput("appointment_action","Appointment handling",listOf("reassign" to "Reassign appointments","cancel" to "Cancel appointments"),"reassign")),identity="bulk-transfer:$kind",onSaved={selectedJson="[]";transferring=false}) { p ->
                repo.command("admin_transfer",JsonObject(p+("business_ids" to JsonArray(selected.map{JsonPrimitive(it)}))))
            }
        }
        item {
            val categories = base.mapNotNull { it.strOrNull("category") }.distinct().sorted()
            val active = if (todayOnly) "today" else if (archived) "archived" else category.ifBlank { "all" }
            ChipRow(listOf("all" to t("All"), "archived" to t("Archived")) +
                (if (kind == "merchant" && !admin) listOf("today" to t.pick("قائمة اليوم", "Today's list")) else emptyList()) +
                categories.map { "category:$it" to t(it) }, active.takeIf { category.isEmpty() } ?: "category:$category", { choice ->
                archived = choice == "archived"
                todayOnly = choice == "today"
                category = choice.takeIf { it.startsWith("category:") }?.removePrefix("category:").orEmpty()
                if (choice == "all") { status = "all"; custom = "" }
            })
        }
        if (!visibilityReady) item {
            val issue = statusRules.error ?: overrides.error
            if (issue == null) Loading() else ErrorBanner(t.error(issue), onRetry = {
                repo.ensure("status_filter_visibility", true)
                repo.ensure("employee_filter_visibility", true)
            }, retryLabel = t("Retry"))
        }
        state.error?.let { item { ErrorBanner(t.error(it), onRetry = { repo.ensure("business_records", true) }, retryLabel = t("Retry")) } }
        if (state.loading && state.rows.isEmpty()) item { Loading() }
        else if (shown.isEmpty() && visibilityReady) item { EmptyState(t("No records yet"), icon = AppIcons.Store) }
        items(shown.size, key = { shown[it].str("id") }) { i ->
            val b = shown[i]
            AppCard(padding = PaddingValues(0.dp), onClick = { if(transferring) select(b.str("id")) else nav.open(Page.MERCHANT, b.str("id")) }) {
                ListRow(
                    title = b.str("name"),
                    subtitle = listOfNotNull(
                        b.strOrNull("category")?.let { t(it) }, b.strOrNull("governorate")?.let { t(it) },
                        if (admin || b.str("owner_id") != me?.str("id")) repo.name(b.str("owner_id")) else null,
                    ).joinToString(" · "),
                    leading = { if(transferring) Checkbox(b.str("id") in selected,{select(b.str("id"))}) else InitialsAvatar(b.str("name"), 32.dp, bg = pal.hero, square = true) },
                    trailing = {
                        val id = b.str("id")
                        Column(horizontalAlignment = Alignment.End) {
                            StatusPill(b.str("status"), t.label(b.str("status")))
                            Row(horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.CenterVertically) {
                                if (localDay(b.str("created_at"))?.toString() == date) Pill(t.pick("جديد", "New"), pal.statusSuccessSoft, pal.statusSuccess)
                                if (id in voice) Icon(AppIcons.Mic, t("Voice notes"), Modifier.size(12.dp), tint = pal.textMuted)
                                if (id in photos) Icon(AppIcons.Image, t("Photos"), Modifier.size(12.dp), tint = pal.textMuted)
                                if (id in threads) Icon(AppIcons.Message, t("Messages"), Modifier.size(12.dp), tint = pal.statusInfo)
                            }
                        }
                    },
                )
            }
        }
    }
}

/** arg: "new:<kind>", "edit:<id>" or "<id>". */
@Composable
fun BusinessScreen(arg: String?) {
    when {
        arg == null -> EmptyState(tr()("No records yet"))
        arg.startsWith("new:") -> BusinessForm(null, arg.removePrefix("new:"))
        arg.startsWith("edit:") -> {
            val r = rows("business_records").rows.firstOrNull { it.str("id") == arg.removePrefix("edit:") }
            if (r == null) Loading() else BusinessForm(r, r.str("kind"))
        }
        else -> BusinessDetail(arg.substringBefore(":thread:"), arg.substringAfter(":thread:", "").ifBlank { null })
    }
}

@Composable
private fun BusinessDetail(id: String, openingThread: String?) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val context = LocalContext.current
    val toast = LocalToast.current
    val me = profile()
    val admin = Roles.isAdmin(me?.str("role"))
    val businessState = rows("business_records")
    val b = businessState.rows.firstOrNull { it.str("id") == id }
    val phones = rows("contact_numbers").rows.filter { it.str("business_id") == id }
    val links = rows("business_links").rows.filter { it.str("business_id") == id }
    val comments = rows("business_comments").rows.filter { it.str("business_id") == id }.sortedByDescending { it.str("created_at") }
    val appts = rows("appointments").rows.filter { it.str("business_id") == id }.sortedByDescending { it.str("starts_at") }
    val history = rows("business_history").rows.filter { it.str("business_id") == id }.sortedByDescending { it.str("created_at") }
    val platforms = rows("merchant_platforms").rows.filter { it.str("business_id") == id }
    directory()
    var tab by rememberSaveable { mutableStateOf("overview") }
    val (act, run) = rememberAction()
    if (b == null) {
        PageFrame(t("Merchants"), onRefresh = { repo.load("business_records") }) {
            item { if (businessState.loading) Loading() else EmptyState(t.pick("التاجر غير متاح", "Merchant unavailable"), icon = AppIcons.Store) }
        }
        return
    }
    val merchant = b.str("kind") == "merchant"
    val viewer = me?.str("id")
    val employee = merchantEmployee(b)
    val threads = if (merchant) rows("business_threads").rows.filter { it.str("business_id") == id } else emptyList()
    val messages = if (threads.isNotEmpty()) rows("business_thread_messages").rows else emptyList()
    var anchorType by rememberSaveable(id) { mutableStateOf<String?>(null) }
    var anchorId by rememberSaveable(id) { mutableStateOf<String?>(null) }
    var selectedThread by rememberSaveable(id, openingThread) { mutableStateOf(openingThread) }
    val linked = threads.firstOrNull { it.str("id") == selectedThread }
    val anchor = anchorType?.let { DiscussionAnchor(it, anchorId) } ?: linked?.let { DiscussionAnchor(it.str("anchor_type"), it.strOrNull("anchor_id")) }
    val thread = linked ?: anchor?.let { selected ->
        threads.firstOrNull { it.str("anchor_type") == selected.type && it.strOrNull("anchor_id") == selected.id &&
            (it.str("employee_id") == employee || admin && employee == null) }
    }
    val discussion: @Composable (String, String?) -> Unit = { type, part ->
        if (merchant) DiscussionButton(DiscussionAnchor(type, part), threads, messages, viewer) {
            selectedThread = null
            anchorType = type
            anchorId = part
        }
    }
    if (anchor != null) MerchantDiscussion(b, anchor, thread, viewer, admin) {
        anchorType = null
        anchorId = null
        selectedThread = null
    }
    PageFrame(
        b.str("name"),
        "${t.label(b.str("status"))} · ${repo.name(b.str("owner_id"))}",
        onRefresh = { repo.refreshAll() },
        actions = { RoundIcon(AppIcons.Edit, t("Edit"), { nav.open(Page.MERCHANT, "edit:$id") }) },
    ) {
        item {
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    InitialsAvatar(b.str("name"), 54.dp, bg = pal.hero, square = true)
                    Column(Modifier.weight(1f)) {
                        T(b.str("name"), size = 17.sp, weight = FontWeight.Bold)
                        T(listOfNotNull(b.strOrNull("contact_name"), b.strOrNull("governorate")?.let { t(it) }).joinToString(" · "), size = 12.sp, color = pal.textMuted)
                    }
                    StatusPill(b.str("status"), t.label(b.str("status")))
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    phones.firstOrNull()?.let { p ->
                        RoundIcon(AppIcons.Phone, t("Call"), { runCatching { context.startActivity(Intent(Intent.ACTION_DIAL, Uri.parse("tel:${p.str("number")}"))) }.onFailure { toast(t("No app can open this link")) } })
                        RoundIcon(AppIcons.Message, "WhatsApp", { runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://wa.me/${p.str("normalized_number").ifBlank { p.str("number") }.filter { it.isDigit() }}"))) } })
                    }
                    RoundIcon(AppIcons.Mic, t("Voice notes"), { nav.request { tab = "voice" } })
                    RoundIcon(AppIcons.Image, t("Photos"), { nav.request { tab = "photos" } })
                    RoundIcon(AppIcons.Calendar, t("Book appointment"), { nav.open(Page.CALENDAR, "new:$id") })
                }
            }
        }
        if (StoreChoice.Unchanged.hasStore(b)) item { LinkedStoreCard(b) }
        item {
            ChipRow(listOf(
                "overview" to t("Overview"), "numbers" to t.pick("الأرقام", "Numbers"), "comments" to "${t("Comments")} ${comments.size}", "appointments" to "${t("Appointments")} ${appts.size}",
                "photos" to t("Photos"), "voice" to t("Voice notes"), "history" to t("History"),
            ) + (if (admin || !merchant) listOf("actions" to if (merchant) t.pick("الملكية والظهور", "Ownership & visibility") else t("Actions")) else emptyList()),
                tab, { next -> nav.request { tab = next } })
        }
        when (tab) {
            "overview" -> item {
                StatusChangeCard(b, admin) { discussion("status", null) }
                AppCard {
                    Info(t("Business type"), t.label(b.str("business_type")))
                    if (b.str("kind") == "merchant") { Info(t("Source"), t(b.str("source"))); Info(t("Category"), t(b.str("category"))) }
                    Info(t("Address"), b.str("address"))
                    Info(t("Added on"), day(b.strOrNull("added_on"), ar))
                    b.strOrNull("first_onboarded_on")?.let { Info(t("Onboarded on"), day(it, ar)) }
                    b.strOrNull("rejection_reason")?.let { Info(t("Rejection reason"), it) }
                    links.forEach { l -> Info(t.label(l.str("kind")), l.str("url")) }
                    platforms.forEach { p -> Info(p.str("platform"), "${p.str("commission")}%") }
                }
                if (admin) {
                    Btn(t(if (b.bool("archived")) "Restore" else "Archive"), {
                        run({ repo.command("archive_business", buildJsonObject { put("id", id); put("archived", !b.bool("archived")) }) }, null)
                    }, Modifier.fillMaxWidth().padding(top = 12.dp), kind = BtnKind.Outline, icon = AppIcons.Archive, busy = act.busy)
                }
                act.error?.let { ErrorBanner(t.error(it), Modifier.padding(top = 8.dp)) }
            }
            "numbers" -> item {
                AppCard {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        T(t.pick("أرقام الاتصال", "Contact numbers"), Modifier.weight(1f), weight = FontWeight.Bold)
                        discussion("contacts", null)
                    }
                    phones.forEach { p -> Info(p.strOrNull("label") ?: t("Phone"), p.str("number")) }
                }
            }
            "comments" -> {
                if (merchant) item { discussion("general", null) }
                item { CommentBox(id) }
                if (comments.isEmpty()) item { EmptyState(t.pick("لا توجد تعليقات", "No comments"), icon = AppIcons.Message) }
                items(comments.size) { i ->
                    val c = comments[i]
                    AppCard {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Avatar(c.str("author_id"), repo.name(c.str("author_id")), 34.dp)
                            Column(Modifier.weight(1f)) {
                                T(repo.name(c.str("author_id")), size = 13.sp, weight = FontWeight.Bold)
                                T(dateTime(c.str("created_at"), ar), size = 11.sp, color = pal.textMuted)
                            }
                        }
                        T(c.str("body"), size = 14.sp, color = pal.textBody)
                    }
                }
            }
            "appointments" -> {
                item { Btn(t("Book appointment"), { nav.open(Page.CALENDAR, "new:$id") }, Modifier.fillMaxWidth(), icon = AppIcons.Calendar) }
                if (appts.isEmpty()) item { EmptyState(t.pick("لا توجد مواعيد", "No appointments"), icon = AppIcons.Calendar) }
                items(appts.size) { i ->
                    AppointmentCard(appts[i], b)
                    discussion("appointment", appts[i].str("id"))
                }
            }
            "photos" -> item { PhotoPosts(id, me?.str("role") == Roles.ADMIN) { discussion("photo", it) } }
            "voice" -> item { VoiceNotes(id, admin) { discussion("voice", it) } }
            "actions" -> item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (admin && merchant) MerchantVisibilityEditor(b)
                    MerchantActions(b)
                }
            }
            "history" -> {
                if (history.isEmpty()) item { EmptyState(t.pick("لا يوجد سجل", "No history"), icon = AppIcons.History) }
                items(history.size) { i ->
                    val h = history[i]
                    AppCard(padding = PaddingValues(0.dp)) {
                        ListRow(t(humanize(h.str("action"))), subtitle = "${repo.name(h.str("actor_id"))} · ${dateTime(h.str("created_at"), ar)}",
                            leading = { Avatar(h.str("actor_id"), repo.name(h.str("actor_id")), 34.dp) })
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusChangeCard(business: JsonObject, admin: Boolean, discussion: @Composable () -> Unit) {
    val t = tr()
    val repo = LocalStaff.current
    val toast = LocalToast.current
    val id = business.str("id")
    val kind = business.str("kind")
    val initial = business.str("status")
    val choices = selectableStatuses(kind, admin, initial)
    var status by rememberSaveable(id, initial) { mutableStateOf(initial) }
    var comment by rememberSaveable(id) { mutableStateOf("") }
    var store by remember(id) { mutableStateOf<StoreChoice>(StoreChoice.Unchanged) }
    var reason by rememberSaveable(id) { mutableStateOf(business.str("rejection_reason")) }
    val (action, run) = rememberAction()
    val changed = status != initial
    val needsStore = kind == "merchant" && status == "onboarded"
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(changed || comment.isNotBlank(), action.busy) {
        status = initial
        comment = ""
        store = StoreChoice.Unchanged
        reason = business.str("rejection_reason")
    }
    AppCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            T(t("Change status"), Modifier.weight(1f), weight = FontWeight.Bold)
            discussion()
        }
        Select(t("Status"), status, choices.map { it to t.label(it) }) { status = it }
        if (changed) {
            Field(comment, { comment = it }, t("Comment") + " *", singleLine = false, minLines = 2)
            if (needsStore) SiteStorePicker(business, store, { store = it }, editable = admin || !StoreChoice.Unchanged.hasStore(business))
            if (status == "rejected") Field(reason, { reason = it }, t("Rejection reason") + " *")
            action.error?.let { ErrorBanner(t.error(it)) }
            Btn(t("Save"), {
                run({
                    repo.command("save_business", buildJsonObject {
                        put("id", id)
                        put("kind", kind)
                        put("name", business.str("name"))
                        put("status", status)
                        put("comment", comment.trim())
                        business["version"]?.let { put("version", it) }
                        put("added_on", business.str("added_on"))
                        if (needsStore) putStoreChoice(store)
                        if (status == "rejected") put("rejection_reason", reason.trim())
                    })
                    repo.load("business_records")
                }) { comment = ""; toast(t("Saved successfully")) }
            }, Modifier.fillMaxWidth(), busy = action.busy,
                enabled = status in choices && comment.isNotBlank() && (!needsStore || store.hasStore(business)) && (status != "rejected" || reason.isNotBlank()))
        }
    }
}

@Composable
internal fun MerchantVisibilityEditor(business: JsonObject) {
    val t = tr()
    val repo = LocalStaff.current
    if (!repo.isAdmin) return
    val id = business.str("id")
    val visibleTo = business.strOrNull("visible_to")
    val current = when { business.bool("hidden") -> "hidden"; visibleTo != null -> "employee"; else -> "owner" }
    val employees = rows("profiles").rows.filter { it.str("role") == Roles.EMPLOYEE && it.bool("active") }
    val rules = rows("status_filter_visibility").rows
    val overrides = rows("employee_filter_visibility").rows
    var mode by rememberSaveable(id, current) { mutableStateOf(current) }
    var employee by rememberSaveable(id, visibleTo) { mutableStateOf(visibleTo.orEmpty()) }
    val (action, run) = rememberAction()
    val blocked = mode == "employee" && employee.isNotBlank() &&
        !BusinessVisibility("merchant", employee, rules, overrides).statusVisible(business.str("status"))
    AppCard {
        SectionTitle(t.pick("من يرى هذا التاجر؟", "Who can see this merchant?"))
        Info(t.pick("المالك", "Owner"), repo.name(business.str("owner_id")))
        Select(t.pick("الظهور", "Visibility"), mode, listOf(
            "owner" to t.pick("المالك فقط", "Owner only"),
            "employee" to t.pick("موظف واحد", "One employee"),
            "hidden" to t.pick("مخفي عن الموظفين", "Hidden from employees"),
        )) { mode = it }
        if (mode == "employee") Select(t("Employee"), employee, employees.map { it.str("id") to it.str("full_name") }) { employee = it }
        if (blocked) Notice(t.pick("هذه الحالة مخفية عن الموظف المحدد.", "This status is hidden from the selected employee."), icon = AppIcons.EyeOff)
        action.error?.let { ErrorBanner(t.error(it)) }
        Btn(t("Save"), {
            run({
                repo.command("set_visibility", buildJsonObject {
                    put("ids", buildJsonArray { add(JsonPrimitive(id)) })
                    put("mode", mode)
                    if (mode == "employee") put("employee_id", employee)
                })
                repo.load("business_records")
            }, null)
        }, enabled = !blocked && (mode != "employee" || employee.isNotBlank()) && (mode != current || mode == "employee" && employee != visibleTo), busy = action.busy)
    }
}

@Composable
fun Info(label: String, value: String) {
    if (value.isBlank() || value == "—") return
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        T(label, Modifier.weight(0.4f), size = 12.sp, color = pal.textMuted, weight = FontWeight.SemiBold)
        T(value, Modifier.weight(0.6f), size = 13.sp)
    }
}

@Composable
private fun CommentBox(businessId: String) {
    val t = tr()
    val repo = LocalStaff.current
    var body by rememberSaveable { mutableStateOf("") }
    val (act, run) = rememberAction()
    AppCard {
        Field(body, { body = it }, t("Add comment"), singleLine = false, minLines = 2)
        act.error?.let { ErrorBanner(t.error(it)) }
        Btn(t("Add comment"), { run({ repo.command("add_comment", buildJsonObject { put("business_id", businessId); put("body", body.trim()) }) }) { body = "" } },
            Modifier.fillMaxWidth(), busy = act.busy, enabled = body.isNotBlank(), height = 46.dp)
    }
}

// ---------- form ----------

@Composable
private fun BusinessForm(record: JsonObject?, kind: String) {
    val t = tr()
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val toast = LocalToast.current
    val me = profile()
    val admin = Roles.isAdmin(me?.str("role"))
    val allowedStatuses = selectableStatuses(kind, admin, record?.strOrNull("status"))
    val people = directory()
    val lookups = rows("lookup_values").rows
    val dependencies = listOf("contact_numbers", "business_links", "shipping_companies", "packaging_suppliers", "merchant_platforms", "shipping_coverage").map { rows(it) }
    if (record != null && dependencies.any { !it.loaded || it.error != null }) {
        PageFrame(t("Edit"), onRefresh = { repo.refreshAll() }) { item { dependencies.firstOrNull { it.error != null }?.error?.let { ErrorBanner(t.error(it)) } ?: com.etsawaa.mail.ui.kit.Loading() } }
        return
    }
    val numbers = rows("contact_numbers").rows
    val links = rows("business_links").rows
    val shipping = rows("shipping_companies").rows.firstOrNull { it.str("business_id") == record?.str("id") }
    val packaging = rows("packaging_suppliers").rows.firstOrNull { it.str("business_id") == record?.str("id") }
    val existingPlatforms = rows("merchant_platforms").rows.filter { it.str("business_id") == record?.str("id") }
    val existingCoverage = rows("shipping_coverage").rows.filter { it.str("business_id") == record?.str("id") }
    val phones = numbers.filter { it.str("business_id") == record?.str("id") }
    val id = record?.str("id")
    val v = rememberSaveable(id, saver = androidx.compose.runtime.saveable.mapSaver(
        save = { it.toMap() }, restore = { saved -> mutableStateMapOf<String,String>().apply { saved.forEach { (k,v) -> put(k,v as String) } } }
    )) {
        mutableStateMapOf<String, String>().apply {
            put("name", record?.str("name").orEmpty())
            put("owner_id", record?.str("owner_id") ?: me?.str("id").orEmpty())
            put("business_type", record?.strOrNull("business_type") ?: "trader")
            put("source", record?.strOrNull("source") ?: "Other")
            put("category", record?.str("category").orEmpty())
            put("phone", phones.firstOrNull()?.str("number").orEmpty())
            put("contact_name", record?.str("contact_name").orEmpty())
            put("url", links.firstOrNull { it.str("business_id") == id && it.str("kind") == "website" }?.str("url").orEmpty())
            put("social_url", links.firstOrNull { it.str("business_id") == id && it.str("kind") == "social" }?.str("url").orEmpty())
            put("governorate", record?.str("governorate").orEmpty())
            put("address", record?.str("address").orEmpty())
            put("status", record?.strOrNull("status") ?: if (kind == "merchant") "lead" else "on_hold")
            put("added_on", record?.strOrNull("added_on") ?: today().toString())
            put("onboarded_on", today().toString())
            put("rejection_reason", record?.str("rejection_reason").orEmpty())
            put("comment", "")
            put("pickup_type", shipping?.strOrNull("pickup_type") ?: "not_available")
            put("pickup_cost", shipping?.str("pickup_cost").orEmpty())
            put("pickup_min_orders", shipping?.str("pickup_min_orders").orEmpty())
            put("return_fee", shipping?.strOrNull("return_fee") ?: "0")
            put("custom_printing", packaging?.str("custom_printing").orEmpty())
            put("samples_available", packaging?.str("samples_available").orEmpty())
            put("printing_details", packaging?.str("printing_details").orEmpty())
            put("min_order", packaging?.strOrNull("min_order") ?: "0")
            put("shipping_cost", packaging?.strOrNull("shipping_cost") ?: "0")
            put("shipping_terms", packaging?.str("shipping_terms").orEmpty())
        }
    }
    val extraPhones = rememberSaveable(id, saver = androidx.compose.runtime.saveable.listSaver<androidx.compose.runtime.snapshots.SnapshotStateList<Pair<String,String>>,String>(
        save = { list -> list.flatMap { listOf(it.first,it.second) } }, restore = { saved -> mutableStateListOf<Pair<String,String>>().apply { saved.chunked(2).forEach { add(it[0] to it[1]) } } }
    )) { mutableStateListOf<Pair<String, String>>().apply { phones.drop(1).forEach { add(it.str("number") to it.str("label")) } } }
    var coverageJson by rememberSaveable(id) { mutableStateOf(JsonArray(existingCoverage).toString()) }
    val coverage = kotlinx.serialization.json.Json.parseToJsonElement(coverageJson) as JsonArray
    var platformJson by rememberSaveable(id) { mutableStateOf(JsonArray(existingPlatforms).toString()) }
    val platformRows = kotlinx.serialization.json.Json.parseToJsonElement(platformJson) as JsonArray
    var candidateJson by remember(id) { mutableStateOf("") }
    val initialValues = rememberSaveable(id) { JsonObject(v.mapValues { JsonPrimitive(it.value) }).toString() }
    var saved by rememberSaveable(id) { mutableStateOf(false) }
    val (act, run) = rememberAction()
    val initialCoverage = rememberSaveable(id) { coverageJson }
    val initialPlatforms = rememberSaveable(id) { platformJson }
    val initialPhones = rememberSaveable(id) { JsonArray(extraPhones.map { buildJsonArray { add(JsonPrimitive(it.first));add(JsonPrimitive(it.second)) } }).toString() }
    val phoneJson = JsonArray(extraPhones.map { buildJsonArray { add(JsonPrimitive(it.first));add(JsonPrimitive(it.second)) } }).toString()
    var storeChoice by remember(id) { mutableStateOf<StoreChoice>(StoreChoice.Unchanged) }
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(!saved && (JsonObject(v.mapValues { JsonPrimitive(it.value) }).toString() != initialValues || coverageJson != initialCoverage || platformJson != initialPlatforms || phoneJson != initialPhones || storeChoice != StoreChoice.Unchanged),act.busy) {
        val initial=kotlinx.serialization.json.Json.parseToJsonElement(initialValues).jsonObject
        v.clear();initial.forEach{(k,value)->v[k]=(value as JsonPrimitive).content}
        coverageJson=initialCoverage;platformJson=initialPlatforms
        storeChoice = StoreChoice.Unchanged
        extraPhones.clear();(kotlinx.serialization.json.Json.parseToJsonElement(initialPhones) as JsonArray).forEach { value -> val pair=value as JsonArray;extraPhones.add((pair[0] as JsonPrimitive).content to (pair[1] as JsonPrimitive).content) }
    }
    var local by remember { mutableStateOf<String?>(null) }
    val statusChanged = record != null && v["status"] != record.str("status")
    fun options(k: String) = lookups.filter { it.str("kind") == k && it.bool("active") }.map { it.str("name") to (if (t.arabic) it.strOrNull("name_ar") ?: it.str("name") else it.str("name")) }
    fun url(s: String?): String { val x = s.orEmpty().trim(); return if (x.isBlank() || x.startsWith("http")) x else "https://$x" }

    PageFrame(t(if (record == null) (if (kind == "merchant") "Add merchant" else "Add") else "Edit"), record?.str("name")) {
        item {
            AppCard {
                Field(v["name"]!!, { v["name"] = it }, t(if (kind == "merchant") "Merchant name" else if (kind == "shipping") "Company name" else "Supplier name") + " *")
                if (admin) Select(t("Owner") + " *", v["owner_id"]!!, people.map { it.str("id") to it.str("full_name") }) { v["owner_id"] = it }
                Select(t("Business type"), v["business_type"]!!, listOf("trader", "brand", "company").map { it to t.label(it) }) { v["business_type"] = it }
                if (kind == "merchant") {
                    Select(t("Source"), v["source"]!!, options("source").ifEmpty { listOf("Other" to t("Other")) }) { v["source"] = it }
                    Select(t("Category"), v["category"]!!, options("category")) { v["category"] = it }
                }
                Field(v["phone"]!!, { v["phone"] = it }, t("Phone") + " *", keyboard = KeyboardType.Phone, ltr = true)
                extraPhones.forEachIndexed { i, (num, _) ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Field(num, { extraPhones[i] = it to extraPhones[i].second }, t("Phone") + " ${i + 2}", Modifier.weight(1f), keyboard = KeyboardType.Phone, ltr = true)
                        RoundIcon(AppIcons.Trash, t("Delete"), { extraPhones.removeAt(i) })
                    }
                }
                Btn(t("Add contact"), { extraPhones.add("" to "") }, kind = BtnKind.Ghost, icon = AppIcons.Plus, height = 40.dp)
                Field(v["contact_name"]!!, { v["contact_name"] = it }, t("Contact name"))
                Field(v["url"]!!, { v["url"] = it }, t("Website"), keyboard = KeyboardType.Uri, ltr = true)
                Field(v["social_url"]!!, { v["social_url"] = it }, t("Website or social page"), keyboard = KeyboardType.Uri, ltr = true)
                Select(t("Governorate"), v["governorate"]!!, GOVERNORATES.map { it to t(it) }) { v["governorate"] = it }
                Field(v["address"]!!, { v["address"] = it }, t("Address"))
            }
        }
        item {
            AppCard {
                Select(t("Status") + " *", v["status"]!!, allowedStatuses.map { it to t.label(it) }) { v["status"] = it }
                Field(v["added_on"]!!, { v["added_on"] = it }, t("Added on") + " *", ltr = true, help = "YYYY-MM-DD")
                if (kind == "merchant" && (v["status"] == "onboarded" || admin && StoreChoice.Unchanged.hasStore(record))) {
                    SiteStorePicker(record, storeChoice, { storeChoice = it }, editable = admin || !StoreChoice.Unchanged.hasStore(record),
                        canClear = admin && v["status"] != "onboarded")
                    if (v["status"] == "onboarded" && record?.strOrNull("first_onboarded_on") == null) {
                        Field(v["onboarded_on"]!!, { v["onboarded_on"] = it }, t("Onboarded on"), ltr = true)
                    }
                }
                if (v["status"] == "rejected") Field(v["rejection_reason"]!!, { v["rejection_reason"] = it }, t("Rejection reason") + " *", singleLine = false, minLines = 2)
                Field(v["comment"]!!, { v["comment"] = it }, t(if (record == null) "First comment" else "Comment") + if (statusChanged) " *" else "", singleLine = false, minLines = 2,
                    help = if (statusChanged) t("A comment is required for status changes.") else null)
            }
        }
        if (kind == "shipping") item {
            AppCard {
                Select(t("Pickup type") + " *", v["pickup_type"]!!, listOf("not_available", "free", "paid", "conditional_free").map { it to t.label(it) }) { v["pickup_type"] = it }
                if (v["pickup_type"] in setOf("paid", "conditional_free")) Field(v["pickup_cost"]!!, { v["pickup_cost"] = it }, t("Pickup cost"), keyboard = KeyboardType.Decimal)
                if (v["pickup_type"] == "conditional_free") Field(v["pickup_min_orders"]!!, { v["pickup_min_orders"] = it }, t("Minimum orders"), keyboard = KeyboardType.Number)
                Field(v["return_fee"]!!, { v["return_fee"] = it }, t("Return fee"), keyboard = KeyboardType.Decimal)
            }
        }
        if (kind == "packaging") item {
            AppCard {
                Check(t("Custom printing"), v["custom_printing"] == "true") { v["custom_printing"] = it.toString() }
                Check(t("Samples available"), v["samples_available"] == "true") { v["samples_available"] = it.toString() }
                if (v["custom_printing"] == "true") Field(v["printing_details"]!!, { v["printing_details"] = it }, t("Printing details"))
                Field(v["min_order"]!!, { v["min_order"] = it }, t("Minimum order"), keyboard = KeyboardType.Number)
                Field(v["shipping_cost"]!!, { v["shipping_cost"] = it }, t("Shipping cost"), keyboard = KeyboardType.Decimal)
                Field(v["shipping_terms"]!!, { v["shipping_terms"] = it }, t("Shipping terms"), singleLine = false, minLines = 2)
            }
        }
        if (kind == "shipping") item { AppCard {
            listOf("shipping" to "Shipping coverage", "pickup" to "Pickup coverage").forEach { (type,label) ->
                SectionTitle(t(label))
                GOVERNORATES.forEach { governorate ->
                    val on = coverage.any { it.jsonObject.str("kind") == type && it.jsonObject.str("governorate") == governorate }
                    Check(t(governorate),on) { checked ->
                        val next = coverage.filterNot { it.jsonObject.str("kind") == type && it.jsonObject.str("governorate") == governorate }.toMutableList()
                        if (checked) next.add(buildJsonObject { put("kind",type);put("governorate",governorate) })
                        coverageJson = JsonArray(next).toString()
                    }
                }
            }
        } }
        if (kind == "merchant") item { AppCard {
            SectionTitle(t("Platforms"))
            platformRows.forEachIndexed { index, value ->
                val row = value.jsonObject
                Field(row.str("commission"), { raw ->
                    val updated = JsonObject(row + ("commission" to JsonPrimitive(raw)))
                    platformJson = JsonArray(platformRows.toMutableList().apply { this[index] = updated }).toString()
                }, row.str("platform"), keyboard = KeyboardType.Decimal)
                Btn(t("Delete"), { platformJson = JsonArray(platformRows.filterIndexed { i,_ -> i != index }).toString() },kind=BtnKind.Ghost)
            }
            options("platform").forEach { (key,label) -> if (platformRows.none { it.jsonObject.str("platform") == key }) Btn(label, { platformJson = JsonArray(platformRows + buildJsonObject { put("platform",key);put("commission",0) }).toString() },kind=BtnKind.Outline) }
        } }
        if (act.error?.contains("DUPLICATE_RECORD") == true && candidateJson.isNotBlank()) item {
            NativeForm("Request review",listOf(textInput("reason","Reason")),onSaved={ saved=true;nav.back() }) { fields -> repo.command("request_duplicate_review", buildJsonObject { put("candidate",kotlinx.serialization.json.Json.parseToJsonElement(candidateJson));put("reason",fields["reason"]!!) }) }
        }
        item {
            (local ?: act.error?.let { t.error(it) })?.let { ErrorBanner(it) }
            Btn(t("Save"), {
                val name = v["name"]!!.trim()
                local = when {
                    v["status"] !in allowedStatuses -> t.pick("اختر حالة متاحة", "Choose an available status")
                    platformRows.any { it.jsonObject.str("commission").toDoubleOrNull()?.let { n -> n.isFinite() && n >= 0 } != true } -> t("Invalid number")
                    name.length < 2 -> t("{{field}} is required.", "field" to t("Merchant name"))
                    v["phone"]!!.isBlank() -> t("{{field}} is required.", "field" to t("Phone"))
                    v["status"] == "onboarded" && kind == "merchant" && !storeChoice.hasStore(record) -> t.pick("اختر متجرًا مرتبطًا", "Choose a linked store")
                    v["status"] == "rejected" && v["rejection_reason"]!!.isBlank() -> t.error("REJECTION_REASON_REQUIRED")
                    statusChanged && v["comment"]!!.isBlank() -> t.error("COMMENT_REQUIRED")
                    listOf("pickup_min_orders", "min_order").any { !v[it].isNullOrBlank() && (v[it]?.toIntOrNull() == null || v[it]!!.toInt() < 0) } -> t("Invalid number")
                    listOf("pickup_cost", "return_fee", "shipping_cost").any { !v[it].isNullOrBlank() && (v[it]?.toDoubleOrNull()?.let { n -> n.isFinite() && n >= 0 } != true) } -> t("Invalid number")
                    else -> null
                }
                if (local == null) {
                    val payload = buildJsonObject {
                        record?.let { put("id", it.str("id")); it.strOrNull("version")?.let { ver -> put("version", JsonPrimitive(ver.toLongOrNull() ?: 0)) } }
                        v.forEach { (k, value) ->
                            when (k) {
                                "url", "social_url" -> put(k, url(value))
                                "custom_printing", "samples_available" -> put(k, value == "true")
                                "pickup_min_orders", "min_order" -> if (value.isNotBlank()) put(k, value.toInt())
                                "pickup_cost", "return_fee", "shipping_cost" -> if (value.isNotBlank()) put(k, value.toDouble())
                                else -> put(k, value.trim())
                            }
                        }
                        if (kind == "merchant") putStoreChoice(storeChoice)
                        put("kind", kind)
                        put("contacts", buildJsonArray { extraPhones.filter { it.first.isNotBlank() }.forEach { (n, l) -> add(buildJsonObject { put("number", n.trim()); put("label", l) }) } })
                        put("platforms", JsonArray(platformRows.map { item -> JsonObject(item.jsonObject + ("commission" to JsonPrimitive(item.jsonObject.str("commission").toDouble()))) }))
                        put("coverage", coverage)
                    }
                    candidateJson = payload.toString()
                    run({ repo.command("save_business", payload) }) { saved=true; toast(t("Saved successfully")); nav.back() }
                }
            }, Modifier.fillMaxWidth(), busy = act.busy)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Select(label: String, value: String, options: List<Pair<String, String>>, onChange: (String) -> Unit) {
    var open by rememberSaveable { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        T(label, size = 13.sp, weight = FontWeight.Bold, color = pal.textBody)
        ExposedDropdownMenuBox(open, { open = it }) {
            OutlinedTextField(
                value = options.firstOrNull { it.first == value }?.second ?: value,
                onValueChange = {}, readOnly = true,
                textStyle = TextStyle(fontFamily = CairoFontFamily, fontSize = 15.sp, color = pal.textPrimary),
                trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) },
                shape = RoundedCornerShape(16.dp),
                colors = OutlinedTextFieldDefaults.colors(focusedBorderColor = pal.brandAction, unfocusedBorderColor = pal.borderStrong, focusedContainerColor = pal.surfaceCard, unfocusedContainerColor = pal.surfaceCard),
                modifier = Modifier.fillMaxWidth().menuAnchor(),
            )
            ExposedDropdownMenu(open, { open = false }) {
                options.forEach { (k, text) -> DropdownMenuItem(text = { Text(text, fontFamily = CairoFontFamily) }, onClick = { onChange(k); open = false }) }
            }
        }
    }
}

@Composable
fun Check(label: String, checked: Boolean, onChange: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)).toggleable(checked, role = Role.Checkbox, onValueChange = onChange), verticalAlignment = Alignment.CenterVertically) {
        Checkbox(checked, null, colors = CheckboxDefaults.colors(checkedColor = pal.brandAction))
        T(label, size = 14.sp)
    }
}

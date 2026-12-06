package com.etsawaa.mail.ui.staff

import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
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
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.Notice
import com.etsawaa.mail.ui.kit.Pill
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.StatusPill
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.put

/*
 * The admin sales workspace, same as the website's /workspace pages:
 * route arg null = main page, "board:<employeeId>", "activity", "filters:<kind>",
 * "filter:<id>" / "filter:new:<kind>" / "filter:status:<kind>:<status>", "lists:<day>".
 * Admins and the sales manager only (Page.WORKSPACE is Access.ADMIN).
 */

private val TEAL = Color(0xFF0F766E)
private val TEAL_DARK = Color(0xFF8BDCD2)
private val KINDS = listOf("merchant", "shipping", "packaging")

/** Employees only (administrators and the sales manager are never listed), like workspaceStaff() on the website. */
@Composable
internal fun workspaceStaff(): List<JsonObject> =
    rows("profiles").rows.filter { it.str("role") == Roles.EMPLOYEE && it.bool("active") }.sortedBy { it.str("full_name") }

private fun ids(list: Collection<String>) = buildJsonArray { list.forEach { add(JsonPrimitive(it)) } }

@Composable
private fun kindTitle(kind: String): String {
    val t = tr()
    return when (kind) { "shipping" -> t("Shipping"); "packaging" -> t("Packaging"); else -> t("Merchants") }
}

@Composable
fun WorkspaceScreen(arg: String?) {
    when {
        arg == null || arg.startsWith("kind:") -> WorkspaceMain(arg?.removePrefix("kind:") ?: "merchant")
        arg.startsWith("board:") -> EmployeeBoard(arg.removePrefix("board:"))
        arg == "activity" -> WorkspaceActivity()
        arg.startsWith("filters:") -> FiltersManager(arg.removePrefix("filters:"))
        arg.startsWith("filter:") -> FilterEditor(arg.removePrefix("filter:"))
        arg.startsWith("lists:") -> DayLists(arg.removePrefix("lists:"))
        else -> WorkspaceMain("merchant")
    }
}

/** Day switcher: previous / next / back to today. */
@Composable
private fun DayBar(day: LocalDate, onDay: (LocalDate) -> Unit) {
    val t = tr()
    val kind = when { day == today() -> t.pick("اليوم", "Today"); day < today() -> t.pick("يوم سابق", "Past day"); else -> t.pick("يوم قادم", "Upcoming day") }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
        Btn("‹", { onDay(day.minusDays(1)) }, Modifier.widthIn(max = 52.dp), kind = BtnKind.Outline, height = 38.dp)
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
            T(day(day.toString(), t.arabic), size = 14.sp, weight = FontWeight.Bold)
            T(kind, size = 11.sp, color = pal.textMuted)
        }
        Btn("›", { onDay(day.plusDays(1)) }, Modifier.widthIn(max = 52.dp), kind = BtnKind.Outline, height = 38.dp)
        if (day != today()) Btn(t.pick("اليوم", "Today"), { onDay(today()) }, Modifier.widthIn(max = 84.dp), kind = BtnKind.Outline, height = 38.dp)
    }
}

@Composable
private fun ConfirmBox(title: String, body: String, confirm: String, onConfirm: () -> Unit, onDismiss: () -> Unit) {
    val t = tr()
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = pal.surfaceCard,
        title = { T(title, size = 17.sp, weight = FontWeight.Bold) },
        text = { T(body, size = 14.sp, color = pal.textBody) },
        confirmButton = { TextButton(onClick = { onDismiss(); onConfirm() }) { T(confirm, color = pal.statusDanger, weight = FontWeight.Bold) } },
        dismissButton = { TextButton(onClick = onDismiss) { T(t.pick("إلغاء", "Cancel"), color = pal.textMuted) } },
    )
}

/** "Who sees it": owner / one employee / hidden, with the hidden-status warning and a quick enable button. */
@Composable
internal fun VisibilityMenu(business: JsonObject, onDone: () -> Unit = {}) {
    val t = tr()
    val repo = LocalStaff.current
    val toast = LocalToast.current
    val staff = workspaceStaff()
    val rules = rows("status_filter_visibility").rows
    val overrides = rows("employee_filter_visibility").rows
    val (action, run) = rememberAction()
    var open by remember { mutableStateOf(false) }
    var blocked by remember { mutableStateOf<JsonObject?>(null) }
    val id = business.str("id")
    val status = business.str("status")
    val visibleTo = business.strOrNull("visible_to")
    val (labelText, color) = when {
        business.bool("hidden") -> t.pick("مخفي", "Hidden") to Color(0xFFC2410C)
        visibleTo != null -> t.pick("ظاهر لـ ${repo.name(visibleTo)}", "Shown to ${repo.name(visibleTo)}") to Color(0xFF1D4ED8)
        else -> t.pick("ظاهر لـ ${repo.name(business.str("owner_id"))}", "Shown to ${repo.name(business.str("owner_id"))}") to Color(0xFF15803D)
    }
    fun set(mode: String, employee: String? = null) = run({
        repo.command("set_visibility", buildJsonObject {
            put("ids", ids(listOf(id))); put("mode", mode); if (employee != null) put("employee_id", employee)
        })
    }) { open = false; onDone() }
    Box {
        Box(Modifier.clip(RoundedCornerShape(999.dp)).background(color)) {
            TextButton(onClick = { open = true }, enabled = !action.busy) { T("$labelText ▾", size = 11.sp, color = Color.White, weight = FontWeight.Bold, maxLines = 1) }
        }
        DropdownMenu(open, { open = false }) {
            T(t.pick("اختر موظفًا واحدًا يرى التاجر:", "Choose one employee who sees the merchant:"), Modifier.widthIn(max = 280.dp).then(Modifier), size = 12.sp, color = pal.textMuted, weight = FontWeight.Bold)
            staff.forEach { person ->
                val pid = person.str("id")
                val hidden = !BusinessVisibility("merchant", pid, rules, overrides).statusVisible(status)
                val current = !business.bool("hidden") && (visibleTo ?: business.str("owner_id")) == pid
                DropdownMenuItem(
                    text = {
                        Column {
                            T(person.str("full_name") + if (current) " ✓" else "", weight = if (current) FontWeight.Bold else FontWeight.Normal)
                            if (hidden) T(t.pick("حالة «${t.label(status)}» مخفية عنه", "Status “${t.label(status)}” is hidden from them"), size = 11.sp, color = Color(0xFF7C2D12))
                        }
                    },
                    onClick = {
                        if (hidden) { blocked = person; open = false }
                        else if (pid == business.str("owner_id")) set("owner") else set("employee", pid)
                    },
                )
            }
            DropdownMenuItem(text = { T(t.pick("إخفاء عن كل الموظفين", "Hide from all employees"), color = Color(0xFFC2410C), weight = FontWeight.Bold) }, onClick = { set("hidden") })
        }
    }
    androidx.compose.runtime.LaunchedEffect(action.error) { action.error?.let { toast(t.error(it)); action.error = null } }
    blocked?.let { person ->
        val name = person.str("full_name")
        AlertDialog(
            onDismissRequest = { blocked = null },
            containerColor = pal.surfaceCard,
            title = { T(t.pick("الحالة مخفية عن $name", "Status hidden from $name"), size = 17.sp, weight = FontWeight.Bold) },
            text = { T(t.pick("لا يرى $name حالة «${t.label(status)}». أظهرها له أولًا ثم اعرض التاجر.", "$name cannot see “${t.label(status)}”. Show it to them first, then show the merchant."), color = pal.textBody) },
            confirmButton = {
                TextButton(onClick = {
                    val pid = person.str("id")
                    blocked = null
                    run({
                        repo.command("set_employee_filter_visibility", buildJsonObject {
                            put("employee_id", pid); put("kind", "merchant"); put("filter_key", "status:$status"); put("visible", true)
                        })
                        repo.command("set_visibility", buildJsonObject {
                            put("ids", ids(listOf(id)))
                            if (pid == business.str("owner_id")) put("mode", "owner") else { put("mode", "employee"); put("employee_id", pid) }
                        })
                    }) { onDone() }
                }) { T(t.pick("إظهار «${t.label(status)}» لـ $name وعرض التاجر", "Show “${t.label(status)}” to $name and show the merchant"), color = pal.brandAction, weight = FontWeight.Bold) }
            },
            dismissButton = { TextButton(onClick = { blocked = null }) { T(t.pick("إلغاء", "Cancel"), color = pal.textMuted) } },
        )
    }
}

// ---------------------------------------------------------------- main page

@Composable
private fun WorkspaceMain(initialKind: String) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val toast = LocalToast.current
    val staff = workspaceStaff()
    val business = rows("business_records")
    val rules = rows("status_filter_visibility").rows
    val filters = rows("admin_filters").rows
    val members = rows("admin_filter_members").rows.groupBy { it.str("filter_id") }
    val comments = rows("business_comments").rows.groupBy { it.str("business_id") }
    val changes = rows("business_status_changes").rows
    val listItems = rows("daily_list_items").rows
    var kind by rememberSaveable { mutableStateOf(initialKind) }
    var dayText by rememberSaveable { mutableStateOf(today().toString()) }
    val day = LocalDate.parse(dayText)
    var status by rememberSaveable(kind) { mutableStateOf("") }
    var filterId by rememberSaveable(kind) { mutableStateOf("") }
    var archive by rememberSaveable(kind) { mutableStateOf("active") }
    var owner by rememberSaveable(kind) { mutableStateOf("") }
    var visibleTo by rememberSaveable(kind) { mutableStateOf("") }
    var contacted by rememberSaveable(kind) { mutableStateOf("") }
    var q by rememberSaveable(kind) { mutableStateOf("") }
    val selection = remember(kind) { mutableStateListOf<String>() }
    var dialog by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf("") }
    val (action, run) = rememberAction()
    val isMerchant = kind == "merchant"
    val progress = remember(dayText) { mutableStateOf<List<JsonObject>?>(null) }
    androidx.compose.runtime.LaunchedEffect(dayText, isMerchant) {
        if (isMerchant) progress.value = runCatching {
            (repo.rpc("daily_progress", buildJsonObject { put("p_day", dayText) }) as? JsonArray)?.map { it.jsonObject }
        }.getOrNull().orEmpty()
    }
    val visibility = BusinessVisibility(kind, null, rules, emptyList())
    val statuses = visibility.statuses()
    val base = business.rows.filter { it.str("kind") == kind && (archive == "all" || it.bool("archived") == (archive == "archived")) }
    fun inFilter(row: JsonObject, f: JsonObject) = matchesBusinessFilter(row, f,
        members[f.str("id")].orEmpty().mapTo(hashSetOf()) { it.str("business_id") }, comments[row.str("id")]?.maxOfOrNull { it.str("created_at") })
    val activeFilter = filters.firstOrNull { it.str("id") == filterId && it.str("kind") == kind }
    val todayStr = today().toString()
    val marks = HashMap<String, String>().apply {
        listItems.filter { it.str("day") == todayStr }.forEach { put(it.str("business_id"), "pending") }
        changes.filter { localDay(it.str("created_at"))?.toString() == todayStr }.forEach { put(it.str("business_id"), "done") }
    }
    val shown = base.filter { r ->
        (activeFilter?.let { inFilter(r, it) } ?: (status.isEmpty() || r.str("status") == status)) &&
            (owner.isEmpty() || r.str("owner_id") == owner) &&
            (!isMerchant || visibleTo.isEmpty() || when (visibleTo) {
                "owner" -> r.strOrNull("visible_to") == null && !r.bool("hidden")
                "hidden" -> r.bool("hidden")
                else -> r.strOrNull("visible_to") == visibleTo
            }) &&
            (contacted.isEmpty() || marks[r.str("id")] == contacted) &&
            (q.isBlank() || r.str("name").contains(q.trim(), true) || repo.name(r.str("owner_id")).contains(q.trim(), true))
    }.sortedByDescending { it.str("updated_at") }
    val teal = if (pal.isDark) TEAL_DARK else TEAL
    val tealSoft = if (pal.isDark) Color(0xFF213C39) else Color(0xFFE4F4F0)

    fun bulk(mode: String, employee: String? = null) = run({
        repo.command("set_visibility", buildJsonObject { put("ids", ids(selection.toList())); put("mode", mode); employee?.let { put("employee_id", it) } })
    }) { selection.clear(); dialog = ""; toast(t.pick("تم الحفظ", "Saved")) }

    PageFrame(
        t.pick("مساحة المبيعات", "Sales workspace"),
        kindTitle(kind) + " · " + t.pick("${number(shown.size, ar)} من ${number(base.size, ar)}", "${shown.size} of ${base.size}"),
        onRefresh = { repo.refreshAll() },
        actions = {
            com.etsawaa.mail.ui.kit.RoundIcon(AppIcons.History, t.pick("نشاطي", "My activity"), { nav.open(Page.WORKSPACE, "activity") })
            com.etsawaa.mail.ui.kit.RoundIcon(AppIcons.Filter, t.pick("إدارة الفلاتر", "Manage filters"), { nav.open(Page.WORKSPACE, "filters:$kind") })
        },
    ) {
        item { ChipRow(KINDS.map { it to kindTitle(it) }, kind, { kind = it; selection.clear() }) }
        if (isMerchant) {
            item { DayBar(day) { dayText = it.toString() } }
            if (day != today()) item {
                Notice(if (day < today()) t.pick("هذا يوم سابق للعرض فقط.", "This past day is read-only.")
                else t.pick("يوم قادم: تظهر القوائم المجدولة للموظفين عند منتصف الليل بتوقيت القاهرة.", "Upcoming day: scheduled lists appear for employees at midnight Cairo time."))
            }
            item {
                val dayItems = listItems.filter { it.str("day") == dayText }
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    staff.forEach { p ->
                        val pid = p.str("id")
                        val assigned = dayItems.count { it.str("employee_id") == pid }
                        val done = progress.value.orEmpty().count { it.str("employee_id") == pid && it.bool("done") }
                        val pct = if (assigned > 0) done * 100 / assigned else 0
                        AppCard(Modifier.widthIn(min = 112.dp, max = 150.dp), padding = PaddingValues(10.dp), onClick = { nav.open(Page.WORKSPACE, "board:$pid") }) {
                            T(p.str("full_name"), size = 13.sp, weight = FontWeight.Bold, maxLines = 1)
                            when {
                                assigned == 0 -> T(t.pick("لا توجد قائمة", "No list"), size = 11.sp, color = pal.textMuted)
                                day > today() -> T(t.pick("${number(assigned, ar)} مجدول", "$assigned scheduled"), size = 11.sp, color = pal.textMuted)
                                else -> {
                                    Box(Modifier.fillMaxWidth().height(5.dp).clip(RoundedCornerShape(3.dp)).background(pal.borderSubtle)) {
                                        Box(Modifier.fillMaxWidth(pct / 100f).fillMaxHeight().background(if (pct >= 80) pal.statusSuccess else if (pct >= 50) Color(0xFF85600E) else pal.brandAction))
                                    }
                                    T("${number(done, ar)} / ${number(assigned, ar)}", size = 11.sp, color = pal.textMuted)
                                }
                            }
                        }
                    }
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Btn(t.pick("قوائم الأيام", "Day lists"), { nav.open(Page.WORKSPACE, "lists:$dayText") }, Modifier.weight(1f), kind = BtnKind.Outline, icon = AppIcons.Calendar, height = 40.dp)
                }
            }
            item {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Btn(t.pick("إخفاء كل التجار", "Hide all merchants"), { confirm = "all" }, Modifier.weight(1f), icon = AppIcons.EyeOff, height = 40.dp,
                        enabled = !action.busy && business.rows.any { it.str("kind") == "merchant" && !it.bool("hidden") })
                    Btn(t.pick("إخفاء الكل ما عدا المنضمين", "Hide all except joined"), { confirm = "except" }, Modifier.weight(1f), kind = BtnKind.Outline, height = 40.dp,
                        enabled = !action.busy && business.rows.any { it.str("kind") == "merchant" && !it.bool("hidden") && it.str("status") != "onboarded" })
                }
            }
        } else item { Notice(t.pick("لا توجد قوائم يومية للشحن والتغليف.", "Shipping and packaging have no daily lists.")) }

        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                AppCard(Modifier.widthIn(min = 72.dp), color = if (status.isEmpty() && filterId.isEmpty()) pal.brandSoft else pal.surfaceCard,
                    padding = PaddingValues(8.dp), onClick = { status = ""; filterId = "" }) {
                    T(number(base.size, ar), size = 18.sp, weight = FontWeight.Bold); T(t("All"), size = 11.sp, color = pal.textMuted)
                }
                statuses.forEach { s ->
                    val rule = rules.firstOrNull { it.str("kind") == kind && it.str("status") == s }
                    val visible = rule?.str("visible") != "false" || rule.strings("employee_ids").isNotEmpty()
                    AppCard(Modifier.widthIn(min = 84.dp, max = 140.dp), color = if (status == s) pal.brandSoft else pal.surfaceCard,
                        padding = PaddingValues(8.dp), onClick = { status = if (status == s) "" else s; filterId = "" }) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            T(number(base.count { it.str("status") == s }, ar), size = 18.sp, weight = FontWeight.Bold)
                            Icon(if (visible) AppIcons.Eye else AppIcons.EyeOff, null, Modifier.size(13.dp), tint = pal.textMuted)
                        }
                        T(t.label(s), size = 11.sp, color = pal.textMuted, maxLines = 1)
                    }
                }
                filters.filter { it.str("kind") == kind && it.str("active") != "false" }.sortedBy { it.num("position") }.forEach { f ->
                    val fid = f.str("id")
                    AppCard(Modifier.widthIn(min = 84.dp, max = 140.dp), padding = PaddingValues(8.dp), color = if (filterId == fid) teal.copy(alpha = 0.25f) else tealSoft,
                        onClick = { filterId = if (filterId == fid) "" else fid; status = "" }) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            T(number(base.count { inFilter(it, f) }, ar), size = 18.sp, weight = FontWeight.Bold, color = teal)
                            Icon(if (f.str("audience") != "admin") AppIcons.Eye else AppIcons.EyeOff, null, Modifier.size(13.dp), tint = teal)
                        }
                        T(f.str("name"), size = 11.sp, color = teal, maxLines = 1)
                    }
                }
                AppCard(Modifier.widthIn(min = 72.dp), padding = PaddingValues(8.dp), onClick = { nav.open(Page.WORKSPACE, "filter:new:$kind") }) {
                    Icon(AppIcons.Plus, null, Modifier.size(18.dp), tint = pal.textMuted); T(t.pick("فلتر جديد", "New filter"), size = 11.sp, color = pal.textMuted)
                }
            }
        }
        item { Field(q, { q = it }, t("Search")) }
        item {
            ChipRow(listOf("active" to t.pick("النشطة", "Active"), "archived" to t("Archived"), "all" to t.pick("كل السجلات", "All records")), archive, { archive = it; selection.clear() })
        }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.widthIn(min = 170.dp, max = 220.dp)) {
                    Select(t.pick("المالك", "Owner"), owner, listOf("" to t("All")) + staff.map { it.str("id") to it.str("full_name") }) { owner = it }
                }
                if (isMerchant) Box(Modifier.widthIn(min = 170.dp, max = 220.dp)) {
                    Select(t.pick("ظاهر لـ", "Visible to"), visibleTo, listOf("" to t("All"), "owner" to t.pick("ظاهر للمالك", "Shown to the owner"), "hidden" to t.pick("مخفي عن الموظفين", "Hidden from employees")) +
                        staff.filter { p -> base.any { it.strOrNull("visible_to") == p.str("id") } }.map { it.str("id") to it.str("full_name") }) { visibleTo = it }
                }
                if (isMerchant) Box(Modifier.widthIn(min = 170.dp, max = 220.dp)) {
                    Select(t.pick("التواصل اليوم", "Contacted today"), contacted, listOf("" to t("All"), "done" to t.pick("تم التواصل اليوم", "Contacted today"), "pending" to t.pick("لم يتم التواصل اليوم", "Not contacted today"))) { contacted = it }
                }
            }
        }
        if (selection.isNotEmpty()) item {
            AppCard(color = pal.brandSoft) {
                T(t.pick("${number(selection.size, ar)} محدد", "${selection.size} selected"), weight = FontWeight.Bold)
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (isMerchant) {
                        Btn(t.pick("عرض لموظف", "Show to employee"), { dialog = "show" }, kind = BtnKind.Outline, height = 38.dp, icon = AppIcons.Eye)
                        Btn(t.pick("إضافة لقائمة يوم", "Add to a day's list"), { dialog = "schedule" }, kind = BtnKind.Outline, height = 38.dp, icon = AppIcons.Calendar)
                        Btn(t.pick("إخفاء", "Hide"), { bulk("hidden") }, kind = BtnKind.Outline, height = 38.dp, icon = AppIcons.EyeOff, busy = action.busy)
                        Btn(t.pick("إرجاع للمالك", "Show to owner again"), { bulk("owner") }, kind = BtnKind.Outline, height = 38.dp, busy = action.busy)
                    }
                    Btn(t.pick("نقل الملكية", "Transfer ownership"), { dialog = "transfer" }, kind = BtnKind.Outline, height = 38.dp)
                    Btn(t.pick("تحديد من أضافه", "Set added by"), { dialog = "addedby" }, kind = BtnKind.Outline, height = 38.dp)
                    Btn(t.pick("مسح", "Clear"), { selection.clear() }, kind = BtnKind.Outline, height = 38.dp)
                }
                action.error?.let { ErrorBanner(t.error(it)) }
                when (dialog) {
                    "show" -> PickEmployee(staff, t.pick("الموظف الذي يرى التجار", "Employee who sees the merchants")) { bulk("employee", it) }
                    "schedule" -> ScheduleForm(staff, selection.toList()) { selection.clear(); dialog = "" }
                    "transfer" -> PickEmployee(staff, t.pick("نقل الملكية إلى", "Transfer ownership to")) { to ->
                        run({ repo.command("admin_transfer", buildJsonObject { put("to_id", to); put("appointment_action", "reassign"); put("business_ids", ids(selection.toList())) }) }) {
                            selection.clear(); dialog = ""; toast(t.pick("تم النقل", "Transferred"))
                        }
                    }
                    "addedby" -> AddedByForm { name ->
                        run({ repo.command("set_added_by", buildJsonObject { put("ids", ids(selection.toList())); put("name", name) }) }) {
                            selection.clear(); dialog = ""; toast(t.pick("تم الحفظ", "Saved"))
                        }
                    }
                }
            }
        }
        if (business.loading && business.rows.isEmpty()) item { Loading() }
        else if (shown.isEmpty()) item { EmptyState(t("No records yet"), icon = AppIcons.Store) }
        items(shown.size, key = { shown[it].str("id") }) { i ->
            val b = shown[i]
            val id = b.str("id")
            AppCard(padding = PaddingValues(0.dp), onClick = { nav.open(Page.MERCHANT, id) }) {
                ListRow(
                    title = b.str("name"),
                    subtitle = listOfNotNull(t.pick("المالك: ", "Owner: ") + repo.name(b.str("owner_id")), b.strOrNull("added_by_name")?.let { t.pick("أضافه: $it", "Added by: $it") }).joinToString(" · "),
                    leading = {
                        Checkbox(id in selection, { if (it) selection.add(id) else selection.remove(id) }, colors = CheckboxDefaults.colors(checkedColor = pal.brandAction))
                    },
                    trailing = {
                        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            StatusPill(b.str("status"), t.label(b.str("status")))
                            if (isMerchant) VisibilityMenu(b)
                        }
                    },
                )
            }
        }
    }
    when (confirm) {
        "all" -> {
            val list = business.rows.filter { it.str("kind") == "merchant" && !it.bool("hidden") }.map { it.str("id") }
            ConfirmBox(t.pick("إخفاء كل التجار عن الموظفين", "Hide all merchants from employees"),
                t.pick("سيُخفى ${number(list.size, ar)} تاجرًا عن الموظفين. تبقى الملكية كما هي.", "${list.size} merchants will be hidden from employees. Ownership stays the same."),
                t.pick("إخفاء", "Hide"), { run({ repo.command("set_visibility", buildJsonObject { put("ids", ids(list)); put("mode", "hidden") }) }) { toast(t.pick("تم الإخفاء", "Hidden")) } }, { confirm = "" })
        }
        "except" -> {
            val list = business.rows.filter { it.str("kind") == "merchant" && !it.bool("hidden") && it.str("status") != "onboarded" }.map { it.str("id") }
            ConfirmBox(t.pick("إخفاء الكل ما عدا المنضمين", "Hide all except joined merchants"),
                t.pick("سيُخفى ${number(list.size, ar)} تاجرًا. يبقى التجار المنضمون للمتجر مع موظفيهم. تبقى الملكية كما هي.", "${list.size} merchants will be hidden. Joined merchants stay with their employees. Ownership stays the same."),
                t.pick("إخفاء", "Hide"), { run({ repo.command("set_visibility", buildJsonObject { put("ids", ids(list)); put("mode", "hidden") }) }) { toast(t.pick("تم الإخفاء", "Hidden")) } }, { confirm = "" })
        }
    }
}

@Composable
private fun PickEmployee(staff: List<JsonObject>, label: String, onPick: (String) -> Unit) {
    val t = tr()
    var chosen by remember { mutableStateOf("") }
    Select(label, chosen, staff.map { it.str("id") to it.str("full_name") }) { chosen = it }
    Btn(t.pick("تأكيد", "Confirm"), { onPick(chosen) }, Modifier.fillMaxWidth(), enabled = chosen.isNotEmpty(), height = 42.dp)
}

@Composable
private fun AddedByForm(onSave: (String) -> Unit) {
    val t = tr()
    var name by remember { mutableStateOf("") }
    Field(name, { name = it }, t.pick("الاسم", "Name"))
    Notice(t.pick("يتم تحديث التجار الذين ليس لهم اسم فقط.", "Only merchants without a name are updated."))
    Btn(t.pick("حفظ", "Save"), { onSave(name.trim()) }, Modifier.fillMaxWidth(), enabled = name.isNotBlank(), height = 42.dp)
}

@Composable
private fun ScheduleForm(staff: List<JsonObject>, businessIds: List<String>, onDone: () -> Unit) {
    val t = tr()
    val repo = LocalStaff.current
    val toast = LocalToast.current
    var employee by remember { mutableStateOf("") }
    var dayText by remember { mutableStateOf(today().toString()) }
    val (action, run) = rememberAction()
    Select(t("Employee"), employee, staff.map { it.str("id") to it.str("full_name") }) { employee = it }
    DayBar(LocalDate.parse(dayText)) { dayText = it.toString() }
    action.error?.let { ErrorBanner(t.error(it)) }
    Btn(t.pick("إضافة لقائمة اليوم", "Add to the day's list"), {
        run({
            val r = repo.command("schedule_list", buildJsonObject {
                put("employee_id", employee); put("days", ids(listOf(dayText))); put("business_ids", ids(businessIds)); put("show_to_employee", true)
            })
            toast(t.pick("تمت جدولة ${r.num("added").toInt()} تاجر", "Merchants scheduled: ${r.num("added").toInt()}"))
        }, onDone)
    }, Modifier.fillMaxWidth(), enabled = employee.isNotEmpty(), busy = action.busy, height = 42.dp)
}

// ---------------------------------------------------------------- employee board

@Composable
private fun EmployeeBoard(employeeId: String) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val toast = LocalToast.current
    val person = rows("profiles").rows.firstOrNull { it.str("id") == employeeId }
    val business = rows("business_records").rows.filter { it.str("kind") == "merchant" && !it.bool("archived") && merchantEmployee(it) == employeeId }
    val rules = rows("status_filter_visibility").rows
    val overrides = rows("employee_filter_visibility").rows
    val filters = rows("admin_filters").rows
    var tab by rememberSaveable { mutableStateOf("list") }
    var adding by rememberSaveable { mutableStateOf(false) }
    var q by rememberSaveable { mutableStateOf("") }
    val picked = remember { mutableStateListOf<String>() }
    var blocked by remember { mutableStateOf<List<String>>(emptyList()) }
    val (action, run) = rememberAction()
    val name = person?.str("full_name") ?: "—"
    val visibility = BusinessVisibility("merchant", employeeId, rules, overrides)
    var settingsKind by rememberSaveable { mutableStateOf("merchant") }
    val allMerchants = rows("business_records").rows
    PageFrame(name, t.pick("التجار الظاهرون لهذا الموظف: ${number(business.size, ar)}", "Merchants visible to this employee: ${business.size}"), onRefresh = { repo.refreshAll() }) {
        if (person == null) { item { Loading() }; return@PageFrame }
        item { ChipRow(listOf("list" to t("Merchants"), "add" to t.pick("إضافة تجار", "Add merchants"), "settings" to t.pick("إعدادات الفلاتر", "Filter settings"), "day" to t.pick("عمل يوم", "Work on a day")), tab, { tab = it }) }
        if (blocked.isNotEmpty()) item {
            AppCard(color = Color(0xFFFFF7ED)) {
                T(t.pick("بعض التجار حالتهم مخفية عن $name. أظهر هذه الحالات له أولًا:", "Some merchants have a status hidden from $name. Show these statuses first:"), size = 13.sp, color = Color(0xFF7C2D12))
                blocked.forEach { s ->
                    Btn(t.pick("إظهار «${t.label(s)}» لـ $name", "Show “${t.label(s)}” to $name"), {
                        run({ repo.command("set_employee_filter_visibility", buildJsonObject { put("employee_id", employeeId); put("kind", "merchant"); put("filter_key", "status:$s"); put("visible", true) }) }) {
                            blocked = blocked - s
                        }
                    }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, height = 40.dp, busy = action.busy)
                }
            }
        }
        action.error?.let { item { ErrorBanner(t.error(it)) } }
        when (tab) {
            "list" -> {
                if (business.isEmpty()) item { EmptyState(t.pick("لا يوجد تجار ظاهرون لهذا الموظف", "No merchants visible to this employee"), icon = AppIcons.Store) }
                items(business.size, key = { business[it].str("id") }) { i ->
                    val b = business[i]
                    AppCard(padding = PaddingValues(0.dp), onClick = { nav.open(Page.MERCHANT, b.str("id")) }) {
                        ListRow(b.str("name"), subtitle = t.pick("المالك: ", "Owner: ") + repo.name(b.str("owner_id")),
                            trailing = { Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) { StatusPill(b.str("status"), t.label(b.str("status"))); VisibilityMenu(b) } })
                    }
                }
            }
            "add" -> {
                val all = allMerchants.filter { it.str("kind") == "merchant" && !it.bool("archived") && merchantEmployee(it) != employeeId &&
                    (q.isBlank() || it.str("name").contains(q.trim(), true)) }.sortedBy { it.str("name") }
                item { Field(q, { q = it }, t("Search")) }
                item {
                    Btn(t.pick("عرض ${number(picked.size, ar)} لـ $name", "Show ${picked.size} to $name"), {
                        val statuses = rowsSnapshot(repo, picked).map { it.str("status") }.distinct().filter { !visibility.statusVisible(it) }
                        if (statuses.isNotEmpty()) blocked = statuses
                        else run({ repo.command("set_visibility", buildJsonObject { put("ids", ids(picked.toList())); put("mode", "employee"); put("employee_id", employeeId) }) }) {
                            picked.clear(); tab = "list"; toast(t.pick("تم الحفظ", "Saved"))
                        }
                    }, Modifier.fillMaxWidth(), enabled = picked.isNotEmpty(), busy = action.busy, height = 44.dp)
                }
                items(all.size, key = { "add-" + all[it].str("id") }) { i ->
                    val b = all[i]
                    val id = b.str("id")
                    AppCard(padding = PaddingValues(0.dp), onClick = { if (id in picked) picked.remove(id) else picked.add(id) }) {
                        ListRow(b.str("name"), subtitle = t.label(b.str("status")) + " · " + repo.name(merchantEmployee(b) ?: b.str("owner_id")),
                            leading = { Checkbox(id in picked, { if (it) picked.add(id) else picked.remove(id) }, colors = CheckboxDefaults.colors(checkedColor = pal.brandAction)) })
                    }
                }
            }
            "settings" -> {
                val kind = settingsKind
                item { ChipRow(KINDS.map { it to kindTitle(it) }, kind, { settingsKind = it }) }
                item { Notice(t.pick("اختر الفلاتر التي يراها $name.", "Choose which filters $name sees.")) }
                val options = BusinessVisibility(kind, employeeId, rules, emptyList()).let { global ->
                    global.statuses().map { Triple("status:$it", t.label(it), global.statusVisible(it)) } +
                        filters.filter { it.str("kind") == kind }.sortedBy { it.num("position") }.map { Triple("filter:${it.str("id")}", it.str("name"), global.filterVisible(it)) }
                }
                items(options.size, key = { options[it].first }) { i ->
                    val (key, label, global) = options[i]
                    val override = overrides.firstOrNull { it.str("employee_id") == employeeId && it.str("kind") == kind && it.str("filter_key") == key }
                    val value = override?.let { if (it.bool("visible")) "true" else "false" } ?: ""
                    AppCard {
                        T(label, weight = FontWeight.Bold)
                        T(if (global) t.pick("ظاهر افتراضيًا", "Shown by default") else t.pick("مخفي افتراضيًا", "Hidden by default"), size = 12.sp, color = pal.textMuted)
                        ChipRow(listOf("" to t.pick("الافتراضي", "Default"), "true" to t.pick("إظهار", "Show"), "false" to t.pick("إخفاء", "Hide")), value, { v ->
                            run({ repo.command("set_employee_filter_visibility", buildJsonObject {
                                put("employee_id", employeeId); put("kind", kind); put("filter_key", key)
                                if (v.isEmpty()) put("visible", JsonNull) else put("visible", v == "true")
                            }) }, null)
                        })
                    }
                }
            }
            "day" -> item { EmployeeDayWork(employeeId) }
        }
    }
}

private fun rowsSnapshot(repo: com.etsawaa.mail.staff.StaffRepository, ids: List<String>): List<JsonObject> =
    repo.tables.value["business_records"]?.rows.orEmpty().filter { it.str("id") in ids }

/** Merchants this employee worked on during a day (status changes and comments), even if later moved. */
@Composable
private fun EmployeeDayWork(employeeId: String) {
    val t = tr()
    val ar = t.arabic
    val nav = LocalNav.current
    var dayText by rememberSaveable { mutableStateOf(today().toString()) }
    val changes = rows("business_status_changes").rows.filter { it.str("actor_id") == employeeId && localDay(it.str("created_at"))?.toString() == dayText }
    val comments = rows("business_comments").rows.filter { it.str("author_id") == employeeId && localDay(it.str("created_at"))?.toString() == dayText }
    val business = rows("business_records").rows.associateBy { it.str("id") }
    val ids = (changes.map { it.str("business_id") } + comments.map { it.str("business_id") }).distinct()
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        DayBar(LocalDate.parse(dayText)) { dayText = it.toString() }
        T(t.pick("عمل على ${number(ids.size, ar)} تاجر", "Worked on ${ids.size} merchants"), weight = FontWeight.Bold)
        if (ids.isEmpty()) EmptyState(t.pick("لا يوجد عمل في هذا اليوم", "No work on this day"), icon = AppIcons.Calendar)
        ids.forEach { id ->
            val b = business[id]
            val moved = changes.filter { it.str("business_id") == id }.lastOrNull()
            AppCard(padding = PaddingValues(0.dp), onClick = { nav.open(Page.MERCHANT, id) }) {
                ListRow(b?.str("name") ?: "—",
                    subtitle = moved?.let { t.label(it.str("from_status")) + " ← " + t.label(it.str("to_status")) } ?: t.pick("تعليق", "Comment"),
                    trailing = { b?.let { StatusPill(it.str("status"), t.label(it.str("status"))) } })
            }
        }
    }
}

// ---------------------------------------------------------------- day lists

@Composable
private fun DayLists(start: String) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    var dayText by rememberSaveable { mutableStateOf(start.ifBlank { today().toString() }) }
    val staff = workspaceStaff()
    val items = rows("daily_list_items").rows.filter { it.str("day") == dayText }
    val business = rows("business_records").rows.associateBy { it.str("id") }
    val (action, run) = rememberAction()
    var clearing by remember { mutableStateOf<String?>(null) }
    val past = LocalDate.parse(dayText) < today()
    PageFrame(t.pick("قوائم الأيام", "Day lists"), t.pick("${number(items.size, ar)} تاجر في القوائم", "${items.size} merchants listed"), onRefresh = { repo.refreshAll() }) {
        item { DayBar(LocalDate.parse(dayText)) { dayText = it.toString() } }
        item { Notice(t.pick("لإضافة تجار لقائمة يوم: حددهم في مساحة المبيعات ثم «إضافة لقائمة يوم».", "To add merchants to a day's list, select them in the sales workspace, then “Add to a day's list”.")) }
        action.error?.let { item { ErrorBanner(t.error(it)) } }
        staff.forEach { p ->
            val pid = p.str("id")
            val own = items.filter { it.str("employee_id") == pid }
            if (own.isEmpty()) return@forEach
            item(key = "head-$pid") {
                SectionTitle(p.str("full_name") + " · " + number(own.size, ar), action = if (past) null else t.pick("مسح القائمة", "Clear list"), onAction = { clearing = pid })
            }
            items(own.size, key = { own[it].str("id") }) { i ->
                val item = own[i]
                val b = business[item.str("business_id")]
                AppCard(padding = PaddingValues(0.dp), onClick = { nav.open(Page.MERCHANT, item.str("business_id")) }) {
                    ListRow(b?.str("name") ?: "—", subtitle = b?.let { t.label(it.str("status")) },
                        trailing = {
                            if (!past) TextButton(onClick = { run({ repo.command("remove_list_item", buildJsonObject { put("id", item.str("id")) }) }, null) }) {
                                Icon(AppIcons.Trash, t.pick("إزالة", "Remove"), Modifier.size(16.dp), tint = pal.statusDanger)
                            }
                        })
                }
            }
        }
        if (items.isEmpty()) item { EmptyState(t.pick("لا توجد قوائم لهذا اليوم", "No lists for this day"), icon = AppIcons.Calendar) }
    }
    clearing?.let { pid ->
        ConfirmBox(t.pick("مسح القائمة", "Clear list"), t.pick("ستُحذف قائمة ${repo.name(pid)} لهذا اليوم.", "${repo.name(pid)}'s list for this day will be removed."),
            t.pick("مسح", "Clear"), { run({ repo.command("clear_list", buildJsonObject { put("employee_id", pid); put("day", dayText) }) }, null) }, { clearing = null })
    }
}

// ---------------------------------------------------------------- my activity

@Composable
private fun WorkspaceActivity() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val me = profile()?.str("id")
    var dayText by rememberSaveable { mutableStateOf(today().toString()) }
    var filter by rememberSaveable { mutableStateOf("") }
    val titles = linkedMapOf(
        "merchant_hidden" to t.pick("تجار أُخفوا", "Merchants hidden"),
        "merchant_shown" to t.pick("تجار عُرضوا لموظفين", "Merchants shown to employees"),
        "merchant_returned" to t.pick("تجار أُرجعوا للمالك", "Merchants returned to owners"),
        "filter_created" to t.pick("فلاتر أُنشئت", "Filters created"),
        "filter_changed" to t.pick("فلاتر عُدلت", "Filters changed"),
        "filter_deleted" to t.pick("فلاتر حُذفت", "Filters deleted"),
    )
    val logs = rows("workspace_actions")
    val all = logs.rows.filter { it.str("actor_id") == me && localDay(it.str("created_at"))?.toString() == dayText }.sortedByDescending { it.str("created_at") }
    val shown = all.filter { filter.isEmpty() || it.str("action") == filter }
    PageFrame(t.pick("نشاطي", "My activity"), t.pick("تغييرات الظهور والفلاتر حسب اليوم", "Visibility and filter changes by day"), onRefresh = { repo.refreshAll() }) {
        item { DayBar(LocalDate.parse(dayText)) { dayText = it.toString(); filter = "" } }
        item {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                titles.forEach { (key, title) ->
                    AppCard(Modifier.widthIn(min = 96.dp, max = 150.dp), padding = PaddingValues(8.dp), color = if (filter == key) pal.brandSoft else pal.surfaceCard,
                        onClick = { filter = if (filter == key) "" else key }) {
                        T(number(all.count { it.str("action") == key }, ar), size = 18.sp, weight = FontWeight.Bold)
                        T(title, size = 11.sp, color = pal.textMuted, maxLines = 2)
                    }
                }
            }
        }
        if (logs.loading && logs.rows.isEmpty()) item { Loading() }
        else if (shown.isEmpty()) item { EmptyState(t.pick("لا يوجد نشاط في هذا اليوم", "No activity on this day"), icon = AppIcons.History) }
        items(shown.size, key = { shown[it].str("id") }) { i ->
            val row = shown[i]
            val subject = row.str("subject").let { s -> if (s.startsWith("status:") && row.strOrNull("filter_id") == null) t.label(s.removePrefix("status:")) else s }
            AppCard(padding = PaddingValues(0.dp), onClick = row.strOrNull("business_id")?.let { id -> { nav.open(Page.MERCHANT, id) } }) {
                ListRow(subject.ifBlank { "—" }, subtitle = listOfNotNull(titles[row.str("action")] ?: row.str("action"),
                    row.strOrNull("employee_id")?.let { repo.name(it) }, time(row.str("created_at"), ar)).joinToString(" · "))
            }
        }
    }
}

// ---------------------------------------------------------------- filters

@Composable
private fun FiltersManager(initialKind: String) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    var kind by rememberSaveable { mutableStateOf(initialKind.ifBlank { "merchant" }) }
    val rules = rows("status_filter_visibility").rows
    val filters = rows("admin_filters").rows.filter { it.str("kind") == kind }.sortedBy { it.num("position") }
    val members = rows("admin_filter_members").rows.groupBy { it.str("filter_id") }
    val comments = rows("business_comments").rows.groupBy { it.str("business_id") }
    val records = rows("business_records").rows.filter { it.str("kind") == kind && !it.bool("archived") }
    val builtIns = BusinessVisibility(kind, null, rules, emptyList()).statuses()
    val staffNames = workspaceStaff().associate { it.str("id") to it.str("full_name") }
    val (action, run) = rememberAction()
    var deleting by remember { mutableStateOf<JsonObject?>(null) }
    fun audienceText(audience: String, employees: List<String>) = when (audience) {
        "all" -> t.pick("كل الموظفين", "All employees")
        "some" -> t.pick("موظفون محددون", "Specific employees") + ": " + employees.mapNotNull { staffNames[it] }.joinToString(if (ar) "، " else ", ")
        else -> t.pick("المديرون فقط", "Admins only")
    }
    PageFrame(t.pick("إدارة الفلاتر", "Manage filters"), t.pick("من يرى كل فلتر ومن يستخدمه عند الحفظ", "Who sees each filter and can use it when saving"), onRefresh = { repo.refreshAll() },
        floating = { m -> Btn(t.pick("فلتر جديد", "New filter"), { nav.open(Page.WORKSPACE, "filter:new:$kind") }, m, icon = AppIcons.Plus) }) {
        item { ChipRow(KINDS.map { it to kindTitle(it) }, kind, { kind = it }) }
        action.error?.let { item { ErrorBanner(t.error(it)) } }
        item { SectionTitle(t.pick("فلاتر الحالات الأساسية", "Built-in status filters")) }
        items(builtIns.size, key = { "s-" + builtIns[it] }) { index ->
            val s = builtIns[index]
            val rule = rules.firstOrNull { it.str("kind") == kind && it.str("status") == s }
            val audience = if (rule?.str("visible") != "false") "all" else if (rule.strings("employee_ids").isNotEmpty()) "some" else "admin"
            FilterRow(t.label(s), records.count { it.str("status") == s }, audienceText(audience, rule?.strings("employee_ids").orEmpty()), rule?.str("usable") != "false",
                onUsable = { u -> run({ repo.command("set_status_filter_visibility", buildJsonObject { put("kind", kind); put("status", s); put("usable", u) }) }, null) },
                onEdit = { nav.open(Page.WORKSPACE, "filter:status:$kind:$s") },
                onMove = { dir ->
                    val list = builtIns.toMutableList(); val other = index + dir
                    if (other in list.indices) { list[index] = list[other].also { list[other] = list[index] }
                        run({ repo.command("reorder_status_filters", buildJsonObject { put("kind", kind); put("statuses", ids(list)) }) }, null) }
                }, first = index == 0, last = index == builtIns.lastIndex, busy = action.busy)
        }
        item { SectionTitle(t.pick("الفلاتر المخصصة", "Custom filters")) }
        if (filters.isEmpty()) item { EmptyState(t.pick("لا توجد فلاتر مخصصة بعد", "No custom filters yet"), icon = AppIcons.Filter) }
        items(filters.size, key = { "f-" + filters[it].str("id") }) { index ->
            val f = filters[index]
            val count = records.count { matchesBusinessFilter(it, f, members[f.str("id")].orEmpty().mapTo(hashSetOf()) { m -> m.str("business_id") }, comments[it.str("id")]?.maxOfOrNull { c -> c.str("created_at") }) }
            FilterRow(f.str("name"), count, audienceText(f.str("audience"), f.strings("employee_ids")), f.str("usable") != "false",
                onUsable = { u -> run({ repo.command("save_admin_filter", JsonObject(f + ("usable" to JsonPrimitive(u)))) }, null) },
                onEdit = { nav.open(Page.WORKSPACE, "filter:${f.str("id")}") },
                onMove = { dir ->
                    val list = filters.map { it.str("id") }.toMutableList(); val other = index + dir
                    if (other in list.indices) { list[index] = list[other].also { list[other] = list[index] }
                        run({ repo.command("reorder_admin_filters", buildJsonObject { put("ids", ids(list)) }) }, null) }
                }, onDelete = { deleting = f }, first = index == 0, last = index == filters.lastIndex, busy = action.busy)
        }
    }
    deleting?.let { f ->
        ConfirmBox(t.pick("حذف الفلتر", "Delete filter"), t.pick("حذف الفلتر ${f.str("name")}؟", "Delete the filter ${f.str("name")}?"), t.pick("حذف", "Delete"),
            { run({ repo.command("delete_admin_filter", buildJsonObject { put("id", f.str("id")) }) }, null) }, { deleting = null })
    }
}

@Composable
private fun FilterRow(name: String, count: Int, audience: String, usable: Boolean, onUsable: (Boolean) -> Unit, onEdit: () -> Unit,
                      onMove: (Int) -> Unit, first: Boolean, last: Boolean, busy: Boolean, onDelete: (() -> Unit)? = null) {
    val t = tr()
    val ar = t.arabic
    AppCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                T(name, weight = FontWeight.Bold)
                T(t.pick("${number(count, ar)} سجل · ظاهر لـ: $audience", "$count records · Visible to: $audience"), size = 12.sp, color = pal.textMuted)
            }
            TextButton(onClick = { onMove(-1) }, enabled = !busy && !first) { T("↑", weight = FontWeight.Bold) }
            TextButton(onClick = { onMove(1) }, enabled = !busy && !last) { T("↓", weight = FontWeight.Bold) }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f)) { Check(t.pick("يستخدمه الموظفون", "Usable by employees"), usable) { if (!busy) onUsable(it) } }
            TextButton(onClick = onEdit) { Icon(AppIcons.Edit, null, Modifier.size(16.dp), tint = pal.brandAction); T(" " + t.pick("تعديل", "Edit"), color = pal.brandAction) }
            if (onDelete != null) TextButton(onClick = onDelete, enabled = !busy) { Icon(AppIcons.Trash, t.pick("حذف", "Delete"), Modifier.size(16.dp), tint = pal.statusDanger) }
        }
    }
}

private val CONDITION_OPS = mapOf(
    "status" to listOf("eq", "neq", "in"), "owner" to listOf("eq", "neq", "in"), "visible_to" to listOf("eq"),
    "added_by" to listOf("eq", "in"), "source" to listOf("eq", "neq", "in"), "category" to listOf("eq", "neq", "in"),
    "governorate" to listOf("eq", "neq", "in"), "last_contact" to listOf("none", "older_than_days"),
)

private data class Condition(val field: String, val op: String, val value: List<String>)

/** arg: "<id>", "new:<kind>" or "status:<kind>:<status>". */
@Composable
private fun FilterEditor(arg: String) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val toast = LocalToast.current
    val filtersState = rows("admin_filters")
    val rules = rows("status_filter_visibility").rows
    val membersAll = rows("admin_filter_members").rows
    val staff = workspaceStaff()
    val parts = arg.split(":")
    val statusMode = parts[0] == "status"
    val existing = if (!statusMode && parts[0] != "new") filtersState.rows.firstOrNull { it.str("id") == arg } else null
    if (!statusMode && parts[0] != "new" && existing == null) {
        PageFrame(t.pick("فلتر", "Filter")) { item { if (filtersState.loading) Loading() else EmptyState(t.pick("الفلتر غير موجود", "Filter not found")) } }
        return
    }
    val kind = when { statusMode -> parts[1]; parts[0] == "new" -> parts.getOrElse(1) { "merchant" }; else -> existing!!.str("kind") }
    val status = if (statusMode) parts[2] else null
    val rule = status?.let { s -> rules.firstOrNull { it.str("kind") == kind && it.str("status") == s } }
    var name by rememberSaveable(arg) { mutableStateOf(existing?.str("name").orEmpty()) }
    val conditions = remember(arg) {
        mutableStateListOf<Condition>().apply {
            (existing?.get("conditions") as? JsonArray)?.mapNotNull { it as? JsonObject }?.forEach { c ->
                val raw = c["value"]
                add(Condition(c.str("field"), c.str("op"), if (raw is JsonArray) c.strings("value") else listOfNotNull(c.strOrNull("value"))))
            }
        }
    }
    var audience by rememberSaveable(arg) {
        mutableStateOf(existing?.str("audience") ?: if (status != null) { if (rule?.str("visible") != "false") "all" else if (rule.strings("employee_ids").isNotEmpty()) "some" else "admin" } else "admin")
    }
    val employees = remember(arg) { mutableStateListOf<String>().apply { addAll(existing?.strings("employee_ids") ?: rule?.strings("employee_ids").orEmpty()) } }
    var usable by rememberSaveable(arg) { mutableStateOf((existing ?: rule)?.str("usable") != "false") }
    val picked = remember(arg) { mutableStateListOf<String>().apply { addAll(membersAll.filter { it.str("filter_id") == existing?.str("id") && it.bool("hand_picked") }.map { it.str("business_id") }) } }
    var picking by remember { mutableStateOf(false) }
    var q by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf("") }
    val (action, run) = rememberAction()
    val records = rows("business_records").rows.filter { it.str("kind") == kind && !it.bool("archived") }
    val title = status?.let { t.label(it) } ?: if (existing != null) t.pick("تعديل الفلتر", "Edit filter") else t.pick("فلتر جديد", "New filter")
    fun optionsFor(field: String): List<Pair<String, String>> = when (field) {
        "owner" -> staff.map { it.str("id") to it.str("full_name") }
        "visible_to" -> listOf("owner" to t.pick("ظاهر للمالك", "Shown to the owner"), "hidden" to t.pick("مخفي عن الموظفين", "Hidden from employees")) + staff.map { it.str("id") to it.str("full_name") }
        "status" -> (if (kind == "merchant") MERCHANT_STATUSES else SUPPLIER_STATUSES).map { it to t.label(it) }
        "governorate" -> GOVERNORATES.map { it to t(it) }
        else -> records.mapNotNull { it.strOrNull(if (field == "added_by") "added_by_name" else field) }.distinct().sorted().map { it to it }
    }
    val fieldNames = linkedMapOf("status" to t("Status"), "owner" to t.pick("المالك", "Owner"), "visible_to" to t.pick("ظاهر لـ", "Visible to"),
        "added_by" to t.pick("أضافه", "Added by"), "source" to t.pick("المصدر", "Source"), "category" to t.pick("الفئة", "Category"),
        "governorate" to t("Governorate"), "last_contact" to t.pick("آخر تواصل", "Last contact"))
    val opNames = mapOf("eq" to t.pick("يساوي", "equals"), "neq" to t.pick("لا يساوي", "not equals"), "in" to t.pick("واحد من", "one of"),
        "none" to t.pick("لا يوجد تواصل", "no contact"), "older_than_days" to t.pick("أقدم من (أيام)", "older than (days)"))

    PageFrame(title, kindTitle(kind)) {
        if (status == null) {
            item { Field(name, { if (it.length <= 60) name = it }, t.pick("اسم الفلتر", "Filter name")) }
            item { SectionTitle(t.pick("الشروط (اختياري)", "Conditions (optional)"), action = t.pick("إضافة شرط", "Add condition"), onAction = { conditions.add(Condition("status", "eq", emptyList())) }) }
            if (conditions.isEmpty()) item { Notice(t.pick("استخدم الشروط لإدراج السجلات المطابقة تلقائيًا.", "Use conditions to include matching records automatically.")) }
            items(conditions.size, key = { "c$it" }) { i ->
                val c = conditions[i]
                AppCard {
                    Select(t.pick("الحقل", "Field"), c.field, fieldNames.toList()) { conditions[i] = Condition(it, CONDITION_OPS.getValue(it).first(), emptyList()) }
                    Select(t.pick("الشرط", "Operator"), c.op, CONDITION_OPS.getValue(c.field).map { it to (opNames[it] ?: it) }) { conditions[i] = c.copy(op = it, value = emptyList()) }
                    when (c.op) {
                        "older_than_days" -> Field(c.value.firstOrNull().orEmpty(), { v -> conditions[i] = c.copy(value = listOf(v.filter(Char::isDigit).take(4))) }, t.pick("عدد الأيام", "Days"), keyboard = androidx.compose.ui.text.input.KeyboardType.Number)
                        "in" -> optionsFor(c.field).forEach { (value, label) ->
                            Check(label, value in c.value) { on -> conditions[i] = c.copy(value = if (on) c.value + value else c.value - value) }
                        }
                        "none" -> Unit
                        else -> Select(t.pick("القيمة", "Value"), c.value.firstOrNull().orEmpty(), optionsFor(c.field)) { conditions[i] = c.copy(value = listOf(it)) }
                    }
                    Btn(t.pick("إزالة الشرط", "Remove condition"), { conditions.removeAt(i) }, kind = BtnKind.Outline, icon = AppIcons.Trash, height = 38.dp)
                }
            }
            if (kind == "merchant") {
                item { SectionTitle(t.pick("تجار مختارون يدويًا: ${number(picked.size, ar)}", "Hand-picked merchants: ${picked.size}"), action = if (picking) t.pick("تم", "Done") else t.pick("اختيار تجار", "Choose merchants"), onAction = { picking = !picking }) }
                val pendingHidden = records.count { it.str("id") in picked && !it.bool("hidden") }
                if (pendingHidden > 0) item { Notice(t.pick("سيُخفى ${number(pendingHidden, ar)} تاجرًا عن الموظفين. تبقى الملكية كما هي.", "$pendingHidden merchants will be hidden from employees. Ownership stays the same."), warning = true, icon = AppIcons.EyeOff) }
                if (picking) {
                    item { Field(q, { q = it }, t("Search")) }
                    val list = records.filter { q.isBlank() || it.str("name").contains(q.trim(), true) }.sortedBy { it.str("name") }
                    items(list.size, key = { "p-" + list[it].str("id") }) { i ->
                        val b = list[i]; val id = b.str("id")
                        AppCard(padding = PaddingValues(0.dp), onClick = { if (id in picked) picked.remove(id) else picked.add(id) }) {
                            ListRow(b.str("name"), subtitle = t.label(b.str("status")),
                                leading = { Checkbox(id in picked, { if (it) picked.add(id) else picked.remove(id) }, colors = CheckboxDefaults.colors(checkedColor = pal.brandAction)) })
                        }
                    }
                } else {
                    val list = records.filter { it.str("id") in picked }
                    items(list.size, key = { "x-" + list[it].str("id") }) { i ->
                        val b = list[i]
                        AppCard(padding = PaddingValues(0.dp)) {
                            ListRow(b.str("name"), trailing = { TextButton(onClick = { picked.remove(b.str("id")) }) { Icon(AppIcons.Close, t.pick("إزالة", "Remove"), Modifier.size(16.dp), tint = pal.textMuted) } })
                        }
                    }
                }
            }
        }
        item {
            AppCard {
                SectionTitle(t.pick("وصول الموظفين", "Employee access"))
                Select(t.pick("من يرى هذا الفلتر؟", "Who sees this filter?"), audience, listOf("all" to t.pick("كل الموظفين", "All employees"), "some" to t.pick("موظفون محددون", "Specific employees"), "admin" to t.pick("المديرون فقط", "Admins only"))) { audience = it }
                if (audience == "some") staff.forEach { p ->
                    val pid = p.str("id")
                    Check(p.str("full_name"), pid in employees) { if (it) employees.add(pid) else employees.remove(pid) }
                }
                Check(t.pick("يستخدمه الموظفون", "Usable by employees"), usable) { usable = it }
            }
        }
        if (problem.isNotEmpty()) item { ErrorBanner(problem) }
        action.error?.let { item { ErrorBanner(t.error(it)) } }
        item {
            Btn(t.pick("حفظ", "Save"), {
                problem = when {
                    status == null && name.trim().length !in 2..60 -> t.pick("اكتب اسمًا من 2 إلى 60 حرفًا.", "Write a name of 2 to 60 characters.")
                    conditions.any { it.op != "none" && it.value.none { v -> v.isNotBlank() } } -> t.pick("اختر قيمة لكل شرط.", "Choose a value for each condition.")
                    audience == "some" && employees.isEmpty() -> t.pick("اختر موظفًا واحدًا على الأقل.", "Choose at least one employee.")
                    else -> ""
                }
                if (problem.isEmpty()) run({
                    val chosen = if (audience == "some") employees.toList() else emptyList()
                    if (status != null) repo.command("set_status_filter_visibility", buildJsonObject {
                        put("kind", kind); put("status", status); put("usable", usable); put("visible", audience == "all"); put("employee_ids", ids(chosen))
                    }) else repo.command("save_admin_filter", buildJsonObject {
                        existing?.let { put("id", it.str("id")) }
                        put("kind", kind); put("name", name.trim()); put("audience", audience); put("usable", usable); put("employee_ids", ids(chosen))
                        put("conditions", buildJsonArray {
                            conditions.forEach { c -> add(buildJsonObject {
                                put("field", c.field); put("op", c.op)
                                when (c.op) { "in" -> put("value", ids(c.value)); "none" -> put("value", ""); else -> put("value", c.value.firstOrNull().orEmpty()) }
                            }) }
                        })
                        put("member_ids", ids(if (kind == "merchant") picked.toList() else emptyList()))
                    })
                }) { toast(t.pick("تم الحفظ", "Saved")); nav.back() }
            }, Modifier.fillMaxWidth(), busy = action.busy)
        }
    }
}

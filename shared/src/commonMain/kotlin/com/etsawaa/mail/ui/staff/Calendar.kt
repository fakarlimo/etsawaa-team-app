package com.etsawaa.mail.ui.staff

import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.staff.error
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
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.Notice
import com.etsawaa.mail.ui.kit.RoundIcon
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.StatusPill
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import com.etsawaa.mail.ui.kit.*
import com.etsawaa.mail.ui.theme.CairoFontFamily
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/** arg: null (list), "new", "new:<businessId>", "outcome:<appointmentId>", "<appointmentId>". */
@Composable
fun CalendarScreen(arg: String?) {
    when {
        arg == "new" -> BookForm(null)
        arg?.startsWith("new:") == true -> BookForm(arg.removePrefix("new:"))
        arg?.startsWith("book:") == true -> BookForm(null, runCatching { LocalDate.parse(arg.removePrefix("book:")) }.getOrNull())
        arg?.startsWith("day:") == true -> CalendarList(runCatching { LocalDate.parse(arg.removePrefix("day:")) }.getOrElse { today() })
        arg?.startsWith("outcome:") == true -> OutcomeForm(arg.removePrefix("outcome:"))
        arg != null -> AppointmentDetail(arg)
        else -> CalendarList()
    }
}

@Composable
private fun CalendarList(initialDay: LocalDate = today()) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val me = profile()
    val admin = Roles.isAdmin(me?.str("role"))
    val state = rows("appointments")
    val business = rows("business_records").rows
    directory()
    var selected by rememberSaveable(initialDay) { mutableStateOf(initialDay.toString()) }
    val chosen = LocalDate.parse(selected)
    val weekStart = chosen.minusDays((chosen.dayOfWeek.isoDayNumber + 1) % 7)
    var kind by rememberSaveable { mutableStateOf("all") }
    val resolved = rows("appointment_outcomes").rows.mapTo(hashSetOf()) { it.str("appointment_id") }
    val now = androidx.compose.runtime.produceState(Clock.System.now()) {
        while (true) { kotlinx.coroutines.delay(30_000); value = Clock.System.now() }
    }.value
    val visible = state.rows.filter { it.str("employee_id") == me?.str("id") || admin }.mapNotNull { appointment ->
        runCatching { Instant.parse(appointment.str("starts_at")) }.getOrNull()?.let { appointment to it }
    }.sortedBy { it.second }
    val byDay = visible.groupBy { (_, instant) -> instant.toLocalDateTime(CAIRO).date }
    val list = byDay[chosen].orEmpty().filter { (a, _) -> kind == "all" || a.str("kind") == kind }
    val overdue = visible.filter { (a, start) -> start < now && a.str("status") == "scheduled" && a.str("id") !in resolved }
    PageFrame(
        t.pick("المواعيد", "Appointments"), onRefresh = { repo.refreshAll() },
        floating = { m -> Btn(t("Book appointment"), { nav.open(Page.CALENDAR, "book:$chosen") }, m, icon = AppIcons.Plus) },
        hero = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                RoundIcon(AppIcons.Back, t.pick("الأسبوع السابق", "Previous week"), { selected = chosen.minusDays(7).toString() })
                T(formatLocalDateTime(chosen.atTime(0, 0), "MMMM yyyy", ar), Modifier.weight(1f), size = 17.sp, weight = FontWeight.ExtraBold, color = pal.heroText, align = androidx.compose.ui.text.style.TextAlign.Center)
                T(t.pick("اليوم", "Today"), Modifier.clip(RoundedCornerShape(14.dp)).background(pal.heroChip).clickable { selected = today().toString() }.padding(horizontal = 14.dp, vertical = 11.dp), size = 13.5.sp, weight = FontWeight.Bold, color = pal.heroText)
                RoundIcon(AppIcons.Chevron, t.pick("الأسبوع التالي", "Next week"), { selected = chosen.plusDays(7).toString() })
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                repeat(7) { index ->
                    val date = weekStart.plusDays(index)
                    val active = date == chosen
                    Column(
                        Modifier.weight(1f).heightIn(min = 64.dp).clip(RoundedCornerShape(16.dp))
                            .background(if (active) androidx.compose.ui.graphics.Color.White else pal.heroChip).clickable { selected = date.toString() }.padding(vertical = 6.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(2.dp),
                    ) {
                        val weekday = formatLocalDateTime(date.atTime(0, 0), if (ar) "EEEEE" else "EEE", ar)
                        T(weekday, size = 11.sp, color = if (active) pal.onAccent else pal.heroMuted, maxLines = 1)
                        T(date.dayOfMonth.toString(), size = 17.sp, weight = FontWeight.ExtraBold, color = if (active) pal.onAccent else pal.heroText)
                        Box(Modifier.size(5.dp).clip(RoundedCornerShape(99.dp)).background(if (date in byDay) (if (active) pal.onAccent else androidx.compose.ui.graphics.Color.White) else androidx.compose.ui.graphics.Color.Transparent))
                    }
                }
            }
        },
    ) {
        overdue.firstOrNull()?.let { (a, _) ->
            item {
                val b = business.firstOrNull { it.str("id") == a.str("business_id") }
                AppCard(color = pal.statusDangerSoft, onClick = { nav.open(Page.CALENDAR, "outcome:${a.str("id")}") }) {
                    T(t.pick("${overdue.size} موعد بانتظار تسجيل النتيجة", "${overdue.size} appointments need an outcome"),
                        color = pal.statusDanger, weight = FontWeight.Bold)
                    T(listOfNotNull(b?.str("name"), dateTime(a.str("starts_at"), ar)).joinToString(" · "), size = 12.sp)
                }
            }
        }
        item { ChipRow(listOf("all" to t("All"), "call" to t("Call"), "meeting" to t("Meeting")), kind, { kind = it }) }
        item { SectionTitle(day(chosen.toString(), ar)) }
        state.error?.let { item { ErrorBanner(t.error(it), onRetry = { repo.ensure("appointments", true) }, retryLabel = t("Retry")) } }
        if (state.loading && state.rows.isEmpty()) item { Loading() }
        else if (list.isEmpty()) item { EmptyState(t.pick("لا توجد مواعيد في هذا اليوم", "No appointments on this day"), icon = AppIcons.Calendar) }
        list.forEachIndexed { i, (a, _) ->
            item(key = a.str("id")) {
                val b = business.firstOrNull { it.str("id") == a.str("business_id") }
                val tone = statusTone(a.str("status"))
                TimelineRow(
                    time = time(a.str("starts_at"), ar),
                    title = b?.str("name") ?: t.label(a.str("kind")),
                    subtitle = "${t.label(a.str("kind"))} · ${a.str("duration_minutes")} ${t.pick("دقيقة", "min")} · ${repo.name(a.str("employee_id"))}",
                    dot = tone?.first ?: pal.brandAction,
                    last = i == list.size - 1,
                    onClick = { nav.open(Page.CALENDAR, a.str("id")) },
                    trailing = { StatusPill(a.str("status"), t.label(a.str("status"))) },
                )
            }
        }
    }
}

@Composable
fun AppointmentCard(a: JsonObject, b: JsonObject?) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    AppCard(onClick = { nav.open(Page.CALENDAR, a.str("id")) }) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Column(Modifier.width(64.dp).clip(RoundedCornerShape(16.dp)).background(pal.brandSoft).padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                T(time(a.str("starts_at"), ar), size = 13.sp, weight = FontWeight.Bold, color = pal.brandActionText, maxLines = 1)
                T("${a.str("duration_minutes")} ${t.pick("د", "min")}", size = 10.sp, color = pal.brandActionText)
            }
            Column(Modifier.weight(1f)) {
                T(b?.str("name") ?: t.label(a.str("kind")), size = 15.sp, weight = FontWeight.Bold, maxLines = 1)
                T("${t.label(a.str("kind"))} · ${repo.name(a.str("employee_id"))}", size = 12.5.sp, color = pal.textMuted, maxLines = 1)
            }
            StatusPill(a.str("status"), t.label(a.str("status")))
        }
    }
}

@Composable
private fun AppointmentDetail(id: String) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val a = rows("appointments").rows.firstOrNull { it.str("id") == id }
    val b = rows("business_records").rows.firstOrNull { it.str("id") == a?.str("business_id") }
    val outcome = rows("appointment_outcomes").rows.firstOrNull { it.str("appointment_id") == id }
    val (act, run) = rememberAction()
    PageFrame(b?.str("name") ?: t("Appointments")) {
        if (a == null) { item { Loading() }; return@PageFrame }
        item {
            AppCard {
                Info(t("Type"), t.label(a.str("kind")))
                Info(t("Date and time"), dateTime(a.str("starts_at"), ar))
                Info(t("Duration (minutes)"), a.str("duration_minutes"))
                Info(t("Employee"), repo.name(a.str("employee_id")))
                Info(t("Status"), t.label(a.str("status")))
                Info(t("Notes"), a.str("notes"))
                a.strOrNull("meeting_url")?.let { Info(t("Meeting URL"), it) }
                outcome?.let { Info(t("Outcome"), t.label(it.str("outcome"))); Info(t("Notes"), it.str("notes")) }
            }
        }
        if (b != null) item { Btn(t.pick("فتح صفحة التاجر", "Open merchant"), { nav.open(Page.MERCHANT, b.str("id")) }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, icon = AppIcons.Store) }
        if (a.str("status") == "scheduled") {
            item { Btn(t("Record outcome"), { nav.open(Page.CALENDAR, "outcome:$id") }, Modifier.fillMaxWidth(), icon = AppIcons.Check) }
            item {
                Btn(t("Cancel appointment"), { run({ repo.command("cancel_appointment", buildJsonObject { put("id", id) }) }) { nav.back() } },
                    Modifier.fillMaxWidth(), kind = BtnKind.Danger, busy = act.busy)
            }
        }
        act.error?.let { item { ErrorBanner(t.error(it)) } }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BookForm(businessId: String?, requestedDay: LocalDate? = null) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val toast = LocalToast.current
    val me = profile()
    val admin = Roles.isAdmin(me?.str("role"))
    val merchants = rows("business_records").rows.filter { it.str("kind") == "merchant" && !it.str("archived").toBoolean() && (admin || it.str("owner_id") == me?.str("id")) }.sortedBy { it.str("name") }
    var business by rememberSaveable { mutableStateOf(businessId.orEmpty()) }
    var kind by rememberSaveable { mutableStateOf("call") }
    val initialTime = remember { Clock.System.now().toLocalDateTime(CAIRO).let { now ->
        LocalDateTime(if (now.hour == 23) now.date.plusDays(1) else now.date, LocalTime((now.hour + 1) % 24, 0))
    } }
    var date by rememberSaveable { mutableStateOf((requestedDay?.takeUnless { it < today() } ?: initialTime.date).toString()) }
    var timeText by rememberSaveable { mutableStateOf(initialTime.time.toString().take(5)) }
    var duration by rememberSaveable { mutableStateOf("30") }
    var url by rememberSaveable { mutableStateOf("") }
    var notes by rememberSaveable { mutableStateOf("") }
    var pickDate by rememberSaveable { mutableStateOf(false) }
    var pickTime by rememberSaveable { mutableStateOf(false) }
    val (act, run) = rememberAction()
    PageFrame(t("Book appointment")) {
        item {
            AppCard {
                Select(t("Merchant"), business, merchants.map { it.str("id") to it.str("name") }) { business = it }
                Select(t("Type") + " *", kind, listOf("call" to t("Call"), "meeting" to t("Meeting"))) { kind = it }
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Btn(day(date, ar), { pickDate = true }, Modifier.weight(1f), kind = BtnKind.Outline, icon = AppIcons.Calendar, height = 48.dp)
                    Btn(timeText, { pickTime = true }, Modifier.weight(1f), kind = BtnKind.Outline, icon = AppIcons.Clock, height = 48.dp)
                }
                T(t("Saved dates use Cairo time."), size = 12.sp, color = pal.textMuted)
                Field(duration, { duration = it.filter { c -> c.isDigit() }.take(4) }, t("Duration (minutes)") + " *", keyboard = KeyboardType.Number)
                Field(url, { url = it }, t("Meeting URL"), keyboard = KeyboardType.Uri, ltr = true)
                Field(notes, { notes = it }, t("Notes"), singleLine = false, minLines = 2)
            }
        }
        act.error?.let { item { ErrorBanner(t.error(it)) } }
        item {
            Btn(t("Save"), {
                val local = runCatching { LocalDateTime(LocalDate.parse(date), LocalTime.parse(timeText)) }.getOrNull()
                if (local == null || local <= Clock.System.now().toLocalDateTime(CAIRO)) { act.error="INVALID_INPUT"; return@Btn }
                val iso = local.toInstant(CAIRO).toString()
                val payload = buildJsonObject {
                    if (business.isNotBlank()) put("business_id", business)
                    put("kind", kind); put("starts_at", iso); put("duration_minutes", duration.toIntOrNull() ?: 30)
                    put("meeting_url", url.trim()); put("notes", notes.trim())
                }
                run({ repo.command("schedule_appointment", payload) }) { toast(t("Saved successfully")); nav.back() }
            }, Modifier.fillMaxWidth(), busy = act.busy, enabled = business.isNotBlank() && (duration.toIntOrNull() ?: 0) in 5..1440)
        }
    }
    if (pickDate) {
        val s = rememberDatePickerState(LocalDate.parse(date).atStartOfDayIn(TimeZone.UTC).toEpochMilliseconds())
        DatePickerDialog({ pickDate = false }, confirmButton = {
            TextButton({ s.selectedDateMillis?.let { date = Instant.fromEpochMilliseconds(it).toLocalDateTime(TimeZone.UTC).date.toString() }; pickDate = false }) { T(t("Save")) }
        }, dismissButton = { TextButton({ pickDate = false }) { T(t("Cancel")) } }) { DatePicker(s) }
    }
    if (pickTime) {
        val lt = LocalTime.parse(timeText)
        val s = rememberTimePickerState(lt.hour, lt.minute, false)
        androidx.compose.ui.window.Dialog({ pickTime = false }) {
            AppCard {
                TimePicker(s)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    TextButton({ pickTime = false }) { T(t("Cancel")) }
                    TextButton({ timeText = clockText(s.hour, s.minute); pickTime = false }) { T(t("Save")) }
                }
            }
        }
    }
}

@Composable
private fun OutcomeForm(id: String) {
    val t = tr()
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val toast = LocalToast.current
    val a = rows("appointments").rows.firstOrNull { it.str("id") == id }
    val b = rows("business_records").rows.firstOrNull { it.str("id") == a?.str("business_id") }
    var outcome by rememberSaveable { mutableStateOf("") }
    var notes by rememberSaveable { mutableStateOf("") }
    var status by rememberSaveable { mutableStateOf("") }
    var comment by rememberSaveable { mutableStateOf("") }
    var store by remember(id) { mutableStateOf<StoreChoice>(StoreChoice.Unchanged) }
    var reason by rememberSaveable { mutableStateOf("") }
    val (act, run) = rememberAction()
    val contacted = outcome == "contacted"
    val changed = contacted && status.isNotBlank() && status != b?.str("status")
    val possible = selectableStatuses(b?.str("kind") ?: "merchant", repo.isAdmin, b?.strOrNull("status"))
    val requiresStore = contacted && status == "onboarded" && b?.str("kind") == "merchant"
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(outcome.isNotBlank() || notes.isNotBlank(), act.busy) {
        outcome = ""; notes = ""; status = ""; comment = ""; store = StoreChoice.Unchanged; reason = ""
    }
    PageFrame(t("Appointment outcome required"), b?.str("name")) {
        if (a == null) { item { Loading() }; return@PageFrame }
        item { Notice(t.pick("سجّل نتيجة الموعد لتتمكن من المتابعة.", "Record the appointment outcome to continue."), warning = true, icon = AppIcons.Clock) }
        item {
            AppCard {
                Select(t("Outcome") + " *", outcome, listOf("not_contacted" to t("I did not contact the merchant"), "no_answer" to t("Contacted — no answer"), "contacted" to t("Successfully contacted"))) { outcome = it }
                Field(notes, { notes = it }, t("Notes"), singleLine = false, minLines = 2)
                if (contacted && b != null) {
                    Select(t("Change status"), status, listOf("" to t.pick("دون تغيير", "Keep status")) + possible.map { it to t.label(it) }) { status = it }
                    if (changed) Field(comment, { comment = it }, t("Comment") + " *", singleLine = false, minLines = 2)
                    if (requiresStore) SiteStorePicker(b, store, { store = it }, editable = repo.isAdmin || !StoreChoice.Unchanged.hasStore(b))
                    if (status == "rejected") Field(reason, { reason = it }, t("Rejection reason") + " *", singleLine = false, minLines = 2)
                }
            }
        }
        act.error?.let { item { ErrorBanner(t.error(it)) } }
        item {
            Btn(t("Save outcome & continue"), {
                val payload = buildJsonObject {
                    put("id", id); put("outcome", outcome); put("notes", notes.trim())
                    if (contacted && status.isNotBlank()) put("status", status) else put("status", JsonNull)
                    if (changed) put("comment", comment.trim())
                    if (requiresStore) putStoreChoice(store)
                    if (contacted && status == "rejected") put("rejection_reason", reason.trim())
                }
                run({ repo.command("resolve_appointment", payload) }) {
                    outcome = ""; notes = ""
                    toast(t("Saved successfully")); nav.back()
                }
            }, Modifier.fillMaxWidth(), busy = act.busy,
                enabled = outcome.isNotBlank() && (!changed || comment.isNotBlank()) &&
                    (!requiresStore || store.hasStore(b)) && (!contacted || status != "rejected" || reason.isNotBlank()))
        }
    }
}

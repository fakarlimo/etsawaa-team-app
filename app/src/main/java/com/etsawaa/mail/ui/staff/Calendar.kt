package com.etsawaa.mail.ui.staff

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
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
import com.etsawaa.mail.ui.kit.StatusPill
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import com.etsawaa.mail.ui.theme.CairoFontFamily
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneOffset

/** arg: null (list), "new", "new:<businessId>", "outcome:<appointmentId>", "<appointmentId>". */
@Composable
fun CalendarScreen(arg: String?) {
    when {
        arg == "new" -> BookForm(null)
        arg?.startsWith("new:") == true -> BookForm(arg.removePrefix("new:"))
        arg?.startsWith("outcome:") == true -> OutcomeForm(arg.removePrefix("outcome:"))
        arg != null -> AppointmentDetail(arg)
        else -> CalendarList()
    }
}

@Composable
private fun CalendarList() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val me = profile()
    val admin = Roles.isAdmin(me?.str("role"))
    val state = rows("appointments")
    val business = rows("business_records").rows
    directory()
    var filter by rememberSaveable { mutableStateOf("upcoming") }
    var kind by rememberSaveable { mutableStateOf("all") }
    val now = java.time.Instant.now().toString()
    val list = state.rows.filter { a ->
        (admin || a.str("employee_id") == me?.str("id")) && (kind == "all" || a.str("kind") == kind) && when (filter) {
            "upcoming" -> a.str("status") == "scheduled" && a.str("starts_at") >= now
            "past" -> a.str("starts_at") < now
            else -> true
        }
    }.let { l -> if (filter == "upcoming") l.sortedBy { it.str("starts_at") } else l.sortedByDescending { it.str("starts_at") } }
    val groups = list.groupBy { localDay(it.str("starts_at")) }
    PageFrame(
        t.pick("المواعيد", "Appointments"), t("Appointments are shown in Cairo time."), onRefresh = { repo.load("appointments") },
        floating = { m -> Btn(t("Book appointment"), { nav.open(Page.CALENDAR, "new") }, m, icon = AppIcons.Plus) },
    ) {
        item { ChipRow(listOf("upcoming" to t.pick("القادمة", "Upcoming"), "past" to t.pick("السابقة", "Past"), "all" to t("All")), filter, { filter = it }) }
        item { ChipRow(listOf("all" to t("All"), "call" to t("Call"), "meeting" to t("Meeting")), kind, { kind = it }) }
        if (state.loading && state.rows.isEmpty()) item { Loading() }
        else if (list.isEmpty()) item { EmptyState(t.pick("لا توجد مواعيد", "No appointments"), icon = AppIcons.Calendar) }
        groups.forEach { (d, items) ->
            item { T(if (d == today()) t.pick("اليوم", "Today") else day(d?.toString(), ar), size = 13.sp, weight = FontWeight.Bold, color = pal.textMuted, modifier = Modifier.padding(top = 4.dp)) }
            items(items.size) { i -> AppointmentCard(items[i], business.firstOrNull { it.str("id") == items[i].str("business_id") }) }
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
            Column(Modifier.width(64.dp).clip(RoundedCornerShape(14.dp)).background(pal.brandSoft).padding(vertical = 8.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                T(time(a.str("starts_at"), ar), size = 13.sp, weight = FontWeight.Bold, color = pal.brandActionText, maxLines = 1)
                T("${a.str("duration_minutes")} ${t.pick("د", "min")}", size = 10.sp, color = pal.brandActionText)
            }
            Column(Modifier.weight(1f)) {
                T(b?.str("name") ?: t.label(a.str("kind")), size = 14.sp, weight = FontWeight.Bold, maxLines = 1)
                T("${t.label(a.str("kind"))} · ${repo.name(a.str("employee_id"))}", size = 12.sp, color = pal.textMuted, maxLines = 1)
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
private fun BookForm(businessId: String?) {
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
    val initialTime = remember { LocalDateTime.now(CAIRO).plusHours(1).withMinute(0) }
    var date by rememberSaveable { mutableStateOf(initialTime.toLocalDate().toString()) }
    var timeText by rememberSaveable { mutableStateOf(initialTime.toLocalTime().toString().take(5)) }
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
                val local = runCatching { LocalDateTime.of(LocalDate.parse(date), LocalTime.parse(timeText)) }.getOrNull()
                if (local == null || !local.isAfter(LocalDateTime.now(CAIRO))) { act.error="INVALID_INPUT"; return@Btn }
                val iso = local.atZone(CAIRO).withZoneSameInstant(ZoneOffset.UTC).toInstant().toString()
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
        val s = rememberDatePickerState(LocalDate.parse(date).atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
        DatePickerDialog({ pickDate = false }, confirmButton = {
            TextButton({ s.selectedDateMillis?.let { date = java.time.Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().toString() }; pickDate = false }) { T(t("Save")) }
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
                    TextButton({ timeText = "%02d:%02d".format(java.util.Locale.ROOT, s.hour, s.minute); pickTime = false }) { T(t("Save")) }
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
    var store by rememberSaveable { mutableStateOf(b?.str("store_url").orEmpty()) }
    var reason by rememberSaveable { mutableStateOf("") }
    val (act, run) = rememberAction()
    val contacted = outcome == "contacted"
    val changed = contacted && status.isNotBlank() && status != b?.str("status")
    PageFrame(t("Appointment outcome required"), b?.str("name")) {
        if (a == null) { item { Loading() }; return@PageFrame }
        item { Notice(t.pick("سجّل نتيجة الموعد لتتمكن من المتابعة.", "Record the appointment outcome to continue."), warning = true, icon = AppIcons.Clock) }
        item {
            AppCard {
                Select(t("Outcome") + " *", outcome, listOf("not_contacted" to t("I did not contact the merchant"), "no_answer" to t("Contacted — no answer"), "contacted" to t("Successfully contacted"))) { outcome = it }
                Field(notes, { notes = it }, t("Notes"), singleLine = false, minLines = 2)
                if (contacted && b != null) {
                    Select(t("Change status"), status, listOf("" to "—") + MERCHANT_STATUSES.map { it to t.label(it) }) { status = it }
                    if (changed) Field(comment, { comment = it }, t("Comment") + " *", singleLine = false, minLines = 2)
                    if (status == "onboarded") Field(store, { store = it }, t("Store page URL") + " *", keyboard = KeyboardType.Uri, ltr = true)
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
                    if (status == "onboarded") put("store_url", store.trim())
                    if (status == "rejected") put("rejection_reason", reason.trim())
                }
                run({ repo.command("resolve_appointment", payload) }) { toast(t("Saved successfully")); nav.back() }
            }, Modifier.fillMaxWidth(), busy = act.busy, enabled = outcome.isNotBlank() && (!changed || comment.isNotBlank()))
        }
    }
}

@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.etsawaa.mail.ui.staff

import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.staff.StaffException
import com.etsawaa.mail.staff.bool
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.obj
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
import com.etsawaa.mail.ui.kit.StatTile
import com.etsawaa.mail.ui.kit.StatusPill
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.SearchField
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

// ---------- daily rating (admins and sales managers) ----------

@Composable
fun DailyRatingScreen() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val toast = LocalToast.current
    val scope = rememberCoroutineScope()
    val me = profile()?.str("id")
    val cycles = rows("work_cycles").rows
    val (cycle, chooseCycle) = cyclePicker()
    val ratings = rows("daily_ratings").rows
    rows("employees"); directory()
    val summary = ratingSummary(cycle.id)
    var dayStr by rememberSaveable { mutableStateOf(today().toString()) }
    val ratingConfig = rows("system_settings").rows.firstOrNull { it.str("key") == "ratings" }?.obj("value")
    val normalScore = ratingConfig?.num("normal_max")?.toInt()?.takeIf { it > 0 } ?: 5
    val maxScore = ratingConfig?.num("over_max")?.toInt()?.takeIf { it > 0 } ?: 10
    androidx.compose.runtime.LaunchedEffect(cycle.id) { if (dayStr < cycle.start.toString() || dayStr > cycle.end.toString()) dayStr = minOf(today(), cycle.end).toString() }
    val enabledFrom = runCatching { LocalDate.parse(ratingConfig?.str("enabled_from").orEmpty()) }.getOrNull() ?: LocalDate(2026,11,26)
    val days = generateSequence(minOf(today(), cycle.end)) { it.minusDays(1) }.takeWhile { it >= maxOf(cycle.start, enabledFrom) }.toList()
    val people = summary.filter { it.str("employee_id") != me }
    val scores = rememberSaveable(dayStr,saver=androidx.compose.runtime.saveable.mapSaver(save={it.toMap()},restore={values->mutableStateMapOf<String,Int>().apply{values.forEach{(k,v)->put(k,v as Int)}}})){mutableStateMapOf<String,Int>()}
    val notes = rememberSaveable(dayStr,saver=androidx.compose.runtime.saveable.mapSaver(save={it.toMap()},restore={values->mutableStateMapOf<String,String>().apply{values.forEach{(k,v)->put(k,v as String)}}})){mutableStateMapOf<String,String>()}
    var busyId by remember { mutableStateOf<String?>(null) }
    val dirty=scores.any{(id,value)->ratings.firstOrNull{it.str("employee_id")==id && it.str("day")==dayStr}?.num("score")?.toInt()!=value} || notes.any{(id,value)->ratings.firstOrNull{it.str("employee_id")==id && it.str("day")==dayStr}?.str("note").orEmpty()!=value}
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(dirty,busyId!=null){scores.clear();notes.clear()}
    PageFrame(t("Daily rating"), cycleText(cycle, ar), onRefresh = { repo.load("daily_ratings") }) {
        item { chooseCycle() }
        item { ChipRow(days.map { it.toString() to (if (it == today()) t.pick("اليوم", "Today") else day(it.toString(), ar, withYear = false)) }, dayStr, { dayStr = it }) }
        item { Notice(t("Scores are 1 to {{max}}. A normal full day is {{normal}}.", "max" to maxScore, "normal" to normalScore), icon = AppIcons.Star) }
        if (people.isEmpty()) item { if (summary.isEmpty()) Loading() else EmptyState(t.pick("لا يوجد موظفون للتقييم", "No one to rate")) }
        items(people.size) { i ->
            val p = people[i]
            val id = p.str("employee_id")
            val saved = ratings.firstOrNull { it.str("employee_id") == id && it.str("day") == dayStr }
            val score = scores[id] ?: saved?.num("score")?.toInt()
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Avatar(id, repo.name(id), 40.dp)
                    Column(Modifier.weight(1f)) {
                        T(repo.name(id), size = 14.sp, weight = FontWeight.Bold)
                        T(t.pick("نسبة الدورة: ${p.strOrNull("pct_to_date")?.let { "${it.toDouble().toInt()}%" } ?: "—"}", "Cycle: ${p.strOrNull("pct_to_date")?.let { "${it.toDouble().toInt()}%" } ?: "—"}"), size = 12.sp, color = pal.textMuted)
                    }
                    if (saved != null) Pill(t.pick("محفوظ", "Saved"), pal.statusSuccessSoft, pal.statusSuccess)
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    (1..maxScore).forEach { n ->
                        val on = score == n
                        val over = n > normalScore
                        Surface(
                            onClick = { scores[id] = n }, shape = RoundedCornerShape(12.dp),
                            color = if (on) (if (over) pal.statusSuccess else pal.brandAction) else pal.surfaceElevated,
                            contentColor = if (on && over && pal.isDark) Color(0xFF17120F) else if (on) Color.White else pal.textPrimary,
                            modifier = Modifier.size(44.dp).semantics { selected=on; role=Role.RadioButton },
                        ) { Box(contentAlignment = Alignment.Center) { T(number(n, ar), size = 15.sp, weight = FontWeight.Bold, color = if (on && over && pal.isDark) Color(0xFF17120F) else if (on) Color.White else pal.textPrimary) } }
                    }
                }
                Field(notes[id] ?: saved?.str("note").orEmpty(), { notes[id] = it }, t.pick("ملاحظة يراها الموظف (اختياري)", "Note the employee can see (optional)"))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (saved != null) Btn(t("Clear"), {
                        busyId = id
                        scope.launch {
                            try { repo.rpc("clear_daily_rating", buildJsonObject { put("p_employee", id); put("p_day", dayStr) }); repo.load("daily_ratings"); toast(t("Saved successfully")) }
                            catch (e: StaffException) { toast(t.error(e.code)) }
                            busyId = null
                        }
                    }, Modifier.weight(1f), kind = BtnKind.Outline, height = 44.dp)
                    Btn(t("Save"), {
                        busyId = id
                        scope.launch {
                            try {
                                repo.rpc("save_daily_rating", buildJsonObject {
                                    put("p_employee", id); put("p_day", dayStr); put("p_score", score ?: 0)
                                    val n = notes[id] ?: saved?.str("note").orEmpty()
                                    if (n.isBlank()) put("p_note", JsonNull) else put("p_note", n.trim())
                                })
                                repo.load("daily_ratings"); toast(t("Saved successfully"))
                            } catch (e: StaffException) { toast(t.error(e.code)) }
                            busyId = null
                        }
                    }, Modifier.weight(1f), height = 44.dp, enabled = score != null, busy = busyId == id)
                }
            }
        }
        item { RatingReview(cycle, summary) }
    }
}

/** End-of-cycle review: approve ready people so deductions reach the payroll. */
@Composable
private fun RatingReview(cycle: Cycle, summary: List<JsonObject>) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val toast = LocalToast.current
    val scope = rememberCoroutineScope()
    AppCard {
        SectionTitle(t.pick("مراجعة الدورة", "Cycle review"))
        T(t.pick("الاعتماد يضيف الخصم كجزاء في مرتب الدورة، ويجب أن يتم قبل تثبيت المرتب.", "Approval adds the deduction as a penalty in this cycle's salary and must happen before the salary is fixed."), size = 12.sp, color = pal.textMuted)
        summary.forEach { s ->
            val id = s.str("employee_id")
            val review = s.obj("review")
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Column(Modifier.weight(1f)) {
                    T(repo.name(id), size = 13.sp, weight = FontWeight.Bold)
                    T("${s.strOrNull("pct")?.let { "${it.toDouble().toInt()}%" } ?: "—"} · ${t.label(s.str("outcome"))}${if (s.num("amount") > 0) " · " + money(s.num("amount"), ar) else ""}", size = 12.sp, color = pal.textMuted)
                }
                when {
                    review != null -> Btn(t("Undo approval"), { scope.launch { runCatching { repo.rpc("undo_rating_review", buildJsonObject { put("p_employee", id); put("p_cycle", cycle.id) }) }; repo.refreshAll(); toast(t("Saved successfully")) } }, kind = BtnKind.Ghost, height = 40.dp)
                    s.bool("ready") -> Btn(t("Approve"), {
                        scope.launch {
                            try { repo.rpc("approve_rating_review", buildJsonObject { put("p_employee", id); put("p_cycle", cycle.id) }); repo.refreshAll(); toast(t("Saved successfully")) }
                            catch (e: StaffException) { toast(t.error(e.code)) }
                        }
                    }, kind = BtnKind.Soft, height = 40.dp)
                    else -> Pill(t.pick("لم تنته الدورة", "Cycle open"), pal.surfaceElevated, pal.textMuted)
                }
            }
        }
    }
}

// ---------- employee requests ----------

@Composable
fun ApprovalsScreen(personal: Boolean = false) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val toast = LocalToast.current
    val me = profile()
    val admin = !personal && Roles.isAdmin(me?.str("role"))
    val state = rows("approval_requests")
    directory()
    var filter by rememberSaveable { mutableStateOf("pending") }
    var open by remember { mutableStateOf<String?>(null) }
    var note by remember { mutableStateOf("") }
    val (act, run) = rememberAction()
    val list = state.rows.filter { (admin || it.str("employee_id") == me?.str("id")) && (filter == "all" || it.str("status") == filter) }
        .sortedByDescending { it.str("created_at") }
    PageFrame(t(if (personal) "My requests" else "Employee requests"), onRefresh = { repo.load("approval_requests") }) {
        if (admin) item { DuplicateReviews() }
        item { ChipRow(listOf("pending" to t.label("pending"), "approved" to t.label("approved"), "rejected" to t.label("rejected"), "all" to t("All")), filter, { filter = it }) }
        if (state.loading && state.rows.isEmpty()) item { Loading() }
        else if (list.isEmpty()) item { EmptyState(t.pick("لا توجد طلبات", "No requests"), icon = AppIcons.Shield) }
        items(list.size) { i ->
            val r = list[i]
            val id = r.str("id")
            val p = r.obj("payload")
            AppCard(onClick = { open = if (open == id) null else id; note = "" }) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Avatar(r.str("employee_id"), repo.name(r.str("employee_id")), 38.dp)
                    Column(Modifier.weight(1f)) {
                        T("${t.label(r.str("kind"))} · ${repo.name(r.str("employee_id"))}", size = 14.sp, weight = FontWeight.Bold)
                        T(dateTime(r.str("created_at"), ar), size = 12.sp, color = pal.textMuted)
                    }
                    StatusPill(r.str("status"), t.label(r.str("status")))
                }
                p?.let { pl ->
                    pl.strOrNull("amount")?.let { Info(t("Amount"), money(it.toDoubleOrNull() ?: 0.0, ar)) }
                    (pl.strOrNull("day") ?: pl.strOrNull("effective_on"))?.let { Info(t("Date"), day(it, ar)) }
                    pl.strOrNull("status")?.let { Info(t("Status"), t.label(it)) }
                    (pl.strOrNull("reason") ?: pl.strOrNull("note"))?.let { Info(t("Reason"), it) }
                }
                r.strOrNull("note")?.let { Info(t("Review note"), it) }
                if (admin && open == id && r.str("status") == "pending") {
                    Field(note, { note = it }, t("Review note"), singleLine = false)
                    act.error?.let { ErrorBanner(t.error(it)) }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Btn(t("Reject"), { run({ repo.command("reject_request", buildJsonObject { put("id", id); put("note", note.trim()) }) }) { open = null; toast(t("Saved successfully")) } },
                            Modifier.weight(1f), kind = BtnKind.Danger, enabled = note.isNotBlank(), busy = act.busy, height = 44.dp)
                        Btn(t("Approve"), { run({ repo.command("approve_request", buildJsonObject { put("id", id) }) }) { open = null; toast(t("Saved successfully")) } },
                            Modifier.weight(1f), busy = act.busy, height = 44.dp)
                    }
                }
            }
        }
    }
}

// ---------- employees ----------

@Composable
fun PeopleScreen() {
    val t = tr()
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val profiles = rows("profiles").rows
    val employees = rows("employees").rows
    var q by rememberSaveable { mutableStateOf("") }
    var show by rememberSaveable { mutableStateOf("active") }
    var create by rememberSaveable { mutableStateOf(false) }
    val list = profiles.filter { p ->
        val e = employees.firstOrNull { it.str("id") == p.str("id") }
        val active = p.bool("active") && (e?.strOrNull("ended_on") == null)
        (show == "all" || (show == "active") == active) && (q.isBlank() || p.str("full_name").contains(q, true) || p.str("email").contains(q, true))
    }.sortedBy { it.str("full_name") }
    PageFrame(t("Employees"), t.pick("${list.size} موظف", "${list.size} people"), onRefresh = { repo.load("profiles"); repo.load("employees") }) {
        item { Btn(t("Create account"), { create=!create },kind=BtnKind.Outline) }
        if(create)item { CreateUserForm(false) { create=false } }
        item { SearchField(q, { q = it }, t("Search")) }
        item { ChipRow(listOf("active" to t("Active"), "inactive" to t("Inactive"), "all" to t("All")), show, { show = it }) }
        items(list.size) { i ->
            val p = list[i]
            AppCard(padding = PaddingValues(0.dp), onClick = { nav.open(Page.EMPLOYEE, p.str("id")) }) {
                ListRow(p.str("full_name"), subtitle = listOfNotNull(p.strOrNull("job_title"), t.label(p.str("role"))).joinToString(" · "),
                    leading = { Avatar(p.str("id"), p.str("full_name"), 42.dp, path = p.strOrNull("avatar_path")) },
                    trailing = { if (!p.bool("active")) StatusPill("inactive", t.label("inactive")) })
            }
        }
    }
}

@Composable
fun PersonScreen(id: String?) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val p = rows("profiles").rows.firstOrNull { it.str("id") == id }
    val e = rows("employees").rows.firstOrNull { it.str("id") == id }
    val cycle = cycleFor(rows("work_cycles").rows)
    val pay = statement(id, cycle.id, "payroll")
    val perf = statement(id, cycle.id, "incentive")
    val rating = ratingSummary(cycle.id).firstOrNull { it.str("employee_id") == id }
    val merchants = rows("business_records").rows.count { it.str("owner_id") == id && it.str("kind") == "merchant" && !it.bool("archived") }
    PageFrame(p?.str("full_name") ?: t("Employees"), p?.strOrNull("job_title")) {
        if (p == null) { item { Loading() }; return@PageFrame }
        item {
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Avatar(id, p.str("full_name"), 64.dp, path = p.strOrNull("avatar_path"))
                    Column(Modifier.weight(1f)) {
                        T(p.str("full_name"), size = 17.sp, weight = FontWeight.Bold)
                        T(t.label(p.str("role")), size = 12.sp, color = pal.textMuted)
                    }
                }
                Info(t("Email"), p.str("email"))
                Info(t("Phone"), p.str("phone"))
                Info(t("Joined on"), day(e?.strOrNull("joined_on"), ar))
                e?.strOrNull("ended_on")?.let { Info(t("Ended on"), day(it, ar)) }
            }
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile(t("Cycle rating"), rating?.strOrNull("pct_to_date")?.let { "${it.toDouble().toInt()}%" } ?: "—", Modifier.weight(1f))
                StatTile(t("Merchants"), number(merchants, ar), Modifier.weight(1f))
                StatTile(t("Due so far"), pay?.let { money(it.num("amount"), ar) } ?: "—", Modifier.weight(1f))
            }
        }
        item { UserActions(p) }; item { AdjustmentEditor(p.str("id")) }
        pay?.let { s -> item { PrintPayslipButton("payroll", p.str("full_name"), cycle, s, id) } }
        perf?.let { s -> if (s.str("pay_mode") != "commission") item { PrintPayslipButton("incentive", p.str("full_name"), cycle, s, id) } }
        if (p.str("role") != Roles.ADMIN) item { PersonIdentityDocuments(p.str("id")) }
        perf?.let { s -> item { Notice(t("{{approved}} of {{target}} merchants approved", "approved" to s.num("approved_merchants").toInt(), "target" to s.num("target").toInt()), icon = AppIcons.Target) } }
    }
}

// ---------- pay runs ----------

@Composable
fun PayRunScreen(kind: String) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val cycles = rows("work_cycles").rows.filter { it.str("starts_on") <= today().toString() }.sortedByDescending { it.str("ends_on") }
    var chosen by rememberSaveable { mutableStateOf("") }
    val cycle = cycles.firstOrNull { it.str("id") == chosen } ?: cycles.firstOrNull()
    val statements = rows("statements").rows.filter { it.str("cycle_id") == cycle?.str("id") && it.str("kind") == kind }
    val profiles = rows("profiles").rows
    val primary = rows("system_settings").rows.firstOrNull { it.str("key") == "primary_admin" }?.str("value")?.trim('"')
    val people = rows("employees").rows.filter { e -> e.str("id") != primary && e.str("joined_on") <= (cycle?.str("ends_on") ?: "") && (e.strOrNull("ended_on") == null || e.str("ended_on") >= (cycle?.str("starts_on") ?: "")) && profiles.any { it.str("id") == e.str("id") && it.bool("active") } }
    directory()
    val calculated = if (cycle == null) emptyList() else people.map { statement(it.str("id"), cycle.str("id"), kind) }
    val total = calculated.sumOf { it?.num("amount") ?: 0.0 }
    PageFrame(t(if (kind == "payroll") "Pay salaries" else "Pay rewards"), cycle?.let { cycleText(it.toCycle(), ar) }, onRefresh = { repo.load("statements") }) {
        if (cycles.size > 1) item { ChipRow(cycles.map { it.str("id") to cycleText(it.toCycle(), ar) }, cycle?.str("id").orEmpty(), { chosen = it }) }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile(t("Total"), money(total, ar), Modifier.weight(1f))
                StatTile(t("Approved"), number(statements.count { it.str("status") == "approved" || it.str("status") == "paid" }, ar), Modifier.weight(1f))
                StatTile(t("Draft"), number(statements.count { it.str("status") == "draft" }, ar), Modifier.weight(1f))
            }
        }
        item { Notice(t.pick("تثبيت المرتبات وتسجيل الدفع يتم من هنا بعد مراجعة كل كشف.", "Fix salaries and record payments here after reviewing each statement."), icon = AppIcons.Info) }
        if (people.isEmpty()) item { EmptyState(t.pick("لا توجد كشوف لهذه الدورة", "No statements for this cycle"), icon = AppIcons.Banknote) }
        if (cycle != null) item { Btn(t("Review merchants"), { nav.open(Page.CREDIT_REVIEW,cycle.str("id")) }) }
        if (cycle != null) items(people.size) { i -> val id = people[i].str("id"); PayRunActions(id, cycle.str("id"), kind, statements.firstOrNull { it.str("employee_id") == id }, calculated[i]) }
        items(statements.size) { i ->
            val s = statements[i]
            AppCard(padding = PaddingValues(0.dp)) {
                ListRow(repo.name(s.str("employee_id")), subtitle = money(s.num("amount"), ar),
                    leading = { Avatar(s.str("employee_id"), repo.name(s.str("employee_id")), 38.dp) },
                    trailing = { StatusPill(s.str("status"), t.label(s.str("status"))) })
            }
        }
    }
}

// ---------- reports ----------

@Composable
fun ReportsScreen() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val cycle = cycleFor(rows("work_cycles").rows)
    val business = rows("business_records").rows.filter { it.str("kind") == "merchant" && !it.bool("archived") }
    val credits = rows("target_credits").rows.filter { it.str("cycle_id") == cycle.id && !it.bool("excluded") && business.any { b -> b.str("id") == it.str("business_id") && b.str("status") == "onboarded" } }
    val profiles = rows("profiles").rows.filter { it.bool("active") }
    val summary = ratingSummary(cycle.id)
    PageFrame(t("Reports"), cycleText(cycle, ar), onRefresh = { repo.refreshAll() }) {
        item {
            AppCard {
                SectionTitle(t.pick("كل التجار", "All merchants"))
                T(number(business.size, ar), size = 28.sp, weight = FontWeight.Bold)
                PipelineBar(business)
            }
        }
        item { Column(verticalArrangement = Arrangement.spacedBy(12.dp)) { ReportBuilder() } }
        item { SectionTitle(t("Team performance")) }
        val people = profiles.filter { p -> business.any { it.str("owner_id") == p.str("id") } || credits.any { it.str("employee_id") == p.str("id") } }
            .sortedByDescending { p -> credits.count { it.str("employee_id") == p.str("id") } }
        items(people.size) { i ->
            val p = people[i]
            val id = p.str("id")
            val approved = credits.count { it.str("employee_id") == id }
            val owned = business.count { it.str("owner_id") == id }
            val pct = summary.firstOrNull { it.str("employee_id") == id }?.strOrNull("pct_to_date")
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Avatar(id, p.str("full_name"), 38.dp, path = p.strOrNull("avatar_path"))
                    Column(Modifier.weight(1f)) {
                        T(p.str("full_name"), size = 14.sp, weight = FontWeight.Bold)
                        T(t.pick("${number(approved, ar)} معتمد · ${number(owned, ar)} تاجر", "$approved approved · $owned merchants"), size = 12.sp, color = pal.textMuted)
                    }
                    pct?.let { Pill("${it.toDouble().toInt()}%", pal.surfaceElevated, pal.textPrimary) }
                }
                Box(Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(99.dp)).background(pal.borderSubtle)) {
                    val max = people.maxOfOrNull { pp -> credits.count { it.str("employee_id") == pp.str("id") } }?.coerceAtLeast(1) ?: 1
                    Box(Modifier.fillMaxWidth(approved.toFloat() / max).height(8.dp).clip(RoundedCornerShape(99.dp)).background(pal.brandAction))
                }
            }
        }
    }
}


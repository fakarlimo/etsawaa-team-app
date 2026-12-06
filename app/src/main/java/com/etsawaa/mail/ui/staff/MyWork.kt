@file:OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)

package com.etsawaa.mail.ui.staff

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.staff.obj
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.ChipRow
import com.etsawaa.mail.ui.kit.EmptyState
import com.etsawaa.mail.ui.kit.Loading
import com.etsawaa.mail.ui.kit.Notice
import com.etsawaa.mail.ui.kit.Pill
import com.etsawaa.mail.ui.kit.Ring
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.StatTile
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.serialization.json.JsonArray
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.BtnKind
import com.etsawaa.mail.staff.arr
import com.etsawaa.mail.staff.bool
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

/** Cycle picker shared by the "my" pages: current cycle and the ones before it. */
@Composable
fun cyclePicker(): Pair<Cycle, @Composable () -> Unit> {
    val t = tr()
    val cycles = rows("work_cycles").rows.sortedByDescending { it.str("starts_on") }.filter { it.str("starts_on") <= today().toString() }
    var chosen by rememberSaveable { mutableStateOf("") }
    val current = cycleFor(cycles)
    val cycle = cycles.firstOrNull { it.str("id") == chosen }?.toCycle() ?: current
    val ui: @Composable () -> Unit = {
        if (cycles.size > 1) ChipRow(cycles.map { it.str("id") to cycleText(it.toCycle(), t.arabic) }, cycle.id.orEmpty(), { chosen = it })
    }
    return cycle to ui
}

@Composable
fun AttendanceScreen() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val me = profile()
    val admin = Roles.isAdmin(me?.str("role"))
    val (cycle, picker) = cyclePicker()
    val records = rows("attendance_records").rows
    val employees = rows("employees").rows
    directory()
    var who by rememberSaveable { mutableStateOf(me?.str("id").orEmpty()) }
    val people = if (admin) employees.filter { it.str("joined_on") <= cycle.end.toString() && (it.strOrNull("ended_on") == null || it.str("ended_on") >= cycle.start.toString()) } else emptyList()
    val target = if (admin && who.isNotBlank()) who else me?.str("id").orEmpty()
    val mine = records.filter { it.str("employee_id") == target && it.str("day") >= cycle.start.toString() && it.str("day") <= cycle.end.toString() }.associateBy { it.str("day") }
    val days = generateSequence(cycle.start) { it.plusDays(1) }.takeWhile { !it.isAfter(cycle.end) }.toList()
    PageFrame(t("Attendance"), cycleText(cycle, ar), onRefresh = { repo.load("attendance_records") }) {
        item { picker() }
        if (admin && target.isNotBlank()) item { AttendanceEditor(target) }
        if (admin && people.isNotEmpty()) item {
            ChipRow(people.map { it.str("id") to repo.name(it.str("id")) }, target, { who = it })
        }
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("present", "absent", "paid_leave", "unpaid_leave").forEach { s ->
                    StatTile(t.label(s), number(mine.values.count { it.str("status") == s }, ar), Modifier.weight(1f))
                }
            }
        }
        item {
            AppCard {
                SectionTitle(t.pick("أيام الدورة", "Cycle days"))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    days.forEach { d ->
                        val s = mine[d.toString()]?.str("status")
                        val (bg, fg) = when (s) {
                            "present" -> pal.statusSuccessSoft to pal.statusSuccess
                            "absent" -> pal.statusDangerSoft to pal.statusDanger
                            "paid_leave", "unpaid_leave" -> pal.statusInfoSoft to pal.statusInfo
                            else -> pal.surfaceElevated to pal.textMuted
                        }
                        Column(Modifier.size(width = 42.dp, height = 52.dp).clip(RoundedCornerShape(12.dp)).background(bg), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
                            T(number(d.dayOfMonth, ar), size = 13.sp, weight = FontWeight.Bold, color = fg)
                            T(when (s) { "present" -> t.pick("ح", "P"); "absent" -> t.pick("غ", "A"); "paid_leave" -> t.pick("إ", "L"); "unpaid_leave" -> t.pick("ب", "U"); else -> "·" }, size = 11.sp, color = fg)
                        }
                    }
                }
                T(t.pick("ح = حاضر · غ = غياب · إ = إجازة مدفوعة · ب = إجازة غير مدفوعة", "P = present · A = absent · L = paid leave · U = unpaid leave"), size = 11.sp, color = pal.textMuted)
            }
        }
        if (!admin) item { Notice(t.pick("الحضور يسجله المدير. لو فيه يوم غير صحيح، تواصل مع مدير المبيعات.", "Attendance is recorded by your manager. If a day is wrong, contact your sales manager."), icon = AppIcons.Info) }
    }
}

/** My earnings (payroll) or target and performance (incentive), from calculate_statement like the website. */
@Composable
fun EarningsScreen(kind: String) {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val me = profile()
    val (cycle, picker) = cyclePicker()
    rows("attendance_records"); rows("target_credits")
    val s = statement(me?.str("id"), cycle.id, kind)
    val employee = me?.str("id")
    val advances = if (kind == "payroll") rows("advances").rows.filter { it.str("employee_id") == employee && it.str("repay_cycle_id") == cycle.id } else emptyList()
    val statementRow = rows("statements").rows.firstOrNull { it.str("employee_id") == employee && it.str("cycle_id") == cycle.id && it.str("kind") == kind }
    val obligation = statementRow?.strOrNull("id")
    val obligations = rows("financial_obligations").rows.filter { obligation != null && (it.strOrNull("statement_id") == obligation || it.strOrNull("source_id") == obligation) }
        .mapTo(hashSetOf()) { it.str("id") }
    val receipts = rows("payments").rows.filter { it.str("obligation_id") in obligations }.mapNotNull { it.strOrNull("receipt_path") }
    val title = t(if (kind == "payroll") "My earnings" else "Performance")
    PageFrame(title, cycleText(cycle, ar), onRefresh = { repo.refreshAll() }) {
        item { picker() }
        if (s == null) { item { Loading() }; return@PageFrame }
        val commission = s.str("pay_mode") == "commission"
        item {
            AppCard(color = pal.hero) {
                T(t(if (kind == "payroll") (if (commission) "My commission this cycle" else "Due so far") else "Reward earned to date"), size = 12.sp, color = pal.heroMuted)
                T(money(s.num("amount"), ar), size = 30.sp, weight = FontWeight.Bold, color = pal.heroText)
                if (kind == "payroll" && !commission) T(t.pick("${number(s.num("paid_days").toInt(), ar)} يوم × ${money(s.num("daily_rate"), ar)} أجر اليوم", "${s.num("paid_days").toInt()} days × ${money(s.num("daily_rate"), ar)} per day"), size = 13.sp, color = pal.heroMuted)
                if (commission) T(t.pick("${number(s.num("approved_merchants").toInt(), ar)} تاجر × ${money(s.num("commission"), ar)}", "${s.num("approved_merchants").toInt()} merchants × ${money(s.num("commission"), ar)}"), size = 13.sp, color = pal.heroMuted)
                if (kind == "incentive" && !commission) {
                    val approved = s.num("approved_merchants"); val target = s.num("target")
                    T(t("{{approved}} of {{target}} merchants approved", "approved" to approved.toInt(), "target" to target.toInt()), size = 13.sp, color = pal.heroMuted)
                    Box(Modifier.fillMaxWidth().height(10.dp).clip(RoundedCornerShape(99.dp)).background(pal.heroChip)) {
                        Box(Modifier.fillMaxWidth((if (target > 0) (approved / target).coerceIn(0.0, 1.0) else 0.0).toFloat()).height(10.dp).clip(RoundedCornerShape(99.dp)).background(pal.accent))
                    }
                }
                Pill(t(if (s.str("status") in listOf("approved", "paid")) "Approved" else "Estimate"), pal.accent, pal.onAccent)
            }
        }
        item {
            if (kind == "payroll" && !commission) Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile(t("Monthly salary"), money(s.num("base_salary"), ar), Modifier.weight(1f))
                StatTile(t("Daily rate"), money(s.num("daily_rate"), ar), Modifier.weight(1f))
                StatTile(t("Expected at cycle end"), money(s.num("expected_amount"), ar), Modifier.weight(1f))
            } else if (kind == "incentive") Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile(t("Target"), number(s.num("target").toInt(), ar), Modifier.weight(1f))
                StatTile(t("Reward per extra merchant"), money(s.num("reward"), ar), Modifier.weight(1f))
                StatTile(t("Approved bonuses"), money(s.num("bonuses"), ar), Modifier.weight(1f))
            }
        }
        if (kind == "payroll") item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                StatTile(t("Present"), number(s.num("present_days").toInt(), ar), Modifier.weight(1f))
                StatTile(t("Paid leave"), number(s.num("paid_leave_days").toInt(), ar), Modifier.weight(1f))
                StatTile(t("Absent"), number(s.num("absent_days").toInt(), ar), Modifier.weight(1f))
                StatTile(t.pick("متبقي", "Remaining"), number(s.num("remaining_days").toInt(), ar), Modifier.weight(1f))
            }
        }
        val items = (s["items"] as? JsonArray)?.map { it.jsonObject }.orEmpty()
        if (items.isNotEmpty() || s.num("penalties") > 0 || s.num("bonuses") > 0) item {
            AppCard {
                SectionTitle(t("Statement"))
                items.forEach { i -> Info(t(i.strOrNull("label") ?: i.strOrNull("reason") ?: t.label(i.str("kind"))), money(i.num("amount"), ar)) }
                if (s.num("penalties") > 0) Info(t("Penalties"), "−" + money(s.num("penalties"), ar))
                if (s.num("bonuses") > 0) Info(t("Bonuses"), money(s.num("bonuses"), ar))
                Info(t("Due so far"), money(s.num("amount"), ar))
            }
        }
        s.strOrNull("due_on")?.let { item { Notice(t.pick("يتم الصرف يوم ${day(it, ar)}", "Paid on ${day(it, ar)}"), icon = AppIcons.Calendar) } }
        if (advances.isNotEmpty()) item {
            AppCard {
                SectionTitle(t.pick("السلف", "Advances"))
                advances.forEach { advance ->
                    Info(day(advance.str("given_on"), ar), money(advance.num("amount"), ar))
                    advance.strOrNull("reason")?.let { T(it, size = 12.sp, color = pal.textMuted) }
                    advance.strOrNull("receipt_path")?.let { ReceiptButton(it) }
                }
            }
        }
        receipts.forEach { receipt -> item { ReceiptButton(receipt) } }
        item { PrintPayslipButton(kind, me?.str("full_name").orEmpty(), cycle, s, me?.str("id")) }
    }
}

@Composable
internal fun ReceiptButton(path: String) {
    val t = tr()
    val repo = LocalStaff.current
    val context = androidx.compose.ui.platform.LocalContext.current
    val toast = LocalToast.current
    val (action, run) = rememberAction()
    Btn(t.pick("فتح إيصال الدفع", "Open payment receipt"), {
        run({
            val url = repo.client.signedUrl("payment-receipts", path, 120)
            context.startActivity(android.content.Intent(android.content.Intent.ACTION_VIEW, android.net.Uri.parse(url)))
        }, null)
    }, kind = BtnKind.Outline, icon = AppIcons.File, busy = action.busy)
    action.error?.let { com.etsawaa.mail.ui.kit.ErrorBanner(t.error(it)) }
}

/** Prints or saves the pay slip as PDF through Android's print dialog, like the website's «طباعة PDF». */
@Composable
fun PrintPayslipButton(kind: String, employeeName: String, cycle: Cycle, s: JsonObject, employeeId: String?) {
    val t = tr()
    val context = androidx.compose.ui.platform.LocalContext.current
    val commission = s.str("pay_mode") == "commission"
    val showCredits = (kind == "incentive" && !commission) || (kind == "payroll" && commission)
    val business = rows("business_records").rows
    val credits = rows("target_credits").rows.filter { it.str("employee_id") == employeeId && it.str("cycle_id") == cycle.id }
    Btn(t("Print PDF"), {
        val list = if (!showCredits) emptyList() else credits.map { c ->
            val id = c.str("business_id")
            val name = business.firstOrNull { it.str("id") == id }?.str("name")?.ifBlank { null }
                ?: s.arr("merchants").map { it.jsonObject }.firstOrNull { it.str("business_id") == id }?.str("name")?.ifBlank { null }
                ?: t("Merchants")
            name to t.label(if (c.bool("excluded")) "rejected" else if (c.bool("settled")) "approved" else "pending")
        }
        val job = t(if (kind == "incentive") "Reward slip" else "Pay slip") + " " + employeeName + " " + cycle.start
        Payslip.print(context, Payslip.html(t, kind, employeeName, cycle, s, list), job)
    }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, icon = AppIcons.Download)
}

/** The employee's daily ratings for a cycle (the website's «تقييمي» tab). */
@Composable
fun MyRatingScreen() {
    val t = tr()
    val ar = t.arabic
    val repo = LocalStaff.current
    val me = profile()?.str("id")
    val (cycle, picker) = cyclePicker()
    val ratings = rows("daily_ratings").rows.filter { it.str("employee_id") == me && it.str("day") >= cycle.start.toString() && it.str("day") <= cycle.end.toString() }.sortedByDescending { it.str("day") }
    val summary = ratingSummary(cycle.id).firstOrNull { it.str("employee_id") == me }
    val config = rows("system_settings").rows.firstOrNull { it.str("key") == "ratings" }?.let { it.obj("value") }
    val normal = config?.num("normal_max")?.takeIf { it > 0 } ?: 5.0
    val showOver = config?.get("show_over_100")?.toString() != "false"
    val pct = summary?.strOrNull("pct_to_date")?.toDoubleOrNull() ?: summary?.strOrNull("pct")?.toDoubleOrNull()
    PageFrame(t("My rating"), cycleText(cycle, ar), onRefresh = { repo.load("daily_ratings") }) {
        item { picker() }
        item {
            AppCard(color = pal.hero) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Ring(((pct ?: 0.0) / 100).toFloat(), size = 104.dp, color = pal.brandPrimary) {
                        T(pct?.let { "${(if (showOver) it else it.coerceAtMost(100.0)).toInt()}%" } ?: "—", size = 24.sp, weight = FontWeight.Bold, color = pal.heroText)
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        T(t("Cycle rating"), size = 14.sp, weight = FontWeight.Bold, color = pal.heroText)
                        T(t.pick("أيام مقيّمة: ${number(ratings.size, ar)}", "Rated days: ${ratings.size}"), size = 12.sp, color = pal.heroMuted)
                        summary?.let { s ->
                            val amount = s.num("amount")
                            Pill(if (amount > 0) t.pick("خصم ${money(amount, ar)}", "Deduction ${money(amount, ar)}") else t.pick("لا يوجد خصم", "No deduction"), pal.accent, pal.onAccent)
                        }
                    }
                }
            }
        }
        if (ratings.isEmpty()) item { EmptyState(t.pick("لا توجد تقييمات في هذه الدورة بعد", "No ratings in this cycle yet"), icon = AppIcons.Star) }
        items(ratings.size) { i ->
            val r = ratings[i]
            val score = r.num("score")
            val tone = when { score / normal >= 0.8 -> pal.statusSuccess; score / normal >= 0.6 -> pal.statusWarning; else -> pal.statusDanger }
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.size(46.dp).clip(RoundedCornerShape(14.dp)).background(tone.copy(alpha = 0.14f)), contentAlignment = Alignment.Center) {
                        T(number(score.toInt(), ar), size = 18.sp, weight = FontWeight.Bold, color = tone)
                    }
                    Column(Modifier.weight(1f)) {
                        T(day(r.str("day"), ar), size = 14.sp, weight = FontWeight.Bold)
                        T(t.pick("بواسطة ${repo.name(r.str("rated_by"))}", "By ${repo.name(r.str("rated_by"))}"), size = 12.sp, color = pal.textMuted)
                    }
                    if (score > normal) Pill(t.pick("فوق التارجت", "Above target"), pal.statusSuccessSoft, pal.statusSuccess)
                }
                r.strOrNull("note")?.takeIf { it.isNotBlank() }?.let { T(it, size = 13.sp, color = pal.textBody) }
            }
        }
    }
}


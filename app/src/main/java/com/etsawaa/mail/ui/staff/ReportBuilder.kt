package com.etsawaa.mail.ui.staff

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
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

/** One report column: header key (translated) and how to read the cell from a row. */
private class RCol(val label: String, val value: (JsonObject) -> String)

private class ReportResult(val columns: List<RCol>, val rows: List<JsonObject>, val groups: Map<JsonObject, List<JsonObject>> = emptyMap())

private val STATUSES = listOf("lead", "awaiting_response", "initial_approval", "onboarded", "rejected", "present", "absent", "paid_leave", "unpaid_leave", "approved", "paid", "pending", "scheduled", "resolved")

/** Spreadsheet-safe cell (same rule as the website: cells starting with = + - @ are prefixed). */
private fun csvCell(s: String): String {
    val safe = if (s.isNotEmpty() && s[0] in "=+-@\t\r") "'$s" else s
    return if (safe.any { it == ',' || it == '"' || it == '\n' || it == '\r' }) "\"" + safe.replace("\"", "\"\"") + "\"" else safe
}

/** The website's report builder: pick a report, filter by dates, employee, team and status, open groups, export CSV. */
@Composable
fun ReportBuilder() {
    val t = tr()
    val ar = t.arabic
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val me = profile()
    val business = rows("business_records").rows
    val people = directory()
    val teams = rows("teams").rows
    val members = rows("team_memberships").rows
    val attendance = rows("attendance_records").rows
    val statements = rows("statements").rows
    val appointments = rows("appointments").rows
    val outcomes = rows("appointment_outcomes").rows
    val offers = rows("shipping_offers").rows
    val products = rows("packaging_products").rows
    val admin = Roles.isAdmin(me?.str("role"))
    val obligations = if (admin) rows("financial_obligations").rows else emptyList()
    val payments = if (admin) rows("payments").rows else emptyList()
    val subscriptions = if (admin) rows("subscriptions").rows else emptyList()
    val cycle = cycleFor(rows("work_cycles").rows)

    val reports = listOf("Merchant acquisition", "Source performance", "Category performance", "Geographic coverage", "Employee performance", "Team performance",
        "Appointment performance", "Attendance report", "Payroll report", "Incentives report", "Shipping report", "Packaging report") +
        (if (admin) listOf("Financial report", "Subscription report") else emptyList())
    var report by rememberSaveable { mutableStateOf("Merchant acquisition") }
    var from by rememberSaveable { mutableStateOf(cycle.start.toString()) }
    var to by rememberSaveable { mutableStateOf(today().toString()) }
    var employee by rememberSaveable { mutableStateOf("") }
    var team by rememberSaveable { mutableStateOf("") }
    var status by rememberSaveable { mutableStateOf("") }
    var openGroup by remember { mutableStateOf<JsonObject?>(null) }
    var exportError by remember { mutableStateOf(false) }

    fun person(id: String?) = people.firstOrNull { it.str("id") == id }?.str("full_name").orEmpty()
    fun teamName(row: JsonObject?) = row?.let { if (!ar && it.str("name_en").isNotBlank()) it.str("name_en") else it.str("name") }.orEmpty()
    fun scoped(id: String?) = employee.isBlank() || id == employee
    fun scopedTeam(id: String?) = team.isBlank() || members.any { it.str("team_id") == team && it.str("employee_id") == id && it.strOrNull("ended_on") == null }
    fun inRange(v: String?): Boolean { val d = v?.take(10).orEmpty(); return d.isNotBlank() && (from.isBlank() || d >= from) && (to.isBlank() || d <= to) }
    fun label(v: String) = if (v.isBlank()) "—" else t(t.label(v))
    fun moneyText(v: Double) = money(v, ar)

    val merchantCols = listOf(
        RCol("Name") { it.str("name") }, RCol("Employee") { person(it.str("owner_id")) }, RCol("Status") { label(it.str("status")) },
        RCol("Source") { if (it.str("source").isBlank()) "—" else t(it.str("source")) }, RCol("Category") { if (it.str("category").isBlank()) "—" else t(it.str("category")) },
        RCol("Governorate") { if (it.str("governorate").isBlank()) "—" else t(it.str("governorate")) }, RCol("Added on") { it.str("added_on") },
    )

    val result: ReportResult = run {
        val merchants = business.filter { it.str("kind") == "merchant" && scoped(it.str("owner_id")) && scopedTeam(it.str("owner_id")) && inRange(it.strOrNull("added_on") ?: it.strOrNull("created_at")) && (status.isBlank() || it.str("status") == status) }
        when (report) {
            "Merchant acquisition" -> ReportResult(merchantCols, merchants)
            "Source performance", "Category performance", "Geographic coverage", "Employee performance", "Team performance" -> {
                val key = when (report) { "Source performance" -> "source"; "Category performance" -> "category"; "Geographic coverage" -> "governorate"; "Employee performance" -> "owner_id"; else -> "team_id" }
                val grouped = merchants.groupBy { b -> if (key == "team_id") members.firstOrNull { it.str("employee_id") == b.str("owner_id") && it.strOrNull("ended_on") == null }?.str("team_id").orEmpty() else b.str(key) }
                val groups = LinkedHashMap<JsonObject, List<JsonObject>>()
                grouped.forEach { (k, list) ->
                    val name = when (key) { "owner_id" -> person(k).ifBlank { "—" }; "team_id" -> teamName(teams.firstOrNull { it.str("id") == k }).ifBlank { "—" }; else -> if (k.isBlank()) "—" else t(k) }
                    val onboarded = list.count { it.str("status") == "onboarded" }
                    val row = kotlinx.serialization.json.buildJsonObject {
                        put("name", kotlinx.serialization.json.JsonPrimitive(name)); put("total", kotlinx.serialization.json.JsonPrimitive(list.size))
                        put("onboarded", kotlinx.serialization.json.JsonPrimitive(onboarded)); put("rejected", kotlinx.serialization.json.JsonPrimitive(list.count { it.str("status") == "rejected" }))
                        put("conversion", kotlinx.serialization.json.JsonPrimitive("${Math.round(onboarded * 100.0 / list.size)}%"))
                    }
                    groups[row] = list
                }
                ReportResult(listOf(RCol("Name") { it.str("name") }, RCol("Total merchants") { number(it.num("total").toInt(), ar) }, RCol("Onboarded") { number(it.num("onboarded").toInt(), ar) },
                    RCol("Rejected") { number(it.num("rejected").toInt(), ar) }, RCol("Achievement") { it.str("conversion") }), groups.keys.toList(), groups)
            }
            "Appointment performance" -> ReportResult(listOf(
                RCol("Name") { a -> business.firstOrNull { it.str("id") == a.str("business_id") }?.str("name").orEmpty() }, RCol("Employee") { person(it.str("employee_id")) },
                RCol("Starts at") { day(it.str("starts_at"), ar) + " " + it.str("starts_at").drop(11).take(5) }, RCol("Status") { label(it.str("status")) },
                RCol("Outcome") { a -> outcomes.firstOrNull { it.str("appointment_id") == a.str("id") }?.str("outcome")?.let { label(it) } ?: "—" },
            ), appointments.filter { scoped(it.str("employee_id")) && scopedTeam(it.str("employee_id")) && inRange(it.str("starts_at")) })
            "Attendance report" -> ReportResult(listOf(RCol("Employee") { person(it.str("employee_id")) }, RCol("Date") { it.str("day") }, RCol("Status") { label(it.str("status")) }, RCol("Notes") { it.str("note") }),
                attendance.filter { scoped(it.str("employee_id")) && scopedTeam(it.str("employee_id")) && inRange(it.str("day")) })
            "Payroll report", "Incentives report" -> ReportResult(listOf(RCol("Employee") { person(it.str("employee_id")) }, RCol("Amount") { moneyText(it.num("amount")) }, RCol("Status") { label(it.str("status")) }, RCol("Date") { it.strOrNull("approved_at")?.let { d -> day(d, ar) } ?: "—" }),
                statements.filter { it.str("kind") == (if (report == "Payroll report") "payroll" else "incentive") && scoped(it.str("employee_id")) && scopedTeam(it.str("employee_id")) && inRange(it.obj("snapshot")?.strOrNull("starts_on")) })
            "Shipping report" -> ReportResult(listOf(RCol("Name") { o -> business.firstOrNull { it.str("id") == o.str("business_id") }?.str("name").orEmpty() }, RCol("Price") { moneyText(it.num("price")) }, RCol("Minimum orders") { it.str("min_orders") }, RCol("Effective on") { it.str("effective_on") }, RCol("Notes") { it.str("notes") }),
                offers.filter { o -> inRange(o.str("effective_on")) && business.any { it.str("id") == o.str("business_id") && scoped(it.str("owner_id")) && scopedTeam(it.str("owner_id")) } })
            "Packaging report" -> ReportResult(listOf(RCol("Name") { it.str("name") }, RCol("Supplier name") { p -> business.firstOrNull { it.str("id") == p.str("business_id") }?.str("name").orEmpty() }, RCol("Unit") { t(it.str("unit")) }, RCol("Dimensions") { it.str("dimensions") }, RCol("Material") { it.str("material") }),
                products.filter { p -> business.any { it.str("id") == p.str("business_id") && scoped(it.str("owner_id")) && scopedTeam(it.str("owner_id")) } })
            "Financial report" -> ReportResult(listOf(RCol("Name") { it.str("label") }, RCol("Type") { label(it.str("source_kind")) }, RCol("Amount") { money(it.num("amount"), ar, it.str("currency").ifBlank { "EGP" }) }, RCol("Due date") { it.str("due_on") },
                RCol("Paid on") { o -> payments.firstOrNull { it.str("obligation_id") == o.str("id") }?.str("paid_on") ?: "—" }, RCol("Status") { o -> label(if (payments.any { it.str("obligation_id") == o.str("id") }) "paid" else "pending") }),
                obligations.filter { !it.bool("voided") && inRange(it.str("due_on")) }.let { list -> if (status.isBlank()) list else list.filter { o -> (if (payments.any { it.str("obligation_id") == o.str("id") }) "paid" else "pending") == status } })
            else -> ReportResult(listOf(RCol("Name") { it.str("name") }, RCol("Provider") { it.str("provider") }, RCol("Amount") { money(it.num("amount"), ar, it.str("currency").ifBlank { "EGP" }) }, RCol("Renews on") { it.str("renews_on") }),
                subscriptions.filter { inRange(it.str("renews_on")) })
        }
    }.let { r -> if (status.isBlank() || report == "Financial report") r else ReportResult(r.columns, r.rows.filter { it.strOrNull("status") == null || it.str("status") == status }, r.groups) }

    val exporter = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/csv")) { uri ->
        if (uri != null) scope.launch {
            exportError = try {
                val csv = buildString {
                    append('﻿')
                    append(result.columns.joinToString(",") { csvCell(t(it.label)) }).append("\r\n")
                    result.rows.forEach { r -> append(result.columns.joinToString(",") { csvCell(it.value(r)) }).append("\r\n") }
                }
                withContext(Dispatchers.IO) { context.contentResolver.openOutputStream(uri)?.use { it.write(csv.toByteArray(Charsets.UTF_8)) } ?: error("File unavailable") }
                false
            } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (_: Exception) { true }
        }
    }

    AppCard {
        SectionTitle(t.pick("منشئ التقارير", "Report builder"))
        Select(t("Reports"), report, reports.map { it to t(it) }) { report = it; openGroup = null }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f)) { Field(from, { from = it.trim() }, t("From"), ltr = true, help = "YYYY-MM-DD") }
            Column(Modifier.weight(1f)) { Field(to, { to = it.trim() }, t("To"), ltr = true, help = "YYYY-MM-DD") }
        }
        Select(t("Employee"), employee, listOf("" to t("All")) + people.map { it.str("id") to it.str("full_name") }) { employee = it }
        if (teams.isNotEmpty()) Select(t("Teams"), team, listOf("" to t("All")) + teams.map { it.str("id") to teamName(it) }) { team = it }
        Select(t("Status"), status, listOf("" to t("All")) + STATUSES.map { it to label(it) }) { status = it }
        Btn(t.pick("تصدير CSV", "Export CSV"), { exporter.launch("etsawaa-${report.lowercase().replace(' ', '-')}-$from-$to.csv") }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, icon = AppIcons.Download, enabled = result.rows.isNotEmpty())
        if (exportError) ErrorBanner(t.pick("تعذر حفظ الملف. حاول مرة أخرى.", "The file could not be saved. Try again."))
    }

    AppCard {
        SectionTitle(t(report) + " · " + number(result.rows.size, ar))
        if (result.rows.isEmpty()) T(t("No results"), size = 13.sp, color = pal.textMuted)
        result.rows.take(200).forEach { r ->
            val drill = result.groups[r]
            Column(Modifier.fillMaxWidth().then(if (drill != null) Modifier.clickable { openGroup = if (openGroup == r) null else r } else Modifier), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Divider()
                T(result.columns.first().value(r).ifBlank { "—" }, weight = FontWeight.SemiBold)
                T(result.columns.drop(1).joinToString(" · ") { t(it.label) + ": " + it.value(r).ifBlank { "—" } }, size = 12.sp, color = pal.textMuted)
                if (drill != null && openGroup == r) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    T(t("Related records"), size = 12.sp, weight = FontWeight.SemiBold)
                    drill.forEach { b -> T("• " + merchantCols.joinToString(" · ") { it.value(b).ifBlank { "—" } }, size = 12.sp) }
                }
            }
        }
        if (result.rows.size > 200) T(t.pick("يظهر أول 200 صف. صدّر الملف لرؤية الكل.", "Showing the first 200 rows. Export the file to see all."), size = 12.sp, color = pal.textMuted)
    }
}

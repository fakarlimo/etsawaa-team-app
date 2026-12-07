package com.etsawaa.mail.ui.staff

import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.staff.bool
import com.etsawaa.mail.staff.num
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.LocalNav
import com.etsawaa.mail.ui.app.LocalViewer
import com.etsawaa.mail.ui.app.Page
import com.etsawaa.mail.ui.kit.*
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Divider
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Pill
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

internal data class WorkActivity(val rows: List<JsonObject>, val prior: Set<String>) {
    fun counts(activities: List<JsonObject>): Triple<Int, Int, Int> {
        val added = activities.filter { it.str("kind") == "created" }.map { it.str("business_id") }.toSet()
        val worked = activities.filter { it.str("kind") != "created" }.map { it.str("business_id") }.toSet()
        val followed = worked.count { it in prior }
        return Triple(added.size, worked.size - followed, followed)
    }
}

@Composable
internal fun adminWorkActivity(day: String): WorkActivity? {
    val repo = LocalStaff.current
    val admin = LocalViewer.current.admin
    val revision by repo.revision.collectAsState()
    return produceState<WorkActivity?>(null, repo, admin, day, revision) {
        if (!admin) return@produceState
        value = runCatching {
            coroutineScope {
                val args = buildJsonObject { put("p_day", day) }
                val activity = async { repo.rpcRows("work_activity", args) }
                val prior = async { repo.rpcRows("work_activity_prior", args) }
                WorkActivity(activity.await(), prior.await().mapTo(hashSetOf()) { it.str("business_id") })
            }
        }.getOrNull()
    }.value
}

/** Admin items that need action, shown near the top of the home page. */
@Composable
internal fun AdminDashboardTop(merchants: List<JsonObject>, cycle: Cycle) {
    val t = tr()
    val nav = LocalNav.current
    val viewer = LocalViewer.current
    if (!viewer.admin) return
    val requests = rows("approval_requests").rows.count { it.str("status") == "pending" }
    val credits = rows("target_credits").rows.count { !it.bool("excluded") && !it.bool("settled") && it.strOrNull("reviewed_at") == null }
    val ratings = ratingSummary(cycle.id).count { it.str("status") in setOf("pending", "draft", "unapproved") || it.bool("needs_approval") }
    val reviews = merchants.count { it.str("status") == "initial_approval" }
    AppCard(padding = androidx.compose.foundation.layout.PaddingValues(start = 2.dp, end = 2.dp, top = 14.dp, bottom = 6.dp)) {
        SectionTitle(t.pick("يحتاج إلى انتباهك", "Needs your attention"), Modifier.padding(horizontal = 14.dp))
        @Composable fun row(title: String, count: Int, icon: androidx.compose.ui.graphics.vector.ImageVector, open: () -> Unit) = ListRow(title, onClick = open,
            leading = { Box(Modifier.size(40.dp).clip(RoundedCornerShape(13.dp)).background(pal.brandSoft), contentAlignment = Alignment.Center) { Icon(icon, null, Modifier.size(19.dp), tint = pal.brandActionText) } },
            trailing = {
                if (count > 0) Pill(count.toString(), pal.brandAction, androidx.compose.ui.graphics.Color.White) else Pill("0", pal.surfaceElevated, pal.textMuted)
                Icon(AppIcons.Chevron, null, Modifier.size(16.dp), tint = pal.textMuted)
            })
        if (viewer.can(Page.APPROVALS)) row(t("Employee requests"), requests, AppIcons.Check) { nav.open(Page.APPROVALS) }
        row(t.pick("تجار بانتظار المراجعة", "Merchants to review"), reviews, AppIcons.Store) { nav.tab(Page.MERCHANTS) }
        if (viewer.can(Page.RATINGS)) row(t.pick("تقييمات بانتظار الاعتماد", "Ratings awaiting approval"), ratings, AppIcons.Star) { nav.open(Page.RATINGS) }
        if (viewer.can(Page.CREDIT_REVIEW)) row(t.pick("مراجعة احتساب التجار", "Merchant credit review"), credits, AppIcons.Target) { nav.open(Page.CREDIT_REVIEW, cycle.id) }
    }
}

@Composable
internal fun AdminDashboard(merchants: List<JsonObject>, cycle: Cycle, date: String, id: String?) {
    val t = tr()
    val nav = LocalNav.current
    val viewer = LocalViewer.current
    if (!viewer.admin) return
    val requests = rows("approval_requests").rows.count { it.str("status") == "pending" }
    val statements = rows("statements").rows
    val cycles = rows("work_cycles").rows.associateBy { it.str("id") }
    val due = statements.filter { it.str("status") == "approved" && it.num("amount") > 0 }
        .mapNotNull { s ->
            val dateKey = if (s.str("kind") == "incentive") "incentive_due_on" else "salary_due_on"
            cycles[s.str("cycle_id")]?.strOrNull(dateKey)?.let { Triple(it, s.str("kind"), s.num("amount")) }
        }.groupBy { it.first to it.second }.toList().sortedBy { it.first.first }

    WorkStarts(date)
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SectionTitle(t.pick("الأرقام الرئيسية", "Key numbers"))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatTile(t("Merchants"), merchants.size.toString(), Modifier.weight(1f)) { nav.tab(Page.MERCHANTS) }
            StatTile(t.label("onboarded"), merchants.count { it.str("status") == "onboarded" }.toString(), Modifier.weight(1f), valueColor = StatusColors.green)
            StatTile(t.pick("طلبات معلقة", "Pending requests"), requests.toString(), Modifier.weight(1f))
        }
    }
    AppCard(onClick = { nav.tab(Page.MERCHANTS) }) {
        SectionTitle(t.pick("مسار التجار", "Merchant pipeline"))
        PipelineBar(merchants)
    }
    AcquisitionChart(merchants, LocalDate.parse(date))
    AppCard {
        SectionTitle(t.pick("المدفوعات القادمة", "Upcoming payments"))
        if (due.isEmpty()) T(t.pick("لا توجد مدفوعات معتمدة تنتظر الصرف.", "No approved payments awaiting payout."), size = 12.sp, color = pal.textMuted)
        due.take(4).forEach { (group, entries) ->
            val (payDay, kind) = group
            val target = if (kind == "incentive") Page.REWARD_RUN else Page.PAY_RUN
            if (viewer.can(target)) ListRow(t(target.titleKey), subtitle = day(payDay, t.arabic), onClick = { nav.open(target) },
                trailing = { T(money(entries.sumOf { it.third }, t.arabic), size = 13.sp, weight = FontWeight.Bold) })
        }
    }
    HomeThreads(merchants, id, admin = true)
}

@Composable
private fun WorkStarts(date: String) {
    val t = tr()
    val nav = LocalNav.current
    val profiles = rows("profiles").rows.filter { it.str("role") == Roles.EMPLOYEE }
    val employment = rows("employees").rows.associateBy { it.str("id") }
    val attendance = rows("attendance_records").rows.filter { it.str("day") == date }.associateBy { it.str("employee_id") }
    val activity = adminWorkActivity(date)
    val groups = activity?.rows.orEmpty().groupBy { it.str("author_id") }
    val people = profiles.filter { p ->
        p.str("id") in groups || (p.bool("active") && employment[p.str("id")]?.let {
            it.str("joined_on") <= date && (it.strOrNull("ended_on") ?: date) >= date
        } == true)
    }.sortedWith(compareBy({ groups[it.str("id")]?.firstOrNull()?.str("created_at") ?: "~" }, { it.str("full_name") }))
    AppCard {
        SectionTitle(t.pick("الفريق اليوم", "Team today"))
        if (activity == null) T(t.pick("بيانات النشاط غير متاحة", "Work activity unavailable"), size = 12.sp, color = pal.textMuted)
        else if (people.isEmpty()) T(t.pick("لا يوجد نشاط للموظفين اليوم.", "No staff activity today."), size = 12.sp, color = pal.textMuted)
        else people.forEachIndexed { index, person ->
            val id = person.str("id")
            val work = groups[id].orEmpty()
            val first = work.minByOrNull { it.str("created_at") }
            val (added, fresh, follow) = activity.counts(work)
            val growth = staffGrowth(id)
            if (index > 0) Divider()
            ListRow(
                person.str("full_name"),
                subtitle = first?.let { "${time(it.str("created_at"), t.arabic)} · ${it.str("business_name")}" }
                    ?: attendance[id]?.strOrNull("status")?.let(t::label) ?: t.pick("لم يبدأ العمل", "Not started"),
                leading = { Avatar(id, person.str("full_name"), 34.dp, path = person.strOrNull("avatar_path")) },
                onClick = { nav.open(Page.EMPLOYEE, id) },
                trailing = { if (growth != null) GrowthBadges(growth) },
            )
            T(t.pick("أضاف $added · جديد $fresh · تابع $follow", "Added $added · New $fresh · Followed up $follow"), size = 11.sp, color = pal.textMuted)
        }
    }
}

@Composable
private fun AcquisitionChart(merchants: List<JsonObject>, end: LocalDate) {
    val t = tr()
    val countByDay = merchants.groupingBy { it.strOrNull("added_on") ?: localDay(it.str("created_at"))?.toString() }.eachCount()
    val data = (6 downTo 0).map { offset -> end.minusDays(offset).let { it to (countByDay[it.toString()] ?: 0) } }
    val max = data.maxOf { it.second }.coerceAtLeast(1)
    AppCard {
        SectionTitle(t.pick("اكتساب التجار في آخر 7 أيام", "Merchant acquisition over the last 7 days"))
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Bottom) {
            data.forEach { (date, count) ->
                val label = "${day(date.toString(), t.arabic, false)}, $count"
                Column(Modifier.weight(1f).semantics(mergeDescendants = true) { contentDescription = label },
                    horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    T(count.toString(), size = 11.sp, weight = FontWeight.Bold)
                    Box(Modifier.fillMaxWidth().height((4 + 60f * count / max).dp).clip(RoundedCornerShape(6.dp)).background(if (count == max && count > 0) pal.brandAction else pal.brandSoft))
                    T(date.dayOfMonth.toString(), size = 10.sp, color = pal.textMuted)
                }
            }
        }
    }
}

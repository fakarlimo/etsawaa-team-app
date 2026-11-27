package com.etsawaa.mail.ui.staff

import androidx.compose.runtime.Composable
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.Page
import com.etsawaa.mail.ui.app.Route

/** Draws the page for a route. Every website page has a screen here. */
@Composable
fun PageHost(route: Route, notifUnread: Int) {
    val t = tr()
    val repo = LocalStaff.current
    when (route.page) {
        Page.HOME -> HomeScreen(notifUnread)
        Page.NOTIFICATIONS -> NotificationsScreen()
        Page.MERCHANTS -> BusinessListScreen("merchant")
        Page.SHIPPING -> BusinessListScreen("shipping")
        Page.PACKAGING -> BusinessListScreen("packaging")
        Page.MERCHANT -> BusinessScreen(route.arg)
        Page.CALENDAR -> CalendarScreen(route.arg)
        Page.ATTENDANCE -> AttendanceScreen()
        Page.MY_EARNINGS -> EarningsScreen("payroll")
        Page.PERFORMANCE -> EarningsScreen("incentive")
        Page.MY_RATING -> MyRatingScreen()
        Page.ACCOUNT -> MoreScreen()
        Page.RATINGS -> DailyRatingScreen()
        Page.APPROVALS -> ApprovalsScreen()
        Page.EMPLOYEES -> PeopleScreen()
        Page.EMPLOYEE -> PersonScreen(route.arg)
        Page.RECORD -> RecordDetailScreen(route.arg)
        Page.TEAMS -> RecordsScreen(RecordSpec("teams", t("Teams"), { r -> if (!t.arabic && r.strOrNull("name_en") != null) r.str("name_en") else r.str("name") },
            listOf(Col("leader_id", t("Sales manager"), Fmt.PERSON)), person = "leader_id", filter = { it.str("archived") != "true" }))
        Page.PAYROLL -> RecordsScreen(RecordSpec("compensation_rules", t("Salary management"), { r -> repo.name(r.strOrNull("employee_id")).takeIf { it != "—" } ?: t("Default") },
            listOf(Col("base_salary", t("Base salary"), Fmt.MONEY), Col("target", t("Target")), Col("effective_on", t("Effective from"), Fmt.DAY)),
            status = "pay_mode", person = "employee_id", sort = { it.sortedByDescending { r -> r.str("effective_on") } }))
        Page.PAY_RUN -> PayRunScreen("payroll")
        Page.REWARD_RUN -> PayRunScreen("incentive")
        Page.EXPENSES -> RecordsScreen(RecordSpec("expenses", t("Expenses"), { r -> r.str("name") },
            listOf(Col("amount", t("Amount"), Fmt.MONEY), Col("due_on", t("Due date"), Fmt.DAY)), status = "category", sort = { it.sortedByDescending { r -> r.str("due_on") } }))
        Page.SUBSCRIPTIONS -> RecordsScreen(RecordSpec("subscriptions", t("Subscriptions"), { r -> r.str("name") },
            listOf(Col("amount", t("Amount"), Fmt.MONEY), Col("renews_on", t("Renews on"), Fmt.DAY)), filter = { it.str("active") == "true" }, sort = { it.sortedBy { r -> r.str("renews_on") } }))
        Page.FINANCE -> RecordsScreen(RecordSpec("financial_obligations", t("Finance"), { r -> t(r.str("label")) },
            listOf(Col("amount", t("Amount"), Fmt.MONEY), Col("due_on", t("Due date"), Fmt.DAY)), status = "direction", person = "employee_id",
            filter = { it.str("voided") != "true" }, sort = { it.sortedByDescending { r -> r.str("due_on") } }))
        Page.REPORTS -> ReportsScreen()
        Page.USERS -> RecordsScreen(RecordSpec("profiles", t("Users"), { r -> r.str("full_name") },
            listOf(Col("email", t("Email")), Col("role", t("Role"), Fmt.STATUS)), status = "role", person = "id", sort = { it.sortedBy { r -> r.str("full_name") } }))
        Page.SETTINGS -> RecordsScreen(RecordSpec("system_settings", t("Settings"), { r -> t(humanize(r.str("key"))) }, emptyList(), sort = { it.sortedBy { r -> r.str("key") } }))
        Page.AUDIT -> RecordsScreen(RecordSpec("audit_logs", t("Audit log"), { r -> t(humanize(r.strOrNull("action") ?: "")) },
            listOf(Col("created_at", t("Date"), Fmt.DATETIME)), person = "actor_id"))
        Page.MAIL -> Unit
    }
}

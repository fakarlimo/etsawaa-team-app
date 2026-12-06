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
        Page.HOME, Page.DASHBOARD -> HomeScreen(notifUnread)
        Page.MY_PROFILE -> StaffProfileScreen(route.arg)
        Page.TEAM_SPACE -> if (route.arg == null) TeamSpace() else TeamEvent(route.arg)
        Page.TEAM_PEOPLE -> TeamPeople()
        Page.ANNOUNCEMENT -> if (route.arg == null) TeamAnnouncements() else TeamItem("announcement", route.arg)
        Page.TEAM_PHOTO -> route.arg?.let { TeamItem("photo", it) } ?: Unit
        Page.MY_STARS -> MyStarsScreen()
        Page.NOTIFICATIONS -> NotificationsScreen()
        Page.MERCHANTS -> BusinessListScreen("merchant", route.arg)
        Page.SHIPPING -> BusinessListScreen("shipping")
        Page.PACKAGING -> BusinessListScreen("packaging")
        Page.MERCHANT -> BusinessScreen(route.arg)
        Page.CALENDAR -> CalendarScreen(route.arg)
        Page.ATTENDANCE -> AttendanceScreen()
        Page.MY_EARNINGS -> EarningsScreen("payroll")
        Page.PERFORMANCE -> EarningsScreen("incentive")
        Page.MY_RATING -> MyRatingScreen()
        Page.ACCOUNT -> MoreScreen()
        Page.PROFILE_SETTINGS -> AccountScreen()
        Page.RATINGS -> DailyRatingScreen()
        Page.APPROVALS -> ApprovalsScreen()
        Page.MY_REQUESTS -> ApprovalsScreen(personal = true)
        Page.EMPLOYEES -> PeopleScreen()
        Page.EMPLOYEE -> PersonScreen(route.arg)
        Page.CREDIT_REVIEW -> CreditReviewScreen(route.arg)
        Page.COMPARE -> SupplierComparisonScreen(route.arg ?: "shipping")
        Page.RECORD -> RecordDetailScreen(route.arg)
        Page.TEAMS -> TeamsScreen()
        Page.WORKSPACE -> WorkspaceScreen(route.arg)
        Page.STARS_ADMIN -> StarsAdminScreen()
        Page.ADVANCES -> AdvancesHistoryScreen()
        Page.PAYROLL -> SalaryManagementScreen()
        Page.PAY_RUN -> PayRunScreen("payroll")
        Page.REWARD_RUN -> PayRunScreen("incentive")
        Page.EXPENSES -> FinanceManagementScreen("expenses")
        Page.SUBSCRIPTIONS -> FinanceManagementScreen("subscriptions")
        Page.FINANCE -> FinanceManagementScreen("financial_obligations")
        Page.REPORTS -> ReportsScreen()
        Page.USERS -> UsersScreen()
        Page.SETTINGS -> PortalSettingsScreen()
        Page.AUDIT -> RecordsScreen(RecordSpec("audit_logs", t("Audit log"), { r -> t(humanize(r.strOrNull("action") ?: "")) },
            listOf(Col("created_at", t("Date"), Fmt.DATETIME)), person = "actor_id"))
        Page.MAIL -> Unit
    }
}

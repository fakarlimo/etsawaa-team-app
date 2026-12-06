package com.etsawaa.mail.ui.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.vector.ImageVector
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.ui.kit.AppIcons

enum class Access { ALL, ADMIN, ADMINISTRATOR, HAS_PAY, NOT_PRIMARY }

enum class Group(val titleKey: String) { TEAM("Team"), WORK("Workspace"), STAFF("Staff"), FINANCE("Finance"), GENERAL("General"), ACCOUNT("Account") }

/**
 * Every page of the staff portal and the mail, with the same roles as the website menu (`src/app/App.tsx`).
 * [key] matches the website path so admin-controlled page permissions can name pages the same way on both.
 */
enum class Page(val key: String, val titleKey: String, val icon: ImageVector, val access: Access, val group: Group, val inMenu: Boolean = true) {
    HOME("", "Home", AppIcons.Home, Access.ALL, Group.TEAM, inMenu = false),
    MY_PROFILE("people", "My profile", AppIcons.User, Access.ALL, Group.TEAM),
    TEAM_SPACE("events", "Events", AppIcons.Image, Access.ALL, Group.TEAM),
    TEAM_PEOPLE("colleagues", "Colleagues", AppIcons.Users, Access.ALL, Group.TEAM),
    ANNOUNCEMENT("announcements", "Announcements", AppIcons.Bell, Access.ALL, Group.TEAM),
    TEAM_PHOTO("photos", "Photos", AppIcons.Image, Access.ALL, Group.TEAM, inMenu = false),
    MY_STARS("my-stars", "Stars & level", AppIcons.Star, Access.ALL, Group.STAFF),
    DASHBOARD("dashboard", "Dashboard", AppIcons.Chart, Access.ADMIN, Group.WORK),
    MERCHANTS("merchants", "Merchants", AppIcons.Store, Access.ALL, Group.WORK),
    SHIPPING("shipping", "Shipping", AppIcons.Truck, Access.ALL, Group.WORK),
    PACKAGING("packaging", "Packaging", AppIcons.Package, Access.ALL, Group.WORK),
    CALENDAR("calendar", "Calendar", AppIcons.Calendar, Access.ALL, Group.WORK),
    WORKSPACE("workspace", "Sales workspace", AppIcons.Chart, Access.ADMIN, Group.WORK),
    MAIL("mail", "Company mail", AppIcons.Mail, Access.ALL, Group.WORK),

    EMPLOYEES("employees", "Employees", AppIcons.Users, Access.ADMIN, Group.STAFF),
    TEAMS("teams", "Teams", AppIcons.Users, Access.ADMIN, Group.STAFF),
    ATTENDANCE("attendance", "Attendance", AppIcons.Clipboard, Access.ALL, Group.STAFF),
    RATINGS("ratings", "Daily rating", AppIcons.Star, Access.ADMIN, Group.STAFF),
    STARS_ADMIN("stars", "Stars", AppIcons.Star, Access.ADMIN, Group.STAFF),
    ADVANCES("advances", "Advance history", AppIcons.Wallet, Access.ADMINISTRATOR, Group.STAFF),
    PAYROLL("payroll", "Salary management", AppIcons.Wallet, Access.ADMIN, Group.STAFF),
    PERFORMANCE("performance", "Performance", AppIcons.Target, Access.ALL, Group.STAFF),
    APPROVALS("approvals", "Employee requests", AppIcons.Shield, Access.ADMIN, Group.STAFF),
    MY_REQUESTS("my-requests", "My requests", AppIcons.Shield, Access.ALL, Group.STAFF),
    MY_EARNINGS("my-earnings", "My earnings", AppIcons.Wallet, Access.HAS_PAY, Group.STAFF),
    MY_RATING("my-rating", "My rating", AppIcons.Star, Access.NOT_PRIMARY, Group.STAFF),

    PAY_RUN("pay-run", "Pay salaries", AppIcons.Banknote, Access.ADMIN, Group.FINANCE),
    REWARD_RUN("reward-run", "Pay rewards", AppIcons.Gift, Access.ADMIN, Group.FINANCE),
    EXPENSES("expenses", "Expenses", AppIcons.Card, Access.ADMIN, Group.FINANCE),
    SUBSCRIPTIONS("subscriptions", "Subscriptions", AppIcons.Repeat, Access.ADMIN, Group.FINANCE),
    FINANCE("finance", "Finance", AppIcons.Wallet, Access.ADMIN, Group.FINANCE),

    REPORTS("reports", "Reports", AppIcons.Chart, Access.ADMIN, Group.GENERAL),
    USERS("users", "Users", AppIcons.User, Access.ADMIN, Group.GENERAL),
    SETTINGS("settings", "Settings", AppIcons.Settings, Access.ADMIN, Group.GENERAL),
    AUDIT("audit", "Audit log", AppIcons.Activity, Access.ADMIN, Group.GENERAL),

    ACCOUNT("more", "More", AppIcons.Menu, Access.ALL, Group.ACCOUNT, inMenu = false),
    PROFILE_SETTINGS("profile", "Profile settings", AppIcons.Settings, Access.ALL, Group.ACCOUNT),
    NOTIFICATIONS("notifications", "Notifications", AppIcons.Bell, Access.ALL, Group.TEAM),

    // Detail pages opened from lists (not in menus).
    MERCHANT("merchant", "Merchants", AppIcons.Store, Access.ALL, Group.WORK, inMenu = false),
    EMPLOYEE("employee", "Employees", AppIcons.Users, Access.ADMIN, Group.STAFF, inMenu = false),
    CREDIT_REVIEW("credit-review", "Review merchants", AppIcons.Shield, Access.ADMIN, Group.FINANCE, inMenu = false),
    COMPARE("compare", "Compare", AppIcons.Chart, Access.ALL, Group.WORK, inMenu = false),
    RECORD("record", "Details", AppIcons.File, Access.ALL, Group.GENERAL, inMenu = false),
}

data class Route(val page: Page, val arg: String? = null)

/** Who is looking: role, primary admin, and pages hidden by the admin (future page permissions). */
data class Viewer(val role: String? = null, val isPrimary: Boolean = false, val hidden: Set<String> = emptySet(), val hasEmployeeRecord: Boolean = false) {
    val admin get() = Roles.isAdmin(role)
    val hasPay get() = role != null && (!admin || (!isPrimary && hasEmployeeRecord))
    fun can(page: Page): Boolean {
        if (page.key in hidden) return false
        return when (page.access) {
            Access.ALL -> true
            Access.ADMIN -> admin
            Access.ADMINISTRATOR -> role == Roles.ADMIN
            Access.HAS_PAY -> hasPay
            Access.NOT_PRIMARY -> !isPrimary
        }
    }
}

/** A tiny back stack. Tabs reset it; detail pages push onto it. */
class Nav(start: Route) {
    val stack = mutableStateListOf(start)
    val current: Route get() = stack.last()
    val guards = androidx.compose.runtime.mutableStateMapOf<Any, LeaveGuard>()
    val pending = androidx.compose.runtime.mutableStateOf<(() -> Unit)?>(null)
    val dirty: Boolean get() = guards.values.any { it.dirty() }
    fun request(action: () -> Unit) { if (dirty) pending.value = action else action() }
    fun open(page: Page, arg: String? = null) = request { stack.add(Route(page, arg)) }
    fun tab(page: Page) = request { stack.clear(); stack.add(Route(page)) }
    fun back(): Boolean = if (stack.size > 1) { request { stack.removeAt(stack.lastIndex) }; true } else false
    suspend fun discardAndContinue() {
        if (guards.values.any { it.busy() }) return
        val action = pending.value ?: return
        guards.values.toList().filter { it.dirty() }.forEach { it.discard() }
        pending.value = null
        action()
    }
}

val LocalNav = staticCompositionLocalOf { Nav(Route(Page.HOME)) }
val LocalViewer = staticCompositionLocalOf { Viewer() }

@Composable
fun canOpen(page: Page): Boolean = LocalViewer.current.can(page)

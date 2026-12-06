package com.etsawaa.mail.ui.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.FullScreenMessage
import com.etsawaa.mail.ui.kit.RoundIcon
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.launch

/** True on tablets, unfolded foldables and phones in landscape: a side rail replaces the bottom bar. */
@Composable
fun isWide(): Boolean {
    val c = LocalConfiguration.current
    return c.screenWidthDp >= 600 || (c.screenWidthDp > c.screenHeightDp && c.screenWidthDp >= 560)
}

val TABS = listOf(Page.HOME, Page.MERCHANTS, Page.CALENDAR, Page.MAIL, Page.ACCOUNT)

/** Space screens leave at the bottom for the floating bar on phones. */
val BottomBarSpace: Dp = 104.dp

@Composable
fun MainShell(mailUnread: Int, notifUnread: Int, pageContent: @Composable (Route) -> Unit) {
    val nav = LocalNav.current
    UnsavedChangesDialog(nav)
    val wide = isWide()
    val context = androidx.compose.ui.platform.LocalContext.current
    BackHandler(enabled = nav.stack.size > 1 || nav.dirty) {
        if (!nav.back()) nav.request {
            generateSequence(context) { (it as? android.content.ContextWrapper)?.baseContext }.filterIsInstance<android.app.Activity>().firstOrNull()?.finish()
        }
    }
    val route = nav.current
    val activeTab = TABS.firstOrNull { it == route.page } ?: tabFor(nav.stack.first().page)
    Box(Modifier.fillMaxSize().background(pal.surfaceBackground)) {
        if (wide) {
            Row(Modifier.fillMaxSize()) {
                SideRail(activeTab, mailUnread, notifUnread)
                Box(Modifier.weight(1f).fillMaxHeight()) { Gate(route, pageContent) }
            }
        } else {
            Gate(route, pageContent)
            FloatingTabBar(activeTab, mailUnread, Modifier.align(Alignment.BottomCenter))
        }
    }
}

private fun tabFor(page: Page): Page = when (page) {
    Page.HOME, Page.MERCHANTS, Page.CALENDAR, Page.MAIL -> page
    else -> Page.ACCOUNT
}

@Composable
private fun Gate(route: Route, content: @Composable (Route) -> Unit) {
    val t = tr()
    if (!LocalViewer.current.can(route.page)) {
        val nav = LocalNav.current
        FullScreenMessage(
            t.pick("ليس لديك صلاحية", "No permission"),
            t.pick("ليس لديك صلاحية لفتح هذه الصفحة.", "You do not have permission to open this page."),
            AppIcons.Lock,
            t.pick("الرجوع للرئيسية", "Back to home"),
        ) { nav.tab(Page.HOME) }
    } else if(route.page==Page.MAIL)content(route) else FoldSafeContent { content(route) }
}

@Composable
private fun tabLabel(page: Page): String {
    val t = tr()
    return when (page) {
        Page.HOME -> t.pick("الرئيسية", "Home")
        Page.MERCHANTS -> t("Merchants")
        Page.CALENDAR -> t.pick("المواعيد", "Appointments")
        Page.MAIL -> t.pick("البريد", "Mail")
        else -> t.pick("المزيد", "More")
    }
}

@Composable
private fun FloatingTabBar(active: Page, mailUnread: Int, modifier: Modifier = Modifier) {
    val nav = LocalNav.current
    Box(modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).padding(start = 14.dp, end = 14.dp, bottom = 12.dp)) {
        Row(
            Modifier.fillMaxWidth().height(64.dp).shadow(14.dp, RoundedCornerShape(999.dp)).clip(RoundedCornerShape(999.dp))
                .background(pal.navBar).padding(6.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            TABS.forEach { page ->
                val on = page == active
                val label = tabLabel(page)
                Surface(
                    onClick = { nav.tab(page) },
                    shape = RoundedCornerShape(999.dp),
                    color = if (on) pal.brandAction else Color.Transparent,
                    contentColor = if (on) Color.White else pal.navInactive,
                    modifier = Modifier.height(52.dp).weight(1f).semantics { contentDescription = label },
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Row(Modifier.padding(horizontal = if (on) 16.dp else 0.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Icon(if (page == Page.ACCOUNT) AppIcons.Menu else page.icon, null, Modifier.size(22.dp))
                            if (on && androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp >= 380) T(label, size = 13.sp, weight = FontWeight.Bold, color = Color.White, maxLines = 1)
                        }
                        if (page == Page.MAIL && mailUnread > 0) Box(
                            Modifier.align(Alignment.TopStart).padding(4.dp).size(18.dp).clip(CircleShape).background(pal.accent),
                            contentAlignment = Alignment.Center,
                        ) { T(if (mailUnread > 99) "99" else mailUnread.toString(), size = 9.sp, weight = FontWeight.Bold, color = pal.onAccent) }
                    }
                }
            }
        }
    }
}

@Composable
private fun SideRail(active: Page, mailUnread: Int, notifUnread: Int) {
    val nav = LocalNav.current
    Column(
        Modifier.fillMaxHeight().width(92.dp).verticalScroll(rememberScrollState()).background(pal.navBar).windowInsetsPadding(WindowInsets.statusBars).windowInsetsPadding(WindowInsets.navigationBars).padding(vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        TABS.forEach { page ->
            val on = page == active
            Surface(
                onClick = { nav.tab(page) },
                shape = RoundedCornerShape(20.dp),
                color = if (on) pal.brandAction else Color.Transparent,
                contentColor = if (on) Color.White else pal.navInactive,
                modifier = Modifier.width(76.dp),
            ) {
                Column(Modifier.padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Box {
                        Icon(if (page == Page.ACCOUNT) AppIcons.Menu else page.icon, null, Modifier.size(22.dp))
                        if (page == Page.MAIL && mailUnread > 0) Box(Modifier.align(Alignment.TopEnd).size(8.dp).clip(CircleShape).background(pal.accent))
                    }
                    T(tabLabel(page), size = 11.sp, weight = FontWeight.Bold, color = if (on) Color.White else pal.navInactive, maxLines = 1)
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        RoundIcon(AppIcons.Bell, tr().pick("الإشعارات", "Notifications"), { nav.open(Page.NOTIFICATIONS) }, onHero = true, badge = notifUnread)
    }
}

/**
 * Standard page frame for inner pages: paper background, back button (when there is somewhere to go back),
 * title, theme and language buttons, pull to refresh, and space for the floating bar.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PageFrame(
    title: String,
    subtitle: String? = null,
    onRefresh: (suspend () -> Unit)? = null,
    actions: @Composable () -> Unit = {},
    floating: @Composable (Modifier) -> Unit = {},
    content: LazyListScope.() -> Unit,
) {
    val nav = LocalNav.current
    val appActions = LocalAppActions.current
    androidx.compose.runtime.SideEffect { appActions.statusBarHero(false) }
    val t = tr()
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val wide = isWide()
    Box(Modifier.fillMaxSize().background(pal.surfaceBackground)) {
        Column(Modifier.fillMaxSize().imePadding()) {
            Row(
                Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (nav.stack.size > 1) RoundIcon(AppIcons.Back, t.pick("رجوع", "Back"), { nav.back() })
                Column(Modifier.weight(1f)) {
                    T(title, size = 22.sp, weight = FontWeight.Bold, maxLines = 1)
                    if (!subtitle.isNullOrBlank()) T(subtitle, size = 12.sp, color = pal.textMuted, maxLines = 1)
                }
                actions()
                ThemeLangButtons()
            }
            val list: @Composable () -> Unit = {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                LazyColumn(
                    Modifier.widthIn(max = 960.dp).fillMaxSize().safeDrawingPadding(),
                    contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 6.dp, bottom = if (wide) 32.dp else BottomBarSpace + 16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    content = content,
                )
                }
            }
            if (onRefresh != null) {
                PullToRefreshBox(refreshing, { scope.launch { refreshing = true; runCatching { onRefresh() }; refreshing = false } }, Modifier.fillMaxSize()) { list() }
            } else list()
        }
        floating(Modifier.align(Alignment.BottomStart).windowInsetsPadding(WindowInsets.navigationBars).padding(start = 16.dp, end = 16.dp, bottom = if (wide) 20.dp else BottomBarSpace))
    }
}

/** Content block helper for LazyColumn items that should stay readable on wide screens. */
fun LazyListScope.block(content: @Composable ColumnScope.() -> Unit) {
    item { Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp), content = content) }
}

@Composable
fun ProvideNav(nav: Nav, viewer: Viewer, content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalNav provides nav, LocalViewer provides viewer, content = content)
}

package com.etsawaa.mail.ui.app

import kotlinx.datetime.*
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeChild
import dev.chrisbanes.haze.haze
import com.etsawaa.mail.platform.*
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
    val width = screenWidthDp()
    val height = screenHeightDp()
    return width >= 600 || (width > height && width >= 560)
}

/** Bottom bar tabs. Admins (administrator / sales manager) also get the sales workspace. */
val TABS = listOf(Page.HOME, Page.MERCHANTS, Page.CALENDAR, Page.MAIL, Page.ACCOUNT)

@Composable
fun tabsFor(viewer: Viewer): List<Page> =
    if (viewer.can(Page.WORKSPACE)) listOf(Page.HOME, Page.MERCHANTS, Page.WORKSPACE, Page.CALENDAR, Page.MAIL, Page.ACCOUNT) else TABS

/** Space screens leave at the bottom for the floating bar on phones. */
val BottomBarSpace: Dp = 84.dp

/** Shared blur source for the iPhone glass bars (null on Android: solid bars). */
val LocalGlass = staticCompositionLocalOf<HazeState?> { null }

/** iPhone glass: blurred, tinted backdrop of whatever scrolls underneath. Android: solid colour. */
@Composable
fun Modifier.glass(shape: Shape, solid: Color, tint: Color = solid): Modifier {
    val state = LocalGlass.current
    return if (isIosPlatform && state != null) this
        .clip(shape)
        .hazeChild(state, HazeStyle(backgroundColor = pal.surfaceBackground, tints = listOf(HazeTint(tint.copy(alpha = if (pal.isDark) 0.62f else 0.70f))), blurRadius = 26.dp, noiseFactor = 0f))
        .border(0.6.dp, Color.White.copy(alpha = if (pal.isDark) 0.14f else 0.55f), shape)
    else this.clip(shape).background(solid)
}

@Composable
fun MainShell(mailUnread: Int, notifUnread: Int, pageContent: @Composable (Route) -> Unit) {
    val nav = LocalNav.current
    UnsavedChangesDialog(nav)
    val wide = isWide()
    val context = rememberPlatformUi()
    BackHandler(enabled = nav.stack.size > 1 || nav.dirty) {
        if (!nav.back()) nav.request {
            context.finish()
        }
    }
    val tabs = tabsFor(LocalViewer.current)
    val route = nav.current
    val activeTab = tabs.firstOrNull { it == route.page } ?: tabFor(nav.stack.first().page, tabs)
    val glass = remember { HazeState() }
    val nativeTabs = LocalNativeTabs.current
    androidx.compose.runtime.DisposableEffect(nativeTabs, wide) {
        if (wide) nativeTabs?.hide()
        onDispose { nativeTabs?.hide() }
    }
    CompositionLocalProvider(LocalGlass provides glass, LocalNativeTabs provides if (wide) null else nativeTabs) {
        Box(Modifier.fillMaxSize().background(pal.surfaceBackground)) {
            if (wide) {
                Row(Modifier.fillMaxSize()) {
                    SideRail(tabs, activeTab, mailUnread, notifUnread)
                    Box(Modifier.weight(1f).fillMaxHeight()) { AnimatedPages(nav, pageContent) }
                }
            } else {
                Box(Modifier.fillMaxSize().then(if (isIosPlatform) Modifier.haze(glass) else Modifier)) { AnimatedPages(nav, pageContent) }
                val native = LocalNativeTabs.current
                if (native == null) FloatingTabBar(tabs, activeTab, mailUnread, Modifier.align(Alignment.BottomCenter))
                else {
                    val labels = tabs.map { tabLabel(it) }
                    androidx.compose.runtime.SideEffect {
                        native.onSelect = { key -> tabs.firstOrNull { it.name == key }?.let { page -> if (page != activeTab || nav.stack.size > 1) nav.tab(page) } }
                        native.show(tabs.map { it.name }, labels, activeTab.name, mailUnread)
                    }
                }
            }
        }
    }
}

private fun tabFor(page: Page, tabs: List<Page>): Page = when {
    page in tabs -> page
    else -> Page.ACCOUNT
}

/** Pages slide in like iOS (push from the reading-end edge, pop back), tabs cross-fade. */
@Composable
private fun AnimatedPages(nav: Nav, content: @Composable (Route) -> Unit) {
    val rtl = LocalLayoutDirection.current == LayoutDirection.Rtl
    val edge = if (rtl) -1 else 1
    val spec = tween<IntOffset>(320, easing = FastOutSlowInEasing)
    AnimatedContent(
        targetState = nav.stack.size to nav.current,
        transitionSpec = {
            val forward = targetState.first > initialState.first
            val back = targetState.first < initialState.first
            when {
                forward -> (slideInHorizontally(spec) { it * edge } + fadeIn(tween(220))) togetherWith
                    (slideOutHorizontally(spec) { -it * edge / 4 } + fadeOut(tween(220)))
                back -> ((slideInHorizontally(spec) { -it * edge / 4 } + fadeIn(tween(220))) togetherWith
                    (slideOutHorizontally(spec) { it * edge } + fadeOut(tween(260)))).apply { targetContentZIndex = -1f }
                else -> fadeIn(tween(200)) togetherWith fadeOut(tween(140))
            }
        },
        label = "pages",
    ) { (_, route) -> Gate(route, content) }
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
        Page.WORKSPACE -> t.pick("المبيعات", "Sales")
        Page.CALENDAR -> t.pick("المواعيد", "Appointments")
        Page.MAIL -> t.pick("البريد", "Mail")
        else -> t.pick("المزيد", "More")
    }
}

private fun tabIcon(page: Page) = when (page) {
    Page.ACCOUNT -> AppIcons.Menu
    Page.WORKSPACE -> AppIcons.Users
    else -> page.icon
}

/** Design 4 docked bar: full width, hairline on top, equal centred items; the active icon sits in a soft red pill. */
@Composable
private fun FloatingTabBar(tabs: List<Page>, active: Page, mailUnread: Int, modifier: Modifier = Modifier) {
    val nav = LocalNav.current
    Column(modifier.fillMaxWidth().glass(RoundedCornerShape(0.dp), pal.navBar)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(pal.borderSubtle))
        Row(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.navigationBars).height(66.dp).padding(horizontal = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            tabs.forEach { page ->
                val on = page == active
                val label = tabLabel(page)
                val tint by animateColorAsState(if (on) pal.brandActionText else pal.navInactive, tween(180), label = "tab")
                val pill by animateColorAsState(if (on) pal.brandSoft else Color.Transparent, tween(180), label = "pill")
                Column(
                    Modifier.weight(1f).fillMaxHeight()
                        .clickable(role = Role.Tab, interactionSource = remember { MutableInteractionSource() }, indication = null) { if (!on || nav.stack.size > 1) nav.tab(page) }
                        .semantics { contentDescription = label; selected = on },
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp, Alignment.CenterVertically),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Box(Modifier.size(width = 50.dp, height = 32.dp).clip(RoundedCornerShape(12.dp)).background(pill), contentAlignment = Alignment.Center) {
                            Icon(tabIcon(page), null, Modifier.size(22.dp), tint = tint)
                        }
                        if (page == Page.MAIL && mailUnread > 0) Box(
                            Modifier.align(Alignment.TopEnd).offset(x = 2.dp, y = (-5).dp).height(18.dp).widthIn(min = 18.dp).clip(CircleShape).background(pal.brandAction).padding(horizontal = 4.dp),
                            contentAlignment = Alignment.Center,
                        ) { T(if (mailUnread > 99) "99+" else mailUnread.toString(), size = 10.sp, weight = FontWeight.ExtraBold, color = Color.White, maxLines = 1) }
                    }
                    T(label, size = 11.sp, weight = if (on) FontWeight.Bold else FontWeight.Medium, color = tint, maxLines = 1, align = TextAlign.Center)
                }
            }
        }
    }
}

@Composable
private fun SideRail(tabs: List<Page>, active: Page, mailUnread: Int, notifUnread: Int) {
    val nav = LocalNav.current
    Column(
        Modifier.fillMaxHeight().width(92.dp).verticalScroll(rememberScrollState()).background(pal.navBar).windowInsetsPadding(WindowInsets.statusBars).windowInsetsPadding(WindowInsets.navigationBars).padding(vertical = 14.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        tabs.forEach { page ->
            val on = page == active
            Surface(
                onClick = { nav.tab(page) },
                shape = RoundedCornerShape(20.dp),
                color = if (on) pal.brandSoft else Color.Transparent,
                contentColor = if (on) pal.brandActionText else pal.navInactive,
                modifier = Modifier.width(76.dp),
            ) {
                Column(Modifier.padding(vertical = 10.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Box {
                        Icon(tabIcon(page), null, Modifier.size(22.dp))
                        if (page == Page.MAIL && mailUnread > 0) Box(Modifier.align(Alignment.TopEnd).size(8.dp).clip(CircleShape).background(pal.brandAction))
                    }
                    T(tabLabel(page), size = 11.sp, weight = FontWeight.Bold, color = if (on) pal.brandActionText else pal.navInactive, maxLines = 1)
                }
            }
        }
        Spacer(Modifier.height(12.dp))
        RoundIcon(AppIcons.Bell, tr().pick("الإشعارات", "Notifications"), { nav.open(Page.NOTIFICATIONS) }, badge = notifUnread)
    }
}

/**
 * Standard page frame (design 4): logo-red header with back button, title, actions, theme and
 * language buttons; the page content scrolls in a sheet with rounded top corners under it.
 * [hero] adds summary content (numbers, a ring) inside the red header.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PageFrame(
    title: String,
    subtitle: String? = null,
    onRefresh: (suspend () -> Unit)? = null,
    actions: @Composable () -> Unit = {},
    floating: @Composable (Modifier) -> Unit = {},
    hero: (@Composable ColumnScope.() -> Unit)? = null,
    content: LazyListScope.() -> Unit,
) {
    val nav = LocalNav.current
    val appActions = LocalAppActions.current
    androidx.compose.runtime.SideEffect { appActions.statusBarHero(true) }
    val t = tr()
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    val wide = isWide()
    Column(Modifier.fillMaxSize().background(pal.hero)) {
        Column(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars)
                .padding(start = 18.dp, end = 18.dp, top = 8.dp, bottom = if (hero != null) 22.dp else 18.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
          CompositionLocalProvider(com.etsawaa.mail.ui.kit.LocalOnHero provides true) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (nav.stack.size > 1) RoundIcon(AppIcons.Back, t.pick("رجوع", "Back"), { nav.back() }, onHero = true)
                Column(Modifier.weight(1f)) {
                    T(title, size = 22.sp, weight = FontWeight.ExtraBold, color = pal.heroText, maxLines = 1)
                    if (!subtitle.isNullOrBlank()) T(subtitle, size = 13.sp, color = pal.heroMuted, maxLines = 1)
                }
                actions()
                if (nav.stack.size <= 1) ThemeLangButtons(onHero = true)
            }
            hero?.invoke(this)
          }
        }
        Box(
            Modifier.weight(1f).fillMaxWidth()
                .clip(RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp))
                .background(pal.surfaceBackground),
        ) {
            val list: @Composable () -> Unit = {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
                    LazyColumn(
                        Modifier.widthIn(max = 960.dp).fillMaxSize().imePadding(),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 20.dp, bottom = if (wide) 32.dp else BottomBarSpace + 20.dp),
                        verticalArrangement = Arrangement.spacedBy(14.dp),
                        content = content,
                    )
                }
            }
            if (onRefresh != null) {
                PullToRefreshBox(refreshing, { scope.launch { refreshing = true; runCatching { onRefresh() }; refreshing = false } }, Modifier.fillMaxSize()) { list() }
            } else list()
            floating(Modifier.align(Alignment.BottomStart).windowInsetsPadding(WindowInsets.navigationBars).padding(start = 16.dp, end = 16.dp, bottom = if (wide) 20.dp else BottomBarSpace))
        }
    }
}

/** Content block helper for LazyColumn items that should stay readable on wide screens. */
fun LazyListScope.block(content: @Composable ColumnScope.() -> Unit) {
    item { Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(14.dp), content = content) }
}

@Composable
fun ProvideNav(nav: Nav, viewer: Viewer, content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalNav provides nav, LocalViewer provides viewer, content = content)
}

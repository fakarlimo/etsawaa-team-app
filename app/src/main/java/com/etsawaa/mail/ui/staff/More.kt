package com.etsawaa.mail.ui.staff

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.app.NotificationManagerCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import com.etsawaa.mail.BuildConfig
import com.etsawaa.mail.staff.Roles
import com.etsawaa.mail.staff.StaffException
import com.etsawaa.mail.staff.bool
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.str
import com.etsawaa.mail.staff.strOrNull
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.app.Group
import com.etsawaa.mail.ui.app.LocalAccountExtras
import com.etsawaa.mail.ui.app.LocalAppActions
import com.etsawaa.mail.ui.app.LocalNav
import com.etsawaa.mail.ui.app.LocalViewer
import com.etsawaa.mail.ui.app.Page
import com.etsawaa.mail.ui.app.PageFrame
import com.etsawaa.mail.ui.kit.AppCard
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.BtnKind
import com.etsawaa.mail.ui.kit.ChipRow
import com.etsawaa.mail.ui.kit.Divider
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.Field
import com.etsawaa.mail.ui.kit.ListRow
import com.etsawaa.mail.ui.kit.Notice
import com.etsawaa.mail.ui.kit.Pill
import com.etsawaa.mail.ui.kit.SectionTitle
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.io.ByteArrayOutputStream
import java.util.UUID

@Composable
fun MoreScreen() {
    val t = tr()
    val nav = LocalNav.current
    val viewer = LocalViewer.current
    val me = profile()
    var query by rememberSaveable { mutableStateOf("") }
    val groups = listOf(Group.TEAM, Group.WORK, Group.STAFF, Group.FINANCE, Group.GENERAL, Group.ACCOUNT)
    val pinned = setOf(Page.MERCHANTS, Page.CALENDAR, Page.MAIL)
    val destinations = Page.entries.filter { page ->
        page.inMenu && page !in pinned && viewer.can(page) && t(page.titleKey).contains(query.trim(), ignoreCase = true)
    }
    PageFrame(t.pick("المزيد", "More")) {
        if (viewer.can(Page.PROFILE_SETTINGS) && query.isBlank()) item {
            AppCard(onClick = { nav.open(Page.PROFILE_SETTINGS) }, color = pal.hero) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Avatar(me?.str("id"), me?.str("full_name").orEmpty(), 40.dp, path = me?.strOrNull("avatar_path"))
                    Column(Modifier.weight(1f)) {
                        T(me?.str("full_name").orEmpty(), size = 16.sp, weight = FontWeight.Bold, color = pal.heroText, maxLines = 1)
                        T(me?.strOrNull("job_title") ?: t.label(me?.str("role").orEmpty()), size = 12.sp, color = pal.heroMuted)
                    }
                    Icon(AppIcons.Chevron, null, Modifier.size(16.dp), tint = pal.heroMuted)
                }
            }
        }
        item { Field(query, { query = it }, t.pick("ابحث عن صفحة", "Find a page")) }
        if (destinations.isEmpty()) item {
            com.etsawaa.mail.ui.kit.EmptyState(t.pick("لا توجد صفحات مطابقة", "No matching pages"), icon = AppIcons.Search)
        }
        groups.forEach { group ->
            val pages = destinations.filter { it.group == group }
            if (pages.isNotEmpty()) item(key = group.name) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    T(t(group.titleKey), Modifier.padding(horizontal = 4.dp), size = 12.sp, weight = FontWeight.Bold, color = pal.textMuted)
                    AppCard(padding = PaddingValues(0.dp)) {
                        Column {
                            pages.forEachIndexed { index, page ->
                                if (index > 0) Divider()
                                val restricted = page.access in setOf(com.etsawaa.mail.ui.app.Access.ADMIN, com.etsawaa.mail.ui.app.Access.ADMINISTRATOR)
                                ListRow(t(page.titleKey), onClick = { nav.open(page) }, leading = {
                                    Box(
                                        Modifier.size(28.dp).clip(RoundedCornerShape(8.dp)).background(if (restricted) pal.statusInfoSoft else pal.brandSoft),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Icon(page.icon, null, Modifier.size(16.dp), tint = if (restricted) pal.statusInfo else pal.brandActionText)
                                    }
                                }, trailing = { Icon(AppIcons.Chevron, null, Modifier.size(16.dp), tint = pal.textMuted) })
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun AccountScreen() {
    val t = tr()
    val repo = LocalStaff.current
    val nav = LocalNav.current
    val extras = LocalAccountExtras.current
    val me = profile()
    val growth = staffGrowth(me?.str("id"))
    var section by rememberSaveable { mutableStateOf("menu") }
    when (section) {
        "personal" -> { PersonalDetails { section = "menu" }; return }
        "security" -> { SecurityPage { section = "menu" }; return }
        "preferences" -> { PreferencesPage { section = "menu" }; return }
        "payout" -> { MyPayoutMethods { section = "menu" }; return }
    }
    PageFrame(t.pick("حسابي والإعدادات", "Account & settings"), onRefresh = { repo.refreshAll() }) {
        item {
            AppCard(color = pal.hero) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Avatar(me?.str("id"), me?.str("full_name").orEmpty(), 46.dp, path = me?.strOrNull("avatar_path"))
                    Column(Modifier.weight(1f)) {
                        T(me?.str("full_name").orEmpty(), color = pal.heroText, size = 17.sp, weight = FontWeight.Bold)
                        T(me?.str("email").orEmpty(), color = pal.heroMuted, size = 12.sp)
                    }
                }
                growth?.let { GrowthBadges(it, onHero = true) }
            }
        }
        item { SiteAccountCard(me) }
        item {
            AppCard(padding = PaddingValues(vertical = 6.dp)) {
                T(t.pick("حساب الموظفين (Hug)", "Hug account"), Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 6.dp), size = 12.sp, weight = FontWeight.Bold, color = pal.textMuted)
                ListRow(t("Personal details"), onClick = { section = "personal" }, leading = { Icon(AppIcons.User, null, Modifier.size(22.dp), tint = pal.brandActionText) })
                Divider()
                ListRow(t("Security"), subtitle = t.pick("كلمات المرور والتحقق بخطوتين", "Passwords and two-factor"), onClick = { section = "security" }, leading = { Icon(AppIcons.Shield, null, Modifier.size(22.dp), tint = pal.brandActionText) })
                Divider()
                ListRow(t("Preferences"), subtitle = t.pick("اللغة والمظهر والإشعارات", "Language, appearance and notifications"), onClick = { section = "preferences" }, leading = { Icon(AppIcons.Settings, null, Modifier.size(22.dp), tint = pal.brandActionText) })
                if (LocalViewer.current.hasPay) {
                    Divider()
                    ListRow(t.pick("طرق استلام المال", "Payout methods"), onClick = { section = "payout" }, leading = { Icon(AppIcons.Wallet, null, Modifier.size(22.dp), tint = pal.brandActionText) })
                }
                Divider()
                ListRow(t.pick("إعدادات البريد", "Mail settings"), subtitle = t.pick("الاسم الظاهر والتوقيع والرد التلقائي", "Display name, signature and auto-reply"), onClick = { extras.openMailSettings(); nav.tab(Page.MAIL) },
                    leading = { Icon(AppIcons.Mail, null, Modifier.size(22.dp), tint = pal.brandActionText) })
            }
        }
        item { LinkedAccounts() }
        item { HealthCard() }
        extras.updateVersion?.let { item { UpdateCard() } }
        item { T(t.pick("الإصدار ${BuildConfig.VERSION_NAME}", "Version ${BuildConfig.VERSION_NAME}"), Modifier.fillMaxWidth(), size = 12.sp, color = pal.textMuted, align = androidx.compose.ui.text.style.TextAlign.Center) }
    }
}


@Composable
private fun LinkedAccounts() {
    val t = tr()
    val extras = LocalAccountExtras.current
    val me = profile()
    var confirm by remember { mutableStateOf<String?>(null) }
    AppCard {
        SectionTitle(t.pick("الحسابات المربوطة", "Linked accounts"))
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.weight(1f)) {
                T(t.pick("بوابة الموظفين", "Staff portal"), size = 14.sp, weight = FontWeight.Bold)
                T(me?.str("email").orEmpty(), size = 12.sp, color = pal.textMuted)
            }
            Btn(t.pick("فصل", "Unlink"), { confirm = "staff" }, kind = BtnKind.Danger, height = 40.dp)
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Column(Modifier.weight(1f)) {
                T(t.pick("البريد", "Mail"), size = 14.sp, weight = FontWeight.Bold)
                T(extras.mailEmail, size = 12.sp, color = pal.textMuted)
            }
            Btn(t.pick("فصل", "Unlink"), { confirm = "mail" }, kind = BtnKind.Danger, height = 40.dp)
        }
        T(t.pick("عند فصل أي حساب يرجع التطبيق لشاشة الربط حتى تربطه من جديد.", "Unlinking either account returns to the linking screen until you link it again."), size = 12.sp, color = pal.textMuted)
        confirm?.let { which ->
            Notice(t.pick("هل تريد فصل هذا الحساب من التطبيق؟ لن تصلك إشعاراته حتى تربطه من جديد.", "Unlink this account from the app? You will not get its notifications until you link it again."), warning = true)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Btn(t("Cancel"), { confirm = null }, Modifier.weight(1f), kind = BtnKind.Outline, height = 44.dp)
                Btn(t.pick("فصل", "Unlink"), { confirm = null; if (which == "staff") extras.onStaffSignOut() else extras.onMailSignOut() }, Modifier.weight(1f), kind = BtnKind.Primary, height = 44.dp)
            }
        }
    }
}

// ---------- notifications and battery health ----------

@SuppressLint("BatteryLife")
@Composable
fun HealthCard() {
    val t = tr()
    val context = LocalContext.current
    var tick by remember { mutableIntStateOf(0) }
    val owner = LocalLifecycleOwner.current
    androidx.compose.runtime.DisposableEffect(owner) {
        val observer = LifecycleEventObserver { _, e -> if (e == Lifecycle.Event.ON_RESUME) tick++ }
        owner.lifecycle.addObserver(observer)
        onDispose { owner.lifecycle.removeObserver(observer) }
    }
    val notificationsOn = remember(tick) { NotificationManagerCompat.from(context).areNotificationsEnabled() }
    val batteryFree = remember(tick) { (context.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(context.packageName) }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { tick++ }
    if (notificationsOn && batteryFree) return
    AppCard(color = pal.statusWarningSoft) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Icon(AppIcons.Bell, null, Modifier.size(22.dp), tint = pal.statusWarning)
            T(t.pick("حتى تصلك الإشعارات فورًا حتى والتطبيق مغلق", "So notifications arrive instantly, even with the app closed"), Modifier.weight(1f), size = 14.sp, weight = FontWeight.Bold, color = pal.statusWarning)
        }
        if (!notificationsOn) Btn(t.pick("السماح بالإشعارات", "Allow notifications"), {
            if (Build.VERSION.SDK_INT >= 33) permission.launch(Manifest.permission.POST_NOTIFICATIONS)
            else context.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
        }, Modifier.fillMaxWidth(), height = 46.dp, icon = AppIcons.Bell)
        if (!batteryFree) {
            T(t.pick("استثنِ التطبيق من توفير البطارية حتى لا يوقف الهاتف الإشعارات.", "Exclude the app from battery saving so the phone does not stop notifications."), size = 13.sp, color = pal.statusWarning)
            Btn(t.pick("استثناء من توفير البطارية", "Exclude from battery saving"), {
                runCatching { context.startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:${context.packageName}"))) }
                    .onFailure { context.startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)) }
            }, Modifier.fillMaxWidth(), kind = BtnKind.Dark, height = 46.dp, icon = AppIcons.Battery)
            val brand = Build.MANUFACTURER.lowercase()
            if (brand in setOf("xiaomi", "redmi", "poco", "oppo", "realme", "vivo", "huawei", "honor", "samsung", "oneplus", "infinix", "tecno"))
                T(t.pick("على بعض الهواتف (مثل شاومي وأوبو وسامسونج) فعّل أيضًا «التشغيل التلقائي» للتطبيق من إعدادات الهاتف.", "On some phones (such as Xiaomi, Oppo and Samsung) also turn on auto-start for the app in the phone settings."), size = 12.sp, color = pal.statusWarning)
        }
    }
}

@Composable
fun UpdateCard() {
    val t = tr()
    val x = LocalAccountExtras.current
    AppCard(color = pal.hero) {
        T(t.pick("يتوفر تحديث جديد: ${x.updateVersion}", "A new update is available: ${x.updateVersion}"), size = 15.sp, weight = FontWeight.Bold, color = pal.heroText)
        x.updateNotes?.takeIf { it.isNotBlank() }?.let { T(it, size = 13.sp, color = pal.heroMuted) }
        val p = x.updateProgress
        if (p != null) {
            LinearProgressIndicator({ p }, Modifier.fillMaxWidth(), color = pal.accent, trackColor = pal.heroChip)
            T("${(p * 100).toInt()}%", size = 12.sp, color = pal.heroMuted)
        } else Btn(t.pick("تحديث الآن", "Update now"), x.onInstallUpdate, Modifier.fillMaxWidth(), icon = AppIcons.Download)
        x.updateStatus?.let { T(it, size = 12.sp, color = pal.heroMuted) }
    }
}

// ---------- account pages ----------

@Composable
private fun PersonalDetails(onBack: () -> Unit) {
    val t = tr()
    val repo = LocalStaff.current
    val toast = LocalToast.current
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val me = profile()
    var name by rememberSaveable { mutableStateOf(me?.str("full_name").orEmpty()) }
    var birth by rememberSaveable { mutableStateOf(me?.str("birth_date").orEmpty()) }
    var phone by rememberSaveable { mutableStateOf(me?.str("phone").orEmpty()) }
    var photoBusy by rememberSaveable { mutableStateOf(false) }
    val (act, run) = rememberAction()
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri ->
        if (uri != null && me != null) {
            photoBusy = true
            scope.launch {
                try {
                    val bytes = withContext(Dispatchers.Default) { squareJpeg(context, uri) }
                    val path = "${me.str("id")}/${UUID.randomUUID()}.jpg"
                    repo.client.upload("avatars", path, bytes, "image/jpeg", upsert = false)
                    repo.command("save_profile", buildJsonObject { put("avatar_path", path) })
                    repo.loadProfile(); toast(t("Saved successfully"))
                } catch (e: StaffException) { toast(t.error(e.code)) } catch (e: Exception) { toast(t.error("REQUEST_FAILED")) }
                photoBusy = false
            }
        }
    }
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(name != me?.str("full_name").orEmpty() || birth != me?.str("birth_date").orEmpty() || phone != me?.str("phone").orEmpty(), photoBusy || act.busy) {
        name=me?.str("full_name").orEmpty();birth=me?.str("birth_date").orEmpty();phone=me?.str("phone").orEmpty()
    }
    BackScreen(t("Personal details"), onBack) {
        item { NativeForm("Change email", listOf(Input("email", "Email", "email"))) { fields -> repo.client.updateUser(fields); toast(t("Check your email to confirm the change")) } }

        item {
            AppCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Avatar(me?.str("id"), name, 72.dp, path = me?.strOrNull("avatar_path"))
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        T(t("Profile photo"), size = 14.sp, weight = FontWeight.Bold)
                        Btn(t.pick("تغيير الصورة", "Change photo"), { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, kind = BtnKind.Outline, height = 42.dp, busy = photoBusy, icon = AppIcons.Image)
                    }
                }
                Info(t("Job title"), me?.str("job_title").orEmpty())
                Info(t("Role"), t.label(me?.str("role").orEmpty()))
                Info(t("Email"), me?.str("email").orEmpty())
            }
        }
        item {
            AppCard {
                Field(name, { name = it }, t("Full name") + " *")
                Field(birth, { birth = it }, t("Birth date"), ltr = true, help = "YYYY-MM-DD")
                Field(phone, { phone = it }, t("Phone number for WhatsApp and SMS"), keyboard = KeyboardType.Phone, ltr = true, help = "+201001234567")
                act.error?.let { ErrorBanner(t.error(it)) }
                Btn(t("Save"), {
                    run({ repo.command("save_profile", buildJsonObject { put("full_name", name.trim()); put("birth_date", birth.trim()); put("phone", phone.trim()) }); repo.loadProfile() }) { toast(t("Saved successfully")) }
                }, Modifier.fillMaxWidth(), busy = act.busy, enabled = name.isNotBlank())
            }
        }
        if (me?.str("role") != Roles.ADMIN) item { MyIdentityDocuments() }
    }
}

@Composable
private fun SecurityPage(onBack: () -> Unit) {
    val t = tr()
    val repo = LocalStaff.current
    val toast = LocalToast.current
    var pass by remember { mutableStateOf("") }
    var again by remember { mutableStateOf("") }
    val (act, run) = rememberAction()
    var status by remember { mutableStateOf<JsonObject?>(null) }
    LaunchedEffect(Unit) { if (repo.isAdmin) status = runCatching { repo.client.serverCommand("mfa_status") }.getOrNull() }
    com.etsawaa.mail.ui.app.ProtectUnsavedChanges(pass.isNotEmpty() || again.isNotEmpty(), act.busy) { pass="";again="" }
    BackScreen(t("Security"), onBack) {
        if (repo.isAdmin) item { SecurityChanges() }
        if (repo.isAdmin) item {
            AppCard {
                SectionTitle(t("Two-factor authentication"))
                T(status?.strOrNull("active_since")?.let { t("Authenticator active since {{date}}", "date" to day(it, t.arabic)) } ?: t("Set up authenticator"), size = 13.sp)
                T(t(if (status?.bool("has_question") == true) "Recovery question is set" else "Recovery question is not set"), size = 13.sp, color = pal.textMuted)
                Notice(t.pick("لتغيير تطبيق المصادقة أو سؤال الاستعادة، سيصلك كود على بريدك للتأكيد.", "To change the authenticator app or recovery question, a code is sent to your email to confirm."), icon = AppIcons.Shield)
            }
        }
        item {
            AppCard {
                SectionTitle(t.pick("كلمة مرور بوابة الموظفين", "Staff portal password"))
                Field(pass, { pass = it }, t("New password"), password = true, ltr = true)
                Field(again, { again = it }, t.pick("تأكيد كلمة المرور الجديدة", "Confirm new password"), password = true, ltr = true)
                act.error?.let { ErrorBanner(t.error(it)) }
                Btn(t("Change password"), {
                    run({ repo.client.updateUser(buildJsonObject { put("password", pass) }) }) { pass = ""; again = ""; toast(t("Saved successfully")) }
                }, Modifier.fillMaxWidth(), busy = act.busy, enabled = pass.length >= 6 && pass == again)
                T(t.pick("كلمة مرور البريد منفصلة، وتغييرها من «إعدادات البريد».", "The mail password is separate; change it from Mail settings."), size = 12.sp, color = pal.textMuted)
            }
        }
    }
}

@Composable
private fun PreferencesPage(onBack: () -> Unit) {
    val t = tr()
    val a = LocalAppActions.current
    val repo = LocalStaff.current
    val (act, run) = rememberAction()
    val admin = Roles.isAdmin(profile()?.str("role"))
    BackScreen(t("Preferences"), onBack) {
        item {
            AppCard {
                act.error?.let { ErrorBanner(t.error(it)) }
                SectionTitle(t("Language"))
                ChipRow(listOf("ar" to "العربية", "en" to "English"), if (a.arabic) "ar" else "en", { lang -> if ((lang == "ar") != a.arabic) a.toggleLanguage(); run({ repo.command("save_profile", buildJsonObject { put("language", lang) }) }, null) })
                SectionTitle(t.pick("المظهر", "Appearance"))
                ChipRow(listOf("light" to t("Light mode"), "dark" to t("Dark mode")), if (a.isDark) "dark" else "light", { theme -> if ((theme == "dark") != a.isDark) a.toggleTheme(); run({ repo.command("save_profile", buildJsonObject { put("theme", theme) }) }, null) })
            }
        }
        item { HealthCard() }
        item {
            AppCard {
                SectionTitle(t("Notifications"))
                T(if (admin) t.pick("يمكنك ضبط إشعارات أي مستخدم من صفحة «المستخدمين».", "You can set any user's notifications from the Users page.")
                else t.pick("إعدادات الإشعارات يضبطها الأدمن. إشعارات التطبيق تعمل دائمًا.", "Notification settings are managed by an admin. In-app notifications are always on."), size = 13.sp, color = pal.textMuted)
            }
        }
    }
}

/** Inner page with a back button that returns to the More menu (not the shell stack). */
@Composable
internal fun BackScreen(title: String, onBack: () -> Unit, content: androidx.compose.foundation.lazy.LazyListScope.() -> Unit) {
    val nav = LocalNav.current
    val safeBack = { nav.request(onBack) }
    androidx.activity.compose.BackHandler(onBack = safeBack)
    val t = tr()
    PageFrame(title, actions = { com.etsawaa.mail.ui.kit.RoundIcon(AppIcons.Back, t.pick("رجوع", "Back"), safeBack) }, content = content)
}

/** Centre-crops to a 400×400 JPEG like the website's avatar cropper. */
private fun squareJpeg(context: Context, uri: Uri): ByteArray {
    val raw = context.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeByteArray(raw, 0, raw.size, bounds)
    var sample = 1
    while (minOf(bounds.outWidth, bounds.outHeight) / (sample * 2) >= 400) sample *= 2
    val bmp = BitmapFactory.decodeByteArray(raw, 0, raw.size, BitmapFactory.Options().apply { inSampleSize = sample }) ?: error("decode")
    val side = minOf(bmp.width, bmp.height)
    val crop = Bitmap.createBitmap(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side)
    val out = ByteArrayOutputStream()
    Bitmap.createScaledBitmap(crop, 400, 400, true).compress(Bitmap.CompressFormat.JPEG, 90, out)
    return out.toByteArray()
}


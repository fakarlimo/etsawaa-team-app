package com.etsawaa.mail.ui.app

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.runtime.CompositionLocalProvider
import com.etsawaa.mail.R
import com.etsawaa.mail.staff.StaffAuthState
import com.etsawaa.mail.staff.StaffStage
import com.etsawaa.mail.staff.error
import com.etsawaa.mail.staff.tr
import com.etsawaa.mail.ui.kit.AppIcons
import com.etsawaa.mail.ui.kit.Btn
import com.etsawaa.mail.ui.kit.BtnKind
import com.etsawaa.mail.ui.kit.ErrorBanner
import com.etsawaa.mail.ui.kit.Field
import com.etsawaa.mail.ui.kit.HeroBand
import com.etsawaa.mail.ui.kit.Notice
import com.etsawaa.mail.ui.kit.PaperSheet
import com.etsawaa.mail.ui.kit.Readable
import com.etsawaa.mail.ui.kit.RoundIcon
import com.etsawaa.mail.ui.kit.T
import com.etsawaa.mail.ui.kit.pal
import com.etsawaa.mail.ui.theme.CairoFontFamily

enum class LinkScreen { START, STAFF, MAIL }

/** Callbacks the linking flow needs; the root wires them to the staff and mail view models. */
data class LinkingCallbacks(
    val staffSignIn: (String, String) -> Unit,
    val staffStartSetup: () -> Unit,
    val staffToCode: () -> Unit,
    val staffVerify: (String) -> Unit,
    val staffSaveQuestion: (String, String) -> Unit,
    val staffStartRecovery: () -> Unit,
    val staffResend: () -> Unit,
    val staffCheckRecovery: (String) -> Unit,
    val staffFinishRecovery: (String, String) -> Unit,
    val staffCancelRecovery: () -> Unit,
    val staffSignOut: () -> Unit,
    val staffClearError: () -> Unit,
    val mailSignIn: (String, String) -> Unit,
)

@Composable
fun LinkingFlow(
    staff: StaffAuthState,
    staffLinked: Boolean,
    mailLinked: Boolean,
    mailEmail: String?,
    mailBusy: Boolean,
    mailError: String?,
    cb: LinkingCallbacks,
) {
    var screen by rememberSaveable { mutableStateOf(LinkScreen.START) }
    // A finished step returns to the start screen, which then shows it as linked.
    LaunchedEffect(staffLinked) { if (staffLinked && screen == LinkScreen.STAFF) screen = LinkScreen.START }
    LaunchedEffect(mailLinked) { if (mailLinked && screen == LinkScreen.MAIL) screen = LinkScreen.START }
    BackHandler(enabled = screen != LinkScreen.START) { screen = LinkScreen.START }
    when (screen) {
        LinkScreen.START -> StartScreen(staffLinked, mailLinked, staff.email, mailEmail, { screen = LinkScreen.STAFF }, { screen = LinkScreen.MAIL })
        LinkScreen.STAFF -> StaffLinkScreen(staff, cb) { screen = LinkScreen.START }
        LinkScreen.MAIL -> MailLinkScreen(staff.email, mailBusy, mailError, cb.mailSignIn) { screen = LinkScreen.START }
    }
}

@Composable
private fun StartScreen(staffLinked: Boolean, mailLinked: Boolean, staffEmail: String, mailEmail: String?, onStaff: () -> Unit, onMail: () -> Unit) {
    val t = tr()
    val done = listOf(staffLinked, mailLinked).count { it }
    Column(Modifier.fillMaxSize().background(pal.surfaceBackground).verticalScroll(rememberScrollState())) {
        HeroBand(bottomPadding = 56.dp) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Image(painterResource(R.drawable.logo_etsawaa), t.pick("اتسوء", "Etsawaa"), Modifier.width(112.dp))
                Spacer(Modifier.weight(1f))
                ThemeLangButtons(onHero = true)
            }
            T(t.pick("تطبيق فريق اتسوء", "The Etsawaa team app"), size = 13.sp, weight = FontWeight.Bold, color = pal.accent)
            T(t.pick("عملك وبريدك\nفي مكان واحد", "Your work and mail\nin one place"), size = 32.sp, weight = FontWeight.Bold, color = pal.heroText, lineHeight = 42.sp)
            T(t.pick("اربط حسابيك مرة واحدة فقط، ثم يفتح التطبيق مباشرة.", "Link your two accounts once, then the app opens directly."), size = 14.sp, color = pal.heroMuted)
        }
        Readable {
            PaperSheet(Modifier.padding(top = 0.dp)) {
                LinkCard(1, t.pick("ربط بوابة الموظفين", "Link the staff portal"), if (staffLinked) staffEmail else t.pick("التجار والمواعيد والتقييم والمستحقات", "Merchants, appointments, ratings and pay"), staffLinked, onStaff)
                LinkCard(2, t.pick("ربط البريد", "Link mail"), if (mailLinked) mailEmail.orEmpty() else t.pick("بريد الشركة على اتسوء", "Company mail on Etsawaa"), mailLinked, onMail)
                Row(Modifier.fillMaxWidth().padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    repeat(2) { i -> Box(Modifier.weight(1f).height(6.dp).clip(RoundedCornerShape(99.dp)).background(if (i < done) pal.statusSuccess else pal.borderStrong)) }
                }
                T(t.pick("تم ربط $done من 2. يفتح التطبيق بعد ربط الحسابين.", "$done of 2 linked. The app opens after both are linked."), size = 12.sp, color = pal.textMuted)
                if (mailLinked && LocalAccountExtras.current.updateVersion != null) com.etsawaa.mail.ui.staff.UpdateCard()
                Spacer(Modifier.height(24.dp))
            }
        }
    }
}

@Composable
private fun LinkCard(step: Int, title: String, subtitle: String, linked: Boolean, onClick: () -> Unit) {
    val shape = RoundedCornerShape(24.dp)
    Row(
        Modifier.fillMaxWidth().clip(shape).background(pal.surfaceCard)
            .border(if (linked) 1.5.dp else 1.dp, if (linked) pal.statusSuccess else pal.borderSubtle, shape)
            .clickable(enabled = !linked, onClick = onClick).padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box(
            Modifier.size(52.dp).clip(RoundedCornerShape(18.dp)).background(if (linked) pal.statusSuccessSoft else if (step == 1) pal.brandAction else pal.accent),
            contentAlignment = Alignment.Center,
        ) {
            if (linked) Icon(AppIcons.Check, null, Modifier.size(24.dp), tint = pal.statusSuccess)
            else T(step.toString(), size = 22.sp, weight = FontWeight.Bold, color = if (step == 1) Color.White else pal.onAccent)
        }
        Column(Modifier.weight(1f)) {
            T(title, size = 16.sp, weight = FontWeight.Bold)
            T(subtitle, size = 12.sp, color = pal.textMuted, maxLines = 2)
        }
        if (!linked) Icon(AppIcons.Chevron, null, Modifier.size(20.dp), tint = pal.textMuted)
    }
}

/** Plain screen frame for the sign-in steps: back button + tools, title, body. */
@Composable
private fun StepFrame(title: String, subtitle: String?, onBack: (() -> Unit)?, content: @Composable () -> Unit) {
    val t = tr()
    Column(
        Modifier.fillMaxSize().background(pal.surfaceBackground).windowInsetsPadding(WindowInsets.navigationBars).imePadding().verticalScroll(rememberScrollState()),
    ) {
        HeroBand(bottomPadding = 40.dp) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                if (onBack != null) RoundIcon(AppIcons.Back, t.pick("رجوع", "Back"), onBack, onHero = true)
                Spacer(Modifier.weight(1f))
                ThemeLangButtons(onHero = true)
            }
            T(title, size = 26.sp, weight = FontWeight.Bold, color = pal.heroText)
            if (subtitle != null) T(subtitle, size = 14.sp, color = pal.heroMuted)
        }
        Readable {
            PaperSheet { content(); Spacer(Modifier.height(28.dp)) }
        }
    }
}

@Composable
private fun StaffLinkScreen(s: StaffAuthState, cb: LinkingCallbacks, onBack: () -> Unit) {
    val t = tr()
    val err = s.error?.let { t.error(it) }
    when (s.stage) {
        StaffStage.SIGNED_OUT, StaffStage.CHECKING, StaffStage.READY -> {
            var email by rememberSaveable { mutableStateOf(s.email) }
            var password by remember { mutableStateOf("") }
            val submit = { if (email.isNotBlank() && password.isNotEmpty()) cb.staffSignIn(email, password) }
            StepFrame(t.pick("تسجيل الدخول", "Sign in"), t.pick("استخدم حسابك في بوابة الموظفين.", "Use your staff portal account."), onBack) {
                Notice(t.pick("هذا الدخول لربط بوابة الموظفين فقط. البريد له تسجيل دخول منفصل بكلمة مرور خاصة به.", "This sign-in links the staff portal only. Mail has its own sign-in and password."), icon = AppIcons.Users)
                Field(email, { email = it }, t("Email"), keyboard = KeyboardType.Email, ltr = true, enabled = !s.busy)
                Field(password, { password = it }, t("Password"), password = true, ltr = true, enabled = !s.busy, imeAction = ImeAction.Go, onDone = submit,
                    eyeLabels = t.pick("إظهار كلمة المرور", "Show password") to t.pick("إخفاء كلمة المرور", "Hide password"))
                if (err != null) ErrorBanner(err)
                Btn(t.pick("تسجيل الدخول وربط البوابة", "Sign in and link the portal"), submit, Modifier.fillMaxWidth(), busy = s.busy, enabled = email.isNotBlank() && password.isNotEmpty())
                T(t.pick("نسيت كلمة المرور؟ أعد تعيينها من موقع بوابة الموظفين أو تواصل مع الأدمن.", "Forgot your password? Reset it on the staff portal website or contact an admin."), size = 12.sp, color = pal.textMuted, align = TextAlign.Center, modifier = Modifier.fillMaxWidth())
            }
        }
        StaffStage.MFA_INTRO -> StepFrame(t("Set up authenticator"), t("Step 2 of 2: account security"), null) {
            T(t("Protect your account with an authenticator app. Install Google Authenticator or Microsoft Authenticator on your phone."), size = 14.sp, color = pal.textBody)
            if (err != null) ErrorBanner(err)
            Btn(t("Continue"), cb.staffStartSetup, Modifier.fillMaxWidth(), busy = s.busy)
            Btn(t("Sign out"), cb.staffSignOut, Modifier.fillMaxWidth(), kind = BtnKind.Ghost)
        }
        StaffStage.MFA_SETUP -> SetupScreen(s, cb)
        StaffStage.MFA_CODE -> StepFrame(t("Enter verification code"), s.email.ifBlank { null }, null) {
            T(t.pick("اكتب الكود المكون من 6 أرقام من تطبيق المصادقة.", "Enter the 6-digit code from your authenticator app."), size = 14.sp, color = pal.textBody)
            OtpBoxes(enabled = !s.busy, onComplete = cb.staffVerify)
            if (err != null) ErrorBanner(err)
            Btn(t("I cannot use my authenticator app"), cb.staffStartRecovery, Modifier.fillMaxWidth(), kind = BtnKind.Outline)
            Btn(t("Sign out"), cb.staffSignOut, Modifier.fillMaxWidth(), kind = BtnKind.Ghost)
        }
        StaffStage.QUESTION -> StepFrame(t("Set your recovery question"), t("Step 2 of 2: account security"), null) {
            QuestionForm(s.busy, err, cb.staffSaveQuestion)
            Btn(t("Sign out"), cb.staffSignOut, Modifier.fillMaxWidth(), kind = BtnKind.Ghost)
        }
        StaffStage.RECOVERY -> RecoveryScreen(s, cb)
    }
}

@Composable
private fun SetupScreen(s: StaffAuthState, cb: LinkingCallbacks) {
    val t = tr()
    val context = LocalContext.current
    StepFrame(t("Set up authenticator"), t("Step 2 of 2: account security"), null) {
        T(t.pick("افتح تطبيق المصادقة على هذا الهاتف مباشرة، أو انسخ مفتاح الإعداد وأضفه يدويًا.", "Open your authenticator app on this phone directly, or copy the setup key and add it manually."), size = 14.sp, color = pal.textBody)
        Btn(t.pick("فتح تطبيق المصادقة", "Open authenticator app"), {
            runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(s.setupUri))) }
        }, Modifier.fillMaxWidth(), kind = BtnKind.Dark, icon = AppIcons.Shield)
        CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
            T(s.setupSecret.chunked(4).joinToString(" "), Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(pal.surfaceElevated).padding(14.dp), size = 16.sp, weight = FontWeight.Bold, align = TextAlign.Center)
        }
        Btn(t("Copy setup key"), {
            (context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager).setPrimaryClip(ClipData.newPlainText("key", s.setupSecret))
        }, Modifier.fillMaxWidth(), kind = BtnKind.Outline, icon = AppIcons.Copy)
        Btn(t("Continue"), cb.staffToCode, Modifier.fillMaxWidth())
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun QuestionForm(busy: Boolean, err: String?, onSave: (String, String) -> Unit) {
    val t = tr()
    val questions = listOf(
        "What was the name of your first school?", "In which city were you born?", "What was the name of your childhood best friend?",
        "What was the first company you worked for?", "What was the name of your first pet?", "What was your favorite childhood food?", "other",
    )
    var choice by rememberSaveable { mutableStateOf(questions[0]) }
    var custom by rememberSaveable { mutableStateOf("") }
    var answer by remember { mutableStateOf("") }
    var again by remember { mutableStateOf("") }
    var local by remember { mutableStateOf<String?>(null) }
    var open by remember { mutableStateOf(false) }
    fun norm(v: String) = v.trim().lowercase().replace(Regex("\\s+"), " ")
    T(t("Recovery question"), size = 13.sp, weight = FontWeight.Bold, color = pal.textBody)
    ExposedDropdownMenuBox(open, { open = it }) {
        OutlinedTextField(
            value = if (choice == "other") t("Another question") else t(choice), onValueChange = {}, readOnly = true,
            textStyle = TextStyle(fontFamily = CairoFontFamily, fontSize = 14.sp, color = pal.textPrimary),
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(open) },
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth().menuAnchor(),
        )
        ExposedDropdownMenu(open, { open = false }) {
            questions.forEach { q ->
                DropdownMenuItem(text = { Text(if (q == "other") t("Another question") else t(q), fontFamily = CairoFontFamily) }, onClick = { choice = q; open = false })
            }
        }
    }
    if (choice == "other") Field(custom, { custom = it }, t("Your question"), enabled = !busy)
    Field(answer, { answer = it }, t("Recovery answer"), password = true, enabled = !busy)
    Field(again, { again = it }, t("Repeat recovery answer"), password = true, enabled = !busy)
    T(t("Choose an answer you will remember. Both email verification and this answer are needed to recover your account."), size = 12.sp, color = pal.textMuted)
    (local ?: err)?.let { ErrorBanner(it) }
    Btn(t("Save recovery question"), {
        if (norm(answer).length < 3 || norm(answer) != norm(again) || (choice == "other" && custom.isBlank())) {
            local = t("Enter an answer of at least 3 characters and repeat it correctly.")
        } else {
            local = null
            onSave(if (choice == "other") custom.trim() else t(choice), answer)
        }
    }, Modifier.fillMaxWidth(), busy = busy)
}

@Composable
private fun RecoveryScreen(s: StaffAuthState, cb: LinkingCallbacks) {
    val t = tr()
    var code by remember { mutableStateOf("") }
    var answer by remember { mutableStateOf("") }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(s.resendAt) { while (System.currentTimeMillis() < s.resendAt) { now = System.currentTimeMillis(); kotlinx.coroutines.delay(1000) }; now = System.currentTimeMillis() }
    val wait = ((s.resendAt - now) / 1000).coerceAtLeast(0)
    StepFrame(t("Recover your authenticator"), null, cb.staffCancelRecovery) {
        if (s.recoveryEmail.isNotBlank()) T(t("We sent a code to {{email}}", "email" to s.recoveryEmail), size = 14.sp, color = pal.textBody)
        T(t("Email verification code"), size = 13.sp, weight = FontWeight.Bold, color = pal.textBody)
        OtpBoxes(enabled = !s.busy, onChange = { code = it }, onComplete = { c -> code = c; if (s.recoveryQuestion.isBlank()) cb.staffCheckRecovery(c) }, resetKey = s.resendAt)
        if (s.recoveryQuestion.isNotBlank()) {
            T(t(s.recoveryQuestion), size = 14.sp, weight = FontWeight.Bold)
            Field(answer, { answer = it }, t("Recovery answer"), password = true, enabled = !s.busy)
            Btn(t("Verify"), { cb.staffFinishRecovery(code, answer) }, Modifier.fillMaxWidth(), busy = s.busy, enabled = code.length == 6 && answer.isNotBlank())
        }
        s.error?.let { ErrorBanner(t.error(it)) }
        Btn(if (wait > 0) t("Resend in {{seconds}} seconds", "seconds" to wait) else t("Resend code"), cb.staffResend, Modifier.fillMaxWidth(), kind = BtnKind.Outline, enabled = wait == 0L && !s.busy)
    }
}

/** Six digit boxes; accepts typing, pasting and Arabic-Indic digits. Calls [onComplete] after the sixth digit. */
@Composable
fun OtpBoxes(enabled: Boolean, onComplete: (String) -> Unit, onChange: (String) -> Unit = {}, resetKey: Any? = null) {
    val t = tr()
    var value by rememberSaveable(resetKey, stateSaver = androidx.compose.ui.text.input.TextFieldValue.Saver) { mutableStateOf(androidx.compose.ui.text.input.TextFieldValue("")) }
    val focus = remember { FocusRequester() }
    LaunchedEffect(resetKey) { onChange(value.text); runCatching { focus.requestFocus() } }
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        BasicTextField(
            value = value,
            onValueChange = { raw ->
                val digits = raw.text.map { c -> if (c in '٠'..'٩') ('0' + (c - '٠')) else c }.filter { it.isDigit() }.joinToString("").take(6)
                value = androidx.compose.ui.text.input.TextFieldValue(digits, if(digits.length==6) androidx.compose.ui.text.TextRange(0,6) else androidx.compose.ui.text.TextRange(digits.length))
                onChange(digits)
                if (digits.length == 6) onComplete(digits)
            },
            enabled = enabled,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
            modifier = Modifier.fillMaxWidth().focusRequester(focus).semantics { contentDescription = t("Verification code") },
            decorationBox = { innerTextField ->
                Box {
                Box(Modifier.size(1.dp)) { innerTextField() }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    repeat(6) { i ->
                        val filled = i < value.text.length
                        Box(
                            Modifier.weight(1f).height(56.dp).clip(RoundedCornerShape(14.dp)).background(pal.surfaceCard)
                                .border(if (i == value.text.length) 2.dp else 1.dp, if (filled || i == value.text.length) pal.brandAction else pal.borderStrong, RoundedCornerShape(14.dp)),
                            contentAlignment = Alignment.Center,
                        ) { T(value.text.getOrNull(i)?.toString().orEmpty(), size = 22.sp, weight = FontWeight.Bold) }
                    }
                }
                }
            },
        )
    }
}

@Composable
private fun MailLinkScreen(staffEmail: String, busy: Boolean, error: String?, onSignIn: (String, String) -> Unit, onBack: () -> Unit) {
    val t = tr()
    var email by rememberSaveable { mutableStateOf(staffEmail) }
    var password by remember { mutableStateOf("") }
    val submit = { if (email.isNotBlank() && password.isNotEmpty()) onSignIn(email, password) }
    StepFrame(t.pick("تسجيل الدخول", "Sign in"), t.pick("استخدم حسابك في بريد الشركة.", "Use your company mail account."), onBack) {
        Notice(t.pick("هذا الدخول لربط البريد فقط. كلمة مرور البريد قد تختلف عن كلمة مرور بوابة الموظفين.", "This sign-in links mail only. The mail password may differ from the staff portal password."), icon = AppIcons.Mail)
        Field(email, { email = it }, t.pick("عنوان البريد", "Mail address"), keyboard = KeyboardType.Email, ltr = true, enabled = !busy,
            help = if (staffEmail.isNotBlank()) t.pick("كتبنا عنوان بوابة الموظفين، ويمكنك تغييره.", "We filled in your portal address; you can change it.") else null)
        Field(password, { password = it }, t.pick("كلمة مرور البريد", "Mail password"), password = true, ltr = true, enabled = !busy, imeAction = ImeAction.Go, onDone = submit,
            eyeLabels = t.pick("إظهار كلمة المرور", "Show password") to t.pick("إخفاء كلمة المرور", "Hide password"))
        if (!error.isNullOrBlank()) ErrorBanner(error)
        Btn(t.pick("تسجيل الدخول وربط البريد", "Sign in and link mail"), submit, Modifier.fillMaxWidth(), busy = busy, enabled = email.isNotBlank() && password.isNotEmpty())
    }
}

package com.etsawaa.mail.ui.settings

import kotlinx.datetime.*
import com.etsawaa.mail.platform.*
import com.etsawaa.mail.resources.*
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import com.etsawaa.mail.ui.components.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.data.SettingsResponse
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.AppReleaseInfo
import com.etsawaa.mail.domain.ThemeMode
import com.etsawaa.mail.domain.VacationConfig
import com.etsawaa.mail.ui.components.EtsawaaOutlineButton
import com.etsawaa.mail.ui.components.EtsawaaPrimaryButton
import com.etsawaa.mail.ui.components.EtsawaaTextField
import com.etsawaa.mail.ui.components.HorizontalHairline
import com.etsawaa.mail.ui.components.StatusBanner
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette
import com.etsawaa.mail.ui.theme.MailIcons

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(
    settingsData: SettingsResponse?,
    accountEmail: String,
    initialDisplayName: String,
    initialSignature: String,
    currentLang: AppLang,
    currentTheme: ThemeMode,
    pushActive: Boolean,
    showBackButton: Boolean,
    sectionMessage: Pair<String, Boolean>?, // (text, isError)
    availableUpdate: AppReleaseInfo?,
    updateStatusMessage: String?,
    isBusy: Boolean,
    onBack: () -> Unit,
    onSaveProfile: (displayName: String, signature: String) -> Unit,
    onChangePassword: (current: String, next: String, confirm: String) -> Unit,
    onSaveVacation: (VacationConfig) -> Unit,
    onSelectLanguage: (AppLang) -> Unit,
    onSelectTheme: (ThemeMode) -> Unit,
    onCheckUpdates: () -> Unit,
    onInstallUpdate: (AppReleaseInfo) -> Unit,
    onSignOut: () -> Unit,
) {
    val palette = LocalEtsawaaPalette.current

    var displayName by rememberSaveable(initialDisplayName) { mutableStateOf(initialDisplayName) }
    var signature by rememberSaveable(initialSignature) { mutableStateOf(initialSignature) }

    var curPw by rememberSaveable { mutableStateOf("") }
    var nextPw by rememberSaveable { mutableStateOf("") }
    var confPw by rememberSaveable { mutableStateOf("") }

    var vacOn by rememberSaveable { mutableStateOf(false) }
    var vacFrom by rememberSaveable { mutableStateOf("") }
    var vacUntil by rememberSaveable { mutableStateOf("") }
    var vacSubject by rememberSaveable { mutableStateOf("") }
    var vacBody by rememberSaveable { mutableStateOf("") }

    LaunchedEffect(settingsData) {
        if (settingsData != null) {
            displayName = settingsData.displayName
            signature = settingsData.signature
            vacOn = settingsData.vacation.enabled
            vacFrom = settingsData.vacation.fromDate
            vacUntil = settingsData.vacation.untilDate
            vacSubject = settingsData.vacation.subject
            vacBody = settingsData.vacation.body
        }
    }

    var activeDatePickerTarget by remember { mutableStateOf<String?>(null) } // "from" or "until"

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.surfaceCard)
            .testTag("settings_screen"),
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
                .fillMaxWidth()
                .height(56.dp)
                .padding(horizontal = 12.dp),
        ) {
            if (showBackButton) {
                IconButton(onClick = onBack, modifier = Modifier.testTag("settings_back_button")) {
                    Icon(MailIcons.Back, contentDescription = stringResource(Res.string.back), tint = palette.textPrimary)
                }
            }
            Text(
                text = stringResource(Res.string.settings),
                style = MaterialTheme.typography.headlineSmall,
                color = palette.textPrimary,
                modifier = Modifier.weight(1f),
            )
            EtsawaaOutlineButton(
                text = stringResource(Res.string.sign_out),
                leadingIcon = MailIcons.LogOut,
                onClick = onSignOut,
                modifier = Modifier.testTag("settings_signout_button"),
            )
        }
        HorizontalHairline()

        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp, vertical = 18.dp),
        ) {
            Column(
                verticalArrangement = Arrangement.spacedBy(24.dp),
                modifier = Modifier
                    .widthIn(max = 760.dp)
                    .fillMaxWidth()
                    .align(Alignment.CenterHorizontally),
            ) {
                if (sectionMessage != null) {
                    StatusBanner(text = sectionMessage.first, isError = sectionMessage.second)
                }

                // 01 Profile & Signature
                SettingsSectionCard(
                    number = "01",
                    title = stringResource(Res.string.profile),
                    help = stringResource(Res.string.display_name_help),
                ) {
                    EtsawaaTextField(
                        value = displayName,
                        onValueChange = { displayName = it },
                        label = stringResource(Res.string.display_name),
                        modifier = Modifier.testTag("settings_display_name"),
                    )
                    Spacer(Modifier.height(4.dp))
                    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                        Text(text = accountEmail, style = MaterialTheme.typography.bodySmall, color = palette.textMuted)
                    }
                    Spacer(Modifier.height(14.dp))
                    EtsawaaTextField(
                        value = signature,
                        onValueChange = { signature = it },
                        label = stringResource(Res.string.signature),
                        singleLine = false,
                        minLines = 3,
                        modifier = Modifier.testTag("settings_signature"),
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(text = stringResource(Res.string.signature_help), style = MaterialTheme.typography.bodySmall, color = palette.textMuted)
                    Spacer(Modifier.height(14.dp))
                    EtsawaaPrimaryButton(
                        text = stringResource(Res.string.save),
                        loading = isBusy,
                        onClick = { onSaveProfile(displayName, signature) },
                        modifier = Modifier.testTag("settings_save_profile"),
                    )
                }

                // 02 Change Password
                SettingsSectionCard(
                    number = "02",
                    title = stringResource(Res.string.change_password),
                    help = stringResource(Res.string.password_rules),
                ) {
                    EtsawaaTextField(
                        value = curPw,
                        onValueChange = { curPw = it },
                        label = stringResource(Res.string.current_password),
                        forceLtr = true,
                        isPassword = true,
                    )
                    Spacer(Modifier.height(12.dp))
                    EtsawaaTextField(
                        value = nextPw,
                        onValueChange = { nextPw = it },
                        label = stringResource(Res.string.new_password),
                        forceLtr = true,
                        isPassword = true,
                    )
                    Spacer(Modifier.height(12.dp))
                    EtsawaaTextField(
                        value = confPw,
                        onValueChange = { confPw = it },
                        label = stringResource(Res.string.confirm_password),
                        forceLtr = true,
                        isPassword = true,
                    )
                    Spacer(Modifier.height(14.dp))
                    EtsawaaPrimaryButton(
                        text = stringResource(Res.string.change_password),
                        loading = isBusy,
                        enabled = curPw.isNotEmpty() && nextPw.isNotEmpty(),
                        onClick = {
                            onChangePassword(curPw, nextPw, confPw)
                            curPw = ""; nextPw = ""; confPw = ""
                        },
                    )
                }

                // 03 Automatic Reply
                SettingsSectionCard(
                    number = "03",
                    title = stringResource(Res.string.auto_reply),
                    help = stringResource(Res.string.auto_reply_help),
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable { vacOn = !vacOn },
                    ) {
                        Checkbox(
                            checked = vacOn,
                            onCheckedChange = { vacOn = it },
                            colors = CheckboxDefaults.colors(checkedColor = palette.brandAction),
                        )
                        Text(
                            text = stringResource(Res.string.auto_reply_on),
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = FontWeight.SemiBold,
                            color = palette.textPrimary,
                        )
                    }
                    Spacer(Modifier.height(10.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), modifier = Modifier.fillMaxWidth()) {
                        DateBoxField(
                            label = stringResource(Res.string.from_date),
                            value = vacFrom,
                            onClick = { activeDatePickerTarget = "from" },
                            modifier = Modifier.weight(1f),
                        )
                        DateBoxField(
                            label = stringResource(Res.string.until_date),
                            value = vacUntil,
                            onClick = { activeDatePickerTarget = "until" },
                            modifier = Modifier.weight(1f),
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                    EtsawaaTextField(
                        value = vacSubject,
                        onValueChange = { vacSubject = it },
                        label = stringResource(Res.string.auto_reply_subject),
                    )
                    Spacer(Modifier.height(12.dp))
                    EtsawaaTextField(
                        value = vacBody,
                        onValueChange = { vacBody = it },
                        label = stringResource(Res.string.auto_reply_body),
                        singleLine = false,
                        minLines = 4,
                    )
                    Spacer(Modifier.height(14.dp))
                    EtsawaaPrimaryButton(
                        text = stringResource(Res.string.save),
                        loading = isBusy,
                        onClick = {
                            onSaveVacation(
                                VacationConfig(
                                    enabled = vacOn,
                                    subject = vacSubject,
                                    body = vacBody,
                                    fromDate = vacFrom,
                                    untilDate = vacUntil,
                                )
                            )
                        },
                    )
                }

                // 04 Language & Appearance
                SettingsSectionCard(
                    number = "04",
                    title = "${stringResource(Res.string.language)} & ${stringResource(Res.string.appearance)}",
                    help = stringResource(Res.string.appearance_help),
                ) {
                    Text(stringResource(Res.string.language), style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                    Spacer(Modifier.height(8.dp))
                    SegmentedChoiceRow(
                        options = listOf(
                            AppLang.EN to stringResource(Res.string.english),
                            AppLang.AR to stringResource(Res.string.arabic),
                        ),
                        selected = currentLang,
                        onSelect = onSelectLanguage,
                    )
                    Spacer(Modifier.height(16.dp))
                    Text(stringResource(Res.string.appearance), style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
                    Spacer(Modifier.height(8.dp))
                    SegmentedChoiceRow(
                        options = listOf(
                            ThemeMode.LIGHT to stringResource(Res.string.theme_light),
                            ThemeMode.DARK to stringResource(Res.string.theme_dark),
                            ThemeMode.SYSTEM to stringResource(Res.string.theme_system),
                        ),
                        selected = currentTheme,
                        onSelect = onSelectTheme,
                    )
                }

                // 05 Notifications & App Updates
                val android = LocalAppInfo.current.android
                val platform = rememberPlatformUi()
                val appDownload = if (currentLang == AppLang.AR) "تحديث التطبيق" else "Update app"
                val localNotifications = if (currentLang == AppLang.AR) {
                    "يتحقق التطبيق من الرسائل عند فتحه، وفي الخلفية عندما يسمح نظام iOS بذلك."
                } else {
                    "Mail is checked when you open the app and when iOS allows background refresh."
                }
                SettingsSectionCard(
                    number = "05",
                    title = "${stringResource(Res.string.notifications)} · ${stringResource(Res.string.app_updates)}",
                    help = if (android) stringResource(
                        if (pushActive) Res.string.notif_status_push_ready else Res.string.notif_status_periodic
                    ) else localNotifications,
                ) {
                    Text(
                        text = stringResource(Res.string.app_version_label, LocalAppInfo.current.version, LocalAppInfo.current.build),
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = palette.textPrimary,
                    )
                    Spacer(Modifier.height(10.dp))
                    EtsawaaOutlineButton(
                        text = if (android) stringResource(Res.string.check_updates) else appDownload,
                        leadingIcon = if (android) MailIcons.Refresh else MailIcons.Download,
                        onClick = if (android) onCheckUpdates else ({ platform.openUrl(APP_DOWNLOAD_URL) }),
                        modifier = Modifier.testTag("settings_check_updates"),
                    )
                    if (android && !updateStatusMessage.isNullOrBlank()) {
                        Spacer(Modifier.height(10.dp))
                        Text(text = updateStatusMessage, style = MaterialTheme.typography.bodySmall, color = palette.textMuted)
                    }
                    if (android && availableUpdate != null) {
                        Spacer(Modifier.height(12.dp))
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(8.dp))
                                .background(palette.brandSoft)
                                .border(1.dp, palette.brandAction.copy(alpha = 0.35f), RoundedCornerShape(8.dp))
                                .padding(12.dp),
                        ) {
                            Text(
                                text = stringResource(Res.string.update_available_title, availableUpdate.versionName),
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = FontWeight.Bold,
                                color = palette.textPrimary,
                            )
                            val notes = if (currentLang == AppLang.AR) availableUpdate.changelogAr else availableUpdate.changelogEn
                            if (notes.isNotBlank()) {
                                Spacer(Modifier.height(4.dp))
                                Text(text = notes, style = MaterialTheme.typography.bodySmall, color = palette.textBody)
                            }
                            Spacer(Modifier.height(10.dp))
                            EtsawaaPrimaryButton(
                                text = stringResource(Res.string.update_install),
                                leadingIcon = MailIcons.Download,
                                onClick = { onInstallUpdate(availableUpdate) },
                            )
                        }
                    }
                }

                // 06 Phone & Computer Apps (IMAP / SMTP)
                SettingsSectionCard(
                    number = "06",
                    title = stringResource(Res.string.mail_setup),
                    help = stringResource(Res.string.mail_setup_help),
                ) {
                    val rows = listOf(
                        stringResource(Res.string.username) to accountEmail,
                        stringResource(Res.string.incoming) to "mx.etsawaa.com · 993 · SSL/TLS",
                        stringResource(Res.string.outgoing) to "mx.etsawaa.com · 465 · SSL/TLS",
                    )
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(8.dp))
                            .border(1.dp, palette.borderSubtle, RoundedCornerShape(8.dp)),
                    ) {
                        rows.forEachIndexed { idx, (k, v) ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                            ) {
                                Text(
                                    text = k,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = palette.textMuted,
                                    modifier = Modifier.width(120.dp),
                                )
                                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                    Text(
                                        text = v,
                                        style = MaterialTheme.typography.bodySmall,
                                        fontWeight = FontWeight.SemiBold,
                                        color = palette.textPrimary,
                                    )
                                }
                            }
                            if (idx < rows.lastIndex) HorizontalHairline()
                        }
                    }
                }
            }
        }
    }

    if (activeDatePickerTarget != null) {
        val dpState = rememberDatePickerState()
        DatePickerDialog(
            onDismissRequest = { activeDatePickerTarget = null },
            confirmButton = {
                TextButton(onClick = {
                    val millis = dpState.selectedDateMillis
                    if (millis != null) {
                        val formatted = Instant.fromEpochMilliseconds(millis)
                            .toLocalDateTime(TimeZone.UTC).date.toString()
                        if (activeDatePickerTarget == "from") vacFrom = formatted else vacUntil = formatted
                    }
                    activeDatePickerTarget = null
                }) {
                    Text(stringResource(Res.string.confirm), color = palette.brandActionText, fontWeight = FontWeight.Bold)
                }
            },
            dismissButton = {
                TextButton(onClick = { activeDatePickerTarget = null }) {
                    Text(stringResource(Res.string.cancel), color = palette.textMuted)
                }
            },
        ) {
            DatePicker(state = dpState)
        }
    }
}

@Composable
private fun SettingsSectionCard(
    number: String,
    title: String,
    help: String,
    content: @Composable ColumnScope.() -> Unit,
) {
    val palette = LocalEtsawaaPalette.current
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(12.dp))
            .background(palette.surfaceCard)
            .border(1.dp, palette.borderSubtle, RoundedCornerShape(12.dp))
            .padding(18.dp),
    ) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                text = number,
                style = MaterialTheme.typography.labelSmall,
                fontSize = 15.sp,
                color = palette.brandActionText,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.alignByBaseline(),
            )
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                color = palette.textPrimary,
                modifier = Modifier.alignByBaseline(),
            )
        }
        if (help.isNotBlank()) {
            Spacer(Modifier.height(4.dp))
            Text(text = help, style = MaterialTheme.typography.bodySmall, color = palette.textMuted)
        }
        Spacer(Modifier.height(14.dp))
        content()
    }
}

@Composable
private fun DateBoxField(
    label: String,
    value: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val palette = LocalEtsawaaPalette.current
    Column(modifier = modifier) {
        Text(label, style = MaterialTheme.typography.bodySmall, fontWeight = FontWeight.SemiBold, color = palette.textPrimary)
        Spacer(Modifier.height(6.dp))
        Box(
            contentAlignment = Alignment.CenterStart,
            modifier = Modifier
                .fillMaxWidth()
                .height(48.dp)
                .clip(RoundedCornerShape(8.dp))
                .background(palette.surfaceCard)
                .border(1.dp, palette.borderStrong, RoundedCornerShape(8.dp))
                .clickable(onClick = onClick)
                .padding(horizontal = 12.dp),
        ) {
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                Text(
                    text = value.ifBlank { "YYYY-MM-DD" },
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (value.isBlank()) palette.textFaint else palette.textPrimary,
                )
            }
        }
    }
}

@Composable
private fun <T> SegmentedChoiceRow(
    options: List<Pair<T, String>>,
    selected: T,
    onSelect: (T) -> Unit,
) {
    val palette = LocalEtsawaaPalette.current
    Row(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        options.forEach { (item, label) ->
            val active = item == selected
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .weight(1f)
                    .height(46.dp)
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (active) palette.brandAction else palette.surfaceBackground)
                    .border(
                        width = 1.dp,
                        color = if (active) palette.brandAction else palette.borderStrong,
                        shape = RoundedCornerShape(8.dp),
                    )
                    .clickable { onSelect(item) },
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    color = if (active) Color.White else palette.textPrimary,
                    maxLines = 1,
                )
            }
        }
    }
}

package com.etsawaa.mail.ui.kit

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.ui.semantics.selected
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.ui.theme.CairoFontFamily
import com.etsawaa.mail.ui.theme.ManropeFontFamily
import com.etsawaa.mail.ui.theme.EtsawaaPalette
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette

/** Shortcut to the current palette. */
val pal: EtsawaaPalette @Composable get() = LocalEtsawaaPalette.current

private val NumberGlyphs = Regex("[0-9]+")

@Composable
fun T(
    text: String,
    modifier: Modifier = Modifier,
    size: TextUnit = 14.sp,
    weight: FontWeight = FontWeight.Normal,
    color: Color = pal.textPrimary,
    maxLines: Int = Int.MAX_VALUE,
    align: TextAlign? = null,
    lineHeight: TextUnit = TextUnit.Unspecified,
) {
    val manrope = ManropeFontFamily
    Text(
    text = remember(text, manrope) {
        buildAnnotatedString {
            append(text)
            NumberGlyphs.findAll(text).forEach { match ->
                addStyle(SpanStyle(fontFamily = manrope, fontFeatureSettings = "tnum"), match.range.first, match.range.last + 1)
            }
        }
    },
    modifier = modifier,
    fontFamily = CairoFontFamily,
    fontSize = size,
    fontWeight = weight,
    color = color,
    maxLines = maxLines,
    overflow = TextOverflow.Ellipsis,
    textAlign = align,
    lineHeight = if (lineHeight == TextUnit.Unspecified) (size.value * 1.45f).sp else lineHeight,
)
}

/** White (or dark) rounded card with a soft shadow, the base block of every screen. */
@Composable
fun AppCard(
    modifier: Modifier = Modifier,
    onClick: (() -> Unit)? = null,
    padding: PaddingValues = PaddingValues(12.dp),
    color: Color = pal.surfaceCard,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(16.dp)
    val lifted = !pal.isDark && color != pal.hero
    Column(
        modifier
            .fillMaxWidth()
            .then(if (lifted) Modifier.shadow(2.dp, shape, ambientColor = Color(0x14000000), spotColor = Color(0x1A000000)) else Modifier)
            .clip(shape)
            .background(color)
            .then(if (color == pal.hero) Modifier else Modifier.border(1.dp, pal.borderSubtle, shape))
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(padding),
        verticalArrangement = Arrangement.spacedBy(10.dp),
        content = content,
    )
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        T(text, Modifier.weight(1f), size = 15.sp, weight = FontWeight.Bold)
        if (action != null && onAction != null) {
            T(action, Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onAction).heightIn(min = 48.dp).padding(8.dp), size = 12.sp, weight = FontWeight.Bold, color = pal.brandActionText)
        }
    }
}

enum class BtnKind { Primary, Dark, Soft, Outline, Danger, Ghost }

@Composable
fun Btn(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    kind: BtnKind = BtnKind.Primary,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    busy: Boolean = false,
    height: Dp = 48.dp,
) {
    val (bg, fg, border) = when (kind) {
        BtnKind.Primary -> Triple(pal.brandAction, Color.White, null)
        BtnKind.Dark -> Triple(if (pal.isDark) pal.surfaceElevated else pal.hero, Color.White, null)
        BtnKind.Soft -> Triple(pal.brandSoft, pal.brandActionText, null)
        BtnKind.Outline -> Triple(pal.surfaceCard, pal.textPrimary, pal.borderStrong)
        BtnKind.Danger -> Triple(pal.statusDangerSoft, pal.statusDanger, null)
        BtnKind.Ghost -> Triple(Color.Transparent, pal.brandActionText, null)
    }
    val active = enabled && !busy
    Surface(
        onClick = onClick,
        enabled = active,
        modifier = modifier.heightIn(min = maxOf(height, 48.dp)),
        shape = RoundedCornerShape(999.dp),
        color = if (active || kind == BtnKind.Ghost) bg else pal.borderSubtle,
        contentColor = if (active) fg else pal.textMuted,
        border = border?.let { BorderStroke(1.dp, it) },
    ) {
        Row(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
            if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = fg)
            else if (icon != null) Icon(icon, null, Modifier.size(19.dp))
            if (busy || icon != null) Spacer(Modifier.size(8.dp))
            Text(text, fontFamily = CairoFontFamily, fontWeight = FontWeight.Bold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** Round 44dp icon button used in top bars (theme, language, back, bell). */
@Composable
fun RoundIcon(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onHero: Boolean = false,
    badge: Int = 0,
) {
    Box(modifier.size(44.dp)) {
        Surface(
            onClick = onClick,
            shape = CircleShape,
            color = if (onHero) pal.heroChip else pal.surfaceCard,
            contentColor = if (onHero) pal.heroText else pal.textPrimary,
            shadowElevation = if (onHero || pal.isDark) 0.dp else 2.dp,
            modifier = Modifier.size(44.dp).semantics { contentDescription = label },
        ) {
            Box(contentAlignment = Alignment.Center) { Icon(icon, null, Modifier.size(20.dp)) }
        }
        if (badge > 0) {
            Box(
                Modifier.align(Alignment.TopStart).size(18.dp).clip(CircleShape).background(pal.accent),
                contentAlignment = Alignment.Center,
            ) { T(if (badge > 99) "99+" else badge.toString(), size = 9.sp, weight = FontWeight.Bold, color = pal.onAccent) }
        }
    }
}

@Composable
fun Pill(text: String, bg: Color, fg: Color, modifier: Modifier = Modifier) {
    T(text, modifier.clip(RoundedCornerShape(999.dp)).background(bg).padding(horizontal = 10.dp, vertical = 2.dp), size = 11.sp, weight = FontWeight.Bold, color = fg, maxLines = 1)
}

/** The website's status colours (portal styles.css `.badge-*` / `.summary-stat.stat-*`): solid fill, white text (dark text on yellow). */
object StatusColors {
    val green = Color(0xFF15803D); val amber = Color(0xFFF5B301); val amberText = Color(0xFF3B2A00)
    val red = Color(0xFFC81E1E); val blue = Color(0xFF1D4ED8); val purple = Color(0xFF6D28D9); val orange = Color(0xFFEA580C)
}

/** Background and text colour for a status, or null for statuses the website shows neutral. */
fun statusTone(status: String): Pair<Color, Color>? = when (status) {
    "lead" -> StatusColors.purple to Color.White
    "on_hold" -> StatusColors.orange to Color.White
    "onboarded", "approved", "paid", "present", "paid_leave", "accepted", "best_offer", "resolved", "bonus", "active" -> StatusColors.green to Color.White
    "awaiting_response", "pending", "under_review" -> StatusColors.amber to StatusColors.amberText
    "rejected", "absent", "unpaid_leave", "cancelled", "penalty", "unpaid", "overdue" -> StatusColors.red to Color.White
    "initial_approval", "scheduled" -> StatusColors.blue to Color.White
    else -> null
}

/** Status chip coloured exactly like the website. */
@Composable
fun StatusPill(status: String, text: String, modifier: Modifier = Modifier) {
    val (bg, fg) = statusTone(status) ?: (pal.surfaceElevated to pal.textMuted)
    Pill(text, bg, fg, modifier)
}

/** Search box: rounded, magnifier, clear button; the keyboard's search key closes the keyboard. */
@Composable
fun SearchField(value: String, onChange: (String) -> Unit, placeholder: String, modifier: Modifier = Modifier) {
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    var focused by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(14.dp)
    Row(
        modifier.fillMaxWidth().heightIn(min = 46.dp).clip(shape).background(pal.surfaceCard)
            .border(if (focused) 1.5.dp else 1.dp, if (focused) pal.brandAction else pal.borderSubtle, shape)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(AppIcons.Search, null, Modifier.size(18.dp), tint = pal.textMuted)
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (value.isEmpty()) T(placeholder, size = 14.sp, color = pal.textMuted, maxLines = 1)
            androidx.compose.foundation.text.BasicTextField(
                value = value,
                onValueChange = onChange,
                singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(fontFamily = CairoFontFamily, fontSize = 14.sp, color = pal.textPrimary, textDirection = androidx.compose.ui.text.style.TextDirection.Content),
                cursorBrush = androidx.compose.ui.graphics.SolidColor(pal.brandAction),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = { focus.clearFocus() }),
                modifier = Modifier.fillMaxWidth().padding(vertical = 10.dp).semantics { contentDescription = placeholder }
                    .onFocusChanged { focused = it.isFocused },
            )
        }
        if (value.isNotEmpty()) Box(
            Modifier.size(28.dp).clip(CircleShape).background(pal.surfaceElevated).clickable { onChange("") },
            contentAlignment = Alignment.Center,
        ) { Icon(AppIcons.Close, null, Modifier.size(14.dp), tint = pal.textMuted) }
    }
}

@Composable
fun Field(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    password: Boolean = false,
    keyboard: KeyboardType = KeyboardType.Text,
    ltr: Boolean = false,
    singleLine: Boolean = true,
    minLines: Int = 1,
    enabled: Boolean = true,
    error: String? = null,
    help: String? = null,
    imeAction: ImeAction = ImeAction.Next,
    onDone: (() -> Unit)? = null,
    eyeLabels: Pair<String, String> = "Show password" to "Hide password",
) {
    var visible by remember { mutableStateOf(false) }
    val focus = androidx.compose.ui.platform.LocalFocusManager.current
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(5.dp)) {
        T(label, size = 12.5.sp, weight = FontWeight.SemiBold, color = pal.textBody)
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            modifier = Modifier.fillMaxWidth().semantics { contentDescription = label },
            enabled = enabled,
            singleLine = singleLine,
            minLines = minLines,
            isError = error != null,
            shape = RoundedCornerShape(14.dp),
            textStyle = androidx.compose.ui.text.TextStyle(
                fontFamily = CairoFontFamily,
                fontSize = 15.sp,
                color = pal.textPrimary,
                textDirection = if (ltr) androidx.compose.ui.text.style.TextDirection.Ltr else androidx.compose.ui.text.style.TextDirection.Content,
            ),
            visualTransformation = if (password && !visible) PasswordVisualTransformation() else VisualTransformation.None,
            keyboardOptions = KeyboardOptions(keyboardType = if (password) KeyboardType.Password else keyboard, imeAction = imeAction),
            keyboardActions = KeyboardActions(
                onDone = { if (onDone != null) onDone() else focus.clearFocus() },
                onGo = { if (onDone != null) onDone() else focus.clearFocus() },
            ),
            trailingIcon = if (password) {
                {
                    IconButton(onClick = { visible = !visible }) {
                        Icon(if (visible) AppIcons.EyeOff else AppIcons.Eye, if (visible) eyeLabels.second else eyeLabels.first, Modifier.size(20.dp), tint = pal.textMuted)
                    }
                }
            } else null,
            colors = OutlinedTextFieldDefaults.colors(
                focusedBorderColor = pal.brandAction,
                unfocusedBorderColor = pal.borderSubtle,
                focusedContainerColor = pal.surfaceCard,
                unfocusedContainerColor = pal.surfaceCard,
                disabledContainerColor = pal.surfaceElevated,
                cursorColor = pal.brandAction,
            ),
        )
        if (error != null) T(error, size = 12.sp, color = pal.statusDanger)
        else if (help != null) T(help, size = 12.sp, color = pal.textMuted)
    }
}

@Composable
fun Loading(modifier: Modifier = Modifier) {
    Box(modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) {
        CircularProgressIndicator(color = pal.brandAction, strokeWidth = 3.dp)
    }
}

@Composable
fun EmptyState(title: String, body: String? = null, icon: ImageVector = AppIcons.Info, action: String? = null, onAction: (() -> Unit)? = null) {
    Column(Modifier.fillMaxWidth().padding(28.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.size(56.dp).clip(RoundedCornerShape(18.dp)).background(pal.surfaceElevated), contentAlignment = Alignment.Center) {
            Icon(icon, null, Modifier.size(26.dp), tint = pal.textMuted)
        }
        T(title, size = 15.sp, weight = FontWeight.Bold, align = TextAlign.Center)
        if (body != null) T(body, size = 13.sp, color = pal.textMuted, align = TextAlign.Center)
        if (action != null && onAction != null) Btn(action, onAction, kind = BtnKind.Outline, height = 44.dp)
    }
}

@Composable
fun ErrorBanner(text: String, modifier: Modifier = Modifier, onRetry: (() -> Unit)? = null, retryLabel: String = "Retry") {
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(pal.statusDangerSoft).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(AppIcons.Alert, null, Modifier.size(20.dp), tint = pal.statusDanger)
        T(text, Modifier.weight(1f), size = 13.sp, color = pal.statusDanger, weight = FontWeight.SemiBold)
        if (onRetry != null) T(retryLabel, Modifier.clip(RoundedCornerShape(8.dp)).clickable(onClick = onRetry).heightIn(min = 48.dp).padding(6.dp), size = 13.sp, weight = FontWeight.Bold, color = pal.statusDanger)
    }
}

@Composable
fun Notice(text: String, modifier: Modifier = Modifier, warning: Boolean = false, icon: ImageVector = AppIcons.Info) {
    val bg = if (warning) pal.statusWarningSoft else pal.statusInfoSoft
    val fg = if (warning) pal.statusWarning else pal.statusInfo
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(bg).padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(icon, null, Modifier.size(20.dp), tint = fg)
        T(text, Modifier.weight(1f), size = 13.sp, color = fg, weight = FontWeight.SemiBold)
    }
}

/** Dark hero band at the top of the main screens: decorative circles, then content. */
@Composable
fun HeroBand(modifier: Modifier = Modifier, bottomPadding: Dp = 44.dp, content: @Composable ColumnScope.() -> Unit) {
    val p = pal
    val actions=com.etsawaa.mail.ui.app.LocalAppActions.current
    androidx.compose.runtime.SideEffect { actions.statusBarHero(true) }
    Box(modifier.fillMaxWidth().background(p.hero)) {
        Canvas(Modifier.matchParentSize()) {
            drawCircle(p.brandPrimary.copy(alpha = 0.22f), radius = 130.dp.toPx(), center = Offset(size.width - 40.dp.toPx(), -20.dp.toPx()))
            drawCircle(p.accent.copy(alpha = 0.3f), radius = 60.dp.toPx(), center = Offset(70.dp.toPx(), size.height + 10.dp.toPx()), style = Stroke(2.dp.toPx()))
        }
        Column(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(start = 18.dp, end = 18.dp, top = 10.dp, bottom = bottomPadding),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            content = content,
        )
    }
}

/** Warm sheet that overlaps the hero band with rounded top corners. */
@Composable
fun PaperSheet(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier.fillMaxWidth().padding(top = 0.dp)
            .clip(RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp))
            .background(pal.surfaceBackground)
            .padding(start = 16.dp, end = 16.dp, top = 18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

/** Ring progress (rating, target). [fraction] is 0..1 (values above 1 draw a full ring). */
@Composable
fun Ring(fraction: Float, modifier: Modifier = Modifier, size: Dp = 120.dp, stroke: Dp = 11.dp, track: Color = Color(0x1FFFFFFF), color: Color = Color(0xFFE8332B), center: @Composable BoxScope.() -> Unit) {
    Box(modifier.size(size), contentAlignment = Alignment.Center) {
        Canvas(Modifier.matchParentSize()) {
            val s = stroke.toPx()
            drawArc(track, 0f, 360f, false, topLeft = Offset(s / 2, s / 2), size = androidx.compose.ui.geometry.Size(this.size.width - s, this.size.height - s), style = Stroke(s))
            drawArc(color, -90f, 360f * fraction.coerceIn(0f, 1f), false, topLeft = Offset(s / 2, s / 2), size = androidx.compose.ui.geometry.Size(this.size.width - s, this.size.height - s), style = Stroke(s, cap = StrokeCap.Round))
        }
        center()
    }
}

/** Small labelled number tile. */
@Composable
fun StatTile(label: String, value: String, modifier: Modifier = Modifier, valueColor: Color = pal.textPrimary, onClick: (() -> Unit)? = null) {
    AppCard(modifier, onClick = onClick, padding = PaddingValues(horizontal = 12.dp, vertical = 10.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            T(value, size = 20.sp, weight = FontWeight.Bold, color = valueColor, maxLines = 1)
            T(label, size = 11.sp, color = pal.textMuted, maxLines = 2)
        }
    }
}

/** Row of selectable chips (filters, tabs). */
@Composable
fun ChipRow(options: List<Pair<String, String>>, selected: String, onSelect: (String) -> Unit, modifier: Modifier = Modifier) {
    androidx.compose.foundation.lazy.LazyRow(modifier, horizontalArrangement = Arrangement.spacedBy(8.dp), contentPadding = PaddingValues(horizontal = 2.dp)) {
        items(options.size) { i ->
            val (key, text) = options[i]
            val on = key == selected
            Surface(
                onClick = { onSelect(key) },
                shape = RoundedCornerShape(999.dp),
                color = if (on) (if (pal.isDark) pal.textPrimary else pal.hero) else pal.surfaceCard,
                contentColor = if (on) (if (pal.isDark) pal.surfaceBackground else Color.White) else pal.textPrimary,
                border = if (on) null else BorderStroke(1.dp, pal.borderSubtle),
                modifier = Modifier.heightIn(min = 40.dp).semantics { this.selected = on },
            ) {
                Box(Modifier.padding(horizontal = 14.dp, vertical = 7.dp), contentAlignment = Alignment.Center) {
                    Text(text, fontFamily = CairoFontFamily, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1)
                }
            }
        }
    }
}

/** Initials avatar used when there is no photo. */
@Composable
fun InitialsAvatar(name: String, size: Dp = 42.dp, bg: Color = pal.brandAction, fg: Color = Color.White, square: Boolean = false) {
    Box(
        Modifier.size(size).clip(if (square) RoundedCornerShape(size / 3) else CircleShape).background(bg),
        contentAlignment = Alignment.Center,
    ) { T(name.trim().take(1).ifBlank { "?" }.uppercase(), size = (size.value * 0.4f).sp, weight = FontWeight.Bold, color = fg) }
}

/** Simple list row: leading slot, title, subtitle, trailing slot. */
@Composable
fun ListRow(
    title: String,
    modifier: Modifier = Modifier,
    subtitle: String? = null,
    onClick: (() -> Unit)? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
) {
    Row(
        modifier.fillMaxWidth()
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .heightIn(min = 46.dp)
            .padding(horizontal = 12.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        leading?.invoke()
        Column(Modifier.weight(1f)) {
            T(title, size = 14.sp, weight = FontWeight.Bold, maxLines = 1)
            if (!subtitle.isNullOrBlank()) T(subtitle, size = 12.sp, color = pal.textMuted, maxLines = 2)
        }
        trailing?.invoke(this)
    }
}

@Composable
fun Divider() = Box(Modifier.fillMaxWidth().height(1.dp).background(pal.borderSubtle))

/** Centred column that keeps forms readable on tablets and unfolded foldables. */
@Composable
fun Readable(modifier: Modifier = Modifier, max: Dp = 560.dp, content: @Composable ColumnScope.() -> Unit) {
    Box(modifier.fillMaxWidth(), contentAlignment = Alignment.TopCenter) {
        Column(Modifier.widthIn(max = max).fillMaxWidth(), content = content)
    }
}

@Composable
fun FullScreenMessage(title: String, body: String, icon: ImageVector = AppIcons.Lock, action: String? = null, onAction: (() -> Unit)? = null) {
    val actions=com.etsawaa.mail.ui.app.LocalAppActions.current
    androidx.compose.runtime.SideEffect { actions.statusBarHero(false) }
    Box(Modifier.fillMaxSize().background(pal.surfaceBackground), contentAlignment = Alignment.Center) {
        Box(Modifier.align(Alignment.TopEnd).windowInsetsPadding(WindowInsets.statusBars).padding(16.dp)) { com.etsawaa.mail.ui.app.ThemeLangButtons() }
        EmptyState(title, body, icon, action, onAction)
    }
}

/** Status count card coloured like the website's summary cards; the selected one gets a ring. */
@Composable
fun StatusCountCard(status: String, count: String, label: String, selected: Boolean, onClick: () -> Unit, modifier: Modifier = Modifier, trailing: (@Composable () -> Unit)? = null) {
    val (bg, fg) = statusTone(status) ?: (pal.surfaceCard to pal.textPrimary)
    val shape = RoundedCornerShape(14.dp)
    Column(
        modifier.widthIn(min = 84.dp, max = 140.dp).clip(shape).background(bg)
            .border(if (selected) 2.5.dp else if (statusTone(status) == null) 1.dp else 0.dp, if (selected) pal.textPrimary else pal.borderSubtle, shape)
            .clickable(role = Role.Button, onClick = onClick).padding(horizontal = 10.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(1.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            T(count, size = 18.sp, weight = FontWeight.Bold, color = fg, maxLines = 1)
            trailing?.invoke()
        }
        T(label, size = 11.sp, weight = FontWeight.SemiBold, color = fg.copy(alpha = 0.92f), maxLines = 1)
    }
}

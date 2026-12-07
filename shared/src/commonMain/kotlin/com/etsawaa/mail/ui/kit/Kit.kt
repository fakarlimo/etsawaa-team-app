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
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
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
    Text(
    text = text,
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
    padding: PaddingValues = PaddingValues(16.dp),
    color: Color = pal.surfaceCard,
    content: @Composable ColumnScope.() -> Unit,
) {
    val shape = RoundedCornerShape(24.dp)
    val plain = color == pal.surfaceCard
    Column(
        modifier
            .fillMaxWidth()
            .then(if (plain && !pal.isDark) Modifier.shadow(10.dp, shape, ambientColor = Color(0x0F3A0A0C), spotColor = Color(0x143A0A0C)) else Modifier)
            .clip(shape)
            .background(color)
            .then(if (plain && pal.isDark) Modifier.border(1.dp, pal.borderSubtle, shape) else Modifier)
            .then(if (onClick != null) Modifier.clickable(role = Role.Button, onClick = onClick) else Modifier)
            .padding(padding),
        verticalArrangement = Arrangement.spacedBy(12.dp),
        content = content,
    )
}

@Composable
fun SectionTitle(text: String, modifier: Modifier = Modifier, action: String? = null, onAction: (() -> Unit)? = null) {
    Row(modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        T(text, Modifier.weight(1f), size = 17.sp, weight = FontWeight.ExtraBold)
        if (action != null && onAction != null) {
            T(action, Modifier.clip(RoundedCornerShape(10.dp)).clickable(onClick = onAction).heightIn(min = 44.dp).padding(horizontal = 6.dp, vertical = 10.dp), size = 13.5.sp, weight = FontWeight.Medium, color = pal.brandActionText)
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
        BtnKind.Dark -> Triple(if (pal.isDark) pal.surfaceElevated else pal.textPrimary, Color.White, null)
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
        shape = RoundedCornerShape(16.dp),
        color = if (active || kind == BtnKind.Ghost) bg else pal.borderSubtle,
        contentColor = if (active) fg else pal.textMuted,
        border = border?.let { BorderStroke(1.dp, it) },
    ) {
        Row(Modifier.padding(horizontal = 20.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
            if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = fg)
            else if (icon != null) Icon(icon, null, Modifier.size(19.dp))
            if (busy || icon != null) Spacer(Modifier.size(8.dp))
            Text(text, fontFamily = CairoFontFamily, fontWeight = FontWeight.Bold, fontSize = 15.5.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** True inside the red page header, so header buttons pick the on-red style by default. */
val LocalOnHero = androidx.compose.runtime.staticCompositionLocalOf { false }

/** Rounded 46dp icon button used in headers and cards (theme, language, back, bell, actions). */
@Composable
fun RoundIcon(
    icon: ImageVector,
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    onHero: Boolean = LocalOnHero.current,
    badge: Int = 0,
) {
    Box(modifier.size(46.dp)) {
        Surface(
            onClick = onClick,
            shape = RoundedCornerShape(16.dp),
            color = if (onHero) pal.heroChip else pal.surfaceCard,
            contentColor = if (onHero) pal.heroText else pal.textPrimary,
            border = if (onHero) null else BorderStroke(1.dp, pal.borderSubtle),
            modifier = Modifier.size(46.dp).semantics { contentDescription = label },
        ) {
            Box(contentAlignment = Alignment.Center) { Icon(icon, null, Modifier.size(22.dp)) }
        }
        if (badge > 0) {
            Box(
                Modifier.align(Alignment.TopStart).offset(x = (-5).dp, y = (-5).dp).height(20.dp).widthIn(min = 20.dp).clip(CircleShape)
                    .background(if (onHero) Color.White else pal.brandAction).padding(horizontal = 5.dp),
                contentAlignment = Alignment.Center,
            ) { T(if (badge > 99) "99+" else badge.toString(), size = 11.sp, weight = FontWeight.ExtraBold, color = if (onHero) pal.onAccent else Color.White, maxLines = 1) }
        }
    }
}

@Composable
fun Pill(text: String, bg: Color, fg: Color, modifier: Modifier = Modifier) {
    T(text, modifier.clip(RoundedCornerShape(999.dp)).background(bg).padding(horizontal = 10.dp, vertical = 3.dp), size = 11.5.sp, weight = FontWeight.Bold, color = fg, maxLines = 1)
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
    val shape = RoundedCornerShape(16.dp)
    Row(
        modifier.fillMaxWidth().heightIn(min = 48.dp).clip(shape).background(pal.surfaceCard)
            .border(if (focused) 1.5.dp else 1.dp, if (focused) pal.brandAction else pal.borderSubtle, shape)
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(AppIcons.Search, null, Modifier.size(20.dp), tint = if (focused) pal.brandActionText else pal.textMuted)
        Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
            if (value.isEmpty()) T(placeholder, size = 15.sp, color = pal.textMuted, maxLines = 1)
            androidx.compose.foundation.text.BasicTextField(
                value = value,
                onValueChange = onChange,
                singleLine = true,
                textStyle = androidx.compose.ui.text.TextStyle(fontFamily = CairoFontFamily, fontSize = 15.sp, color = pal.textPrimary, textDirection = androidx.compose.ui.text.style.TextDirection.Content),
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
        T(label, size = 13.sp, weight = FontWeight.Bold, color = pal.textBody)
        OutlinedTextField(
            value = value,
            onValueChange = onChange,
            modifier = Modifier.fillMaxWidth().semantics { contentDescription = label },
            enabled = enabled,
            singleLine = singleLine,
            minLines = minLines,
            isError = error != null,
            shape = RoundedCornerShape(16.dp),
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
        Box(Modifier.size(64.dp).clip(RoundedCornerShape(22.dp)).background(pal.brandSoft), contentAlignment = Alignment.Center) {
            Icon(icon, null, Modifier.size(28.dp), tint = pal.brandActionText)
        }
        T(title, size = 16.sp, weight = FontWeight.ExtraBold, align = TextAlign.Center)
        if (body != null) T(body, size = 13.sp, color = pal.textMuted, align = TextAlign.Center)
        if (action != null && onAction != null) Btn(action, onAction, kind = BtnKind.Outline, height = 44.dp)
    }
}

@Composable
fun ErrorBanner(text: String, modifier: Modifier = Modifier, onRetry: (() -> Unit)? = null, retryLabel: String = "Retry") {
    Row(
        modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(pal.statusDangerSoft).padding(horizontal = 14.dp, vertical = 12.dp),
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
        modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(bg).padding(14.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Icon(icon, null, Modifier.size(20.dp), tint = fg)
        T(text, Modifier.weight(1f), size = 13.sp, color = fg, weight = FontWeight.SemiBold)
    }
}

/** Logo-red hero band at the top of the main screens (design 4). Pair with [PaperSheet] pulled up by 30dp. */
@Composable
fun HeroBand(modifier: Modifier = Modifier, bottomPadding: Dp = 44.dp, content: @Composable ColumnScope.() -> Unit) {
    val p = pal
    val actions=com.etsawaa.mail.ui.app.LocalAppActions.current
    androidx.compose.runtime.SideEffect { actions.statusBarHero(true) }
    Box(modifier.fillMaxWidth().background(p.hero)) {
        Column(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.statusBars).padding(start = 22.dp, end = 22.dp, top = 12.dp, bottom = bottomPadding),
            verticalArrangement = Arrangement.spacedBy(18.dp),
            content = content,
        )
    }
}

/** Warm sheet that overlaps the hero band with rounded top corners. */
@Composable
fun PaperSheet(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier.fillMaxWidth().offset(y = (-30).dp)
            .clip(RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp))
            .background(pal.surfaceBackground)
            .padding(start = 18.dp, end = 18.dp, top = 22.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
        content = content,
    )
}

/** Ring progress (rating, target). [fraction] is 0..1 (values above 1 draw a full ring). */
@Composable
fun Ring(fraction: Float, modifier: Modifier = Modifier, size: Dp = 120.dp, stroke: Dp = 11.dp, track: Color = Color(0x2EFFFFFF), color: Color = Color.White, center: @Composable BoxScope.() -> Unit) {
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
    AppCard(modifier, onClick = onClick, padding = PaddingValues(horizontal = 16.dp, vertical = 14.dp)) {
        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
            T(label, size = 12.5.sp, color = pal.textMuted, maxLines = 2)
            T(value, size = 24.sp, weight = FontWeight.ExtraBold, color = valueColor, maxLines = 1)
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
                color = if (on) pal.brandAction else pal.surfaceCard,
                contentColor = if (on) Color.White else pal.textPrimary,
                border = if (on) null else BorderStroke(1.dp, pal.borderSubtle),
                modifier = Modifier.heightIn(min = 40.dp).semantics { this.selected = on },
            ) {
                Box(Modifier.padding(horizontal = 14.dp, vertical = 7.dp), contentAlignment = Alignment.Center) {
                    Text(text, fontFamily = CairoFontFamily, fontWeight = FontWeight.Bold, fontSize = 13.5.sp, maxLines = 1)
                }
            }
        }
    }
}

/** Initials avatar used when there is no photo. */
@Composable
fun InitialsAvatar(name: String, size: Dp = 42.dp, bg: Color = pal.brandSoft, fg: Color = pal.brandActionText, square: Boolean = false) {
    Box(
        Modifier.size(size).clip(if (square) RoundedCornerShape(size * 0.34f) else CircleShape).background(bg),
        contentAlignment = Alignment.Center,
    ) { T(name.trim().take(1).ifBlank { "?" }.uppercase(), size = (size.value * 0.42f).sp, weight = FontWeight.ExtraBold, color = fg) }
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
            .heightIn(min = 52.dp)
            .padding(horizontal = 14.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        leading?.invoke()
        Column(Modifier.weight(1f)) {
            T(title, size = 15.sp, weight = FontWeight.Bold, maxLines = 1)
            if (!subtitle.isNullOrBlank()) T(subtitle, size = 12.5.sp, color = pal.textMuted, maxLines = 2)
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
    val shape = RoundedCornerShape(18.dp)
    Column(
        modifier.widthIn(min = 88.dp, max = 150.dp).clip(shape).background(bg)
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


/** Design 4 quick action: soft rounded square with an icon, label underneath. */
@Composable
fun QuickAction(label: String, icon: ImageVector, modifier: Modifier = Modifier, badge: Int = 0, onClick: () -> Unit) {
    Column(
        modifier.clip(RoundedCornerShape(18.dp)).clickable(role = Role.Button, onClick = onClick).padding(vertical = 4.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(7.dp),
    ) {
        Box {
            Box(Modifier.size(58.dp).clip(RoundedCornerShape(20.dp)).background(pal.brandSoft), contentAlignment = Alignment.Center) {
                Icon(icon, null, Modifier.size(24.dp), tint = pal.brandActionText)
            }
            if (badge > 0) Box(
                Modifier.align(Alignment.TopStart).offset(x = (-4).dp, y = (-4).dp).height(20.dp).widthIn(min = 20.dp).clip(CircleShape).background(pal.brandAction).padding(horizontal = 5.dp),
                contentAlignment = Alignment.Center,
            ) { T(if (badge > 99) "99+" else badge.toString(), size = 11.sp, weight = FontWeight.ExtraBold, color = Color.White, maxLines = 1) }
        }
        T(label, size = 12.5.sp, weight = FontWeight.Medium, maxLines = 2, align = TextAlign.Center, lineHeight = 16.sp)
    }
}

/** Row of quick actions in equal columns (design 4: four across). */
@Composable
fun QuickActions(modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Top, content = content)
}

/** A label and value on the hero band, with an optional thin bar under it. */
@Composable
fun HeroStat(label: String, value: String, fraction: Float? = null, modifier: Modifier = Modifier) {
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            T(label, Modifier.weight(1f), size = 14.sp, color = pal.heroMuted, maxLines = 1)
            T(value, size = 14.5.sp, weight = FontWeight.ExtraBold, color = pal.heroText, maxLines = 1)
        }
        if (fraction != null) Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(pal.heroChip)) {
            Box(Modifier.fillMaxWidth(fraction.coerceIn(0f, 1f)).height(6.dp).clip(RoundedCornerShape(3.dp)).background(Color.White))
        }
    }
}

/** One stop on a day timeline: time, dot and line, then a card. */
@Composable
fun TimelineRow(
    time: String,
    title: String,
    subtitle: String?,
    dot: Color,
    modifier: Modifier = Modifier,
    last: Boolean = false,
    onClick: (() -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
) {
    Row(modifier.fillMaxWidth().height(androidx.compose.foundation.layout.IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        T(time, Modifier.widthIn(min = 46.dp).padding(top = 16.dp), size = 13.5.sp, weight = FontWeight.Bold, maxLines = 1)
        Column(Modifier.width(12.dp).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
            Box(Modifier.padding(top = 19.dp).size(12.dp).border(3.dp, pal.surfaceBackground, CircleShape).padding(0.dp).clip(CircleShape).background(dot))
            if (!last) Box(Modifier.weight(1f).width(2.dp).background(pal.borderSubtle))
        }
        Column(
            Modifier.weight(1f).padding(vertical = 4.dp).clip(RoundedCornerShape(18.dp)).background(pal.surfaceCard)
                .then(if (pal.isDark) Modifier.border(1.dp, pal.borderSubtle, RoundedCornerShape(18.dp)) else Modifier)
                .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                T(title, Modifier.weight(1f), size = 15.sp, weight = FontWeight.Bold, maxLines = 1)
                trailing?.invoke()
            }
            if (!subtitle.isNullOrBlank()) T(subtitle, size = 12.5.sp, color = pal.textMuted, maxLines = 2)
        }
    }
}

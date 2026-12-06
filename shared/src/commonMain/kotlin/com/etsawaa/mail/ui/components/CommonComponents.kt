package com.etsawaa.mail.ui.components

import com.etsawaa.mail.resources.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import org.jetbrains.compose.resources.painterResource
import com.etsawaa.mail.ui.components.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.domain.MailboxFolder
import com.etsawaa.mail.ui.theme.CairoFontFamily
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette
import com.etsawaa.mail.ui.theme.MailIcons

@Composable
fun BrandLogoImage(
    width: Dp = 128.dp,
    modifier: Modifier = Modifier,
) {
    Image(
        painter = painterResource(Res.drawable.logo_etsawaa),
        contentDescription = stringResource(Res.string.app_name),
        contentScale = ContentScale.Fit,
        modifier = modifier.width(width),
    )
}

@Composable
fun InitialsAvatar(
    name: String?,
    email: String?,
    size: Dp = 40.dp,
    unreadAccent: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val palette = LocalEtsawaaPalette.current
    val initials = remember(name, email) { EmailUtils.extractInitials(name, email) }
    val bg = if (unreadAccent) palette.brandAction else palette.avatarReadBg

    Box(
        contentAlignment = Alignment.Center,
        modifier = modifier
            .size(size)
            .clip(RoundedCornerShape(6.dp))
            .background(bg),
    ) {
        Text(
            text = initials,
            color = Color.White,
            fontFamily = CairoFontFamily,
            fontWeight = FontWeight.Bold,
            fontSize = (size.value * 0.36f).sp,
            maxLines = 1,
        )
    }
}

@Composable
fun HorizontalHairline(modifier: Modifier = Modifier) {
    val palette = LocalEtsawaaPalette.current
    Box(
        modifier = modifier
            .fillMaxWidth()
            .height(1.dp)
            .background(palette.borderSubtle),
    )
}

@Composable
fun VerticalHairline(modifier: Modifier = Modifier) {
    val palette = LocalEtsawaaPalette.current
    Box(
        modifier = modifier
            .width(1.dp)
            .fillMaxHeight()
            .background(palette.borderSubtle),
    )
}

@Composable
fun EtsawaaPrimaryButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    loading: Boolean = false,
    leadingIcon: ImageVector? = null,
    trailingIcon: ImageVector? = null,
) {
    val palette = LocalEtsawaaPalette.current
    Button(
        onClick = onClick,
        enabled = enabled && !loading,
        shape = RoundedCornerShape(8.dp),
        colors = ButtonDefaults.buttonColors(
            containerColor = palette.brandAction,
            contentColor = Color.White,
            disabledContainerColor = palette.brandAction.copy(alpha = 0.5f),
            disabledContentColor = Color.White.copy(alpha = 0.8f),
        ),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
        elevation = ButtonDefaults.buttonElevation(0.dp, 0.dp, 0.dp, 0.dp, 0.dp),
        modifier = modifier.heightIn(min = 48.dp),
    ) {
        if (loading) {
            CircularProgressIndicator(
                color = Color.White,
                strokeWidth = 2.dp,
                modifier = Modifier.size(18.dp),
            )
            Spacer(Modifier.width(8.dp))
        } else if (leadingIcon != null) {
            Icon(leadingIcon, contentDescription = null, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.Bold,
            maxLines = 1,
        )
        if (!loading && trailingIcon != null) {
            Spacer(Modifier.width(8.dp))
            Icon(trailingIcon, contentDescription = null, modifier = Modifier.size(18.dp))
        }
    }
}

@Composable
fun EtsawaaOutlineButton(
    text: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    leadingIcon: ImageVector? = null,
) {
    val palette = LocalEtsawaaPalette.current
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        shape = RoundedCornerShape(8.dp),
        border = BorderStroke(1.dp, palette.borderStrong),
        colors = ButtonDefaults.outlinedButtonColors(
            containerColor = palette.surfaceCard,
            contentColor = palette.textPrimary,
        ),
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
        modifier = modifier.heightIn(min = 48.dp),
    ) {
        if (leadingIcon != null) {
            Icon(leadingIcon, contentDescription = null, modifier = Modifier.size(17.dp), tint = palette.textMuted)
            Spacer(Modifier.width(8.dp))
        }
        Text(
            text = text,
            style = MaterialTheme.typography.labelLarge,
            color = palette.textPrimary,
            maxLines = 1,
        )
    }
}

@Composable
fun EtsawaaTextField(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    forceLtr: Boolean = false,
    isPassword: Boolean = false,
    singleLine: Boolean = true,
    minLines: Int = 1,
    keyboardOptions: KeyboardOptions = KeyboardOptions.Default,
    keyboardActions: KeyboardActions = KeyboardActions.Default,
) {
    val palette = LocalEtsawaaPalette.current
    var passwordVisible by remember { mutableStateOf(false) }

    Column(modifier = modifier) {
        if (label.isNotEmpty()) {
            Text(
                text = label,
                style = MaterialTheme.typography.bodySmall,
                fontWeight = FontWeight.SemiBold,
                color = palette.textPrimary,
                modifier = Modifier.padding(bottom = 6.dp),
            )
        }
        val fieldContent: @Composable () -> Unit = {
            OutlinedTextField(
                value = value,
                onValueChange = onValueChange,
                placeholder = if (placeholder.isNotEmpty()) {
                    { Text(placeholder, color = palette.textFaint, style = MaterialTheme.typography.bodyMedium) }
                } else null,
                singleLine = singleLine,
                minLines = minLines,
                visualTransformation = if (isPassword && !passwordVisible) PasswordVisualTransformation() else VisualTransformation.None,
                keyboardOptions = keyboardOptions,
                keyboardActions = keyboardActions,
                trailingIcon = if (isPassword) {
                    {
                        IconButton(onClick = { passwordVisible = !passwordVisible }) {
                            Icon(
                                imageVector = if (passwordVisible) MailIcons.EyeOff else MailIcons.Eye,
                                contentDescription = stringResource(if (passwordVisible) Res.string.hide_password else Res.string.show_password),
                                tint = palette.textMuted,
                                modifier = Modifier.size(20.dp),
                            )
                        }
                    }
                } else null,
                shape = RoundedCornerShape(8.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = palette.surfaceCard,
                    unfocusedContainerColor = palette.surfaceCard,
                    focusedBorderColor = palette.brandAction,
                    unfocusedBorderColor = palette.borderStrong,
                    focusedTextColor = palette.textPrimary,
                    unfocusedTextColor = palette.textPrimary,
                    cursorColor = palette.brandAction,
                ),
                textStyle = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        if (forceLtr) {
            CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                fieldContent()
            }
        } else {
            fieldContent()
        }
    }
}

@Composable
fun StatusBanner(
    text: String,
    isError: Boolean,
    modifier: Modifier = Modifier,
) {
    val palette = LocalEtsawaaPalette.current
    val bg = if (isError) palette.statusDangerSoft else palette.statusSuccessSoft
    val fg = if (isError) palette.statusDanger else palette.statusSuccess
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(8.dp))
            .background(bg)
            .border(1.dp, fg.copy(alpha = 0.35f), RoundedCornerShape(8.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
    ) {
        if (!isError) {
            Icon(MailIcons.Check, contentDescription = null, tint = fg, modifier = Modifier.size(16.dp))
        }
        Text(
            text = text,
            style = MaterialTheme.typography.bodyMedium,
            fontWeight = FontWeight.SemiBold,
            color = fg,
        )
    }
}

@Composable
fun localizedFolderName(folder: MailboxFolder): String = when (folder.role) {
    "inbox" -> stringResource(Res.string.role_inbox)
    "drafts" -> stringResource(Res.string.role_drafts)
    "sent" -> stringResource(Res.string.role_sent)
    "archive" -> stringResource(Res.string.role_archive)
    "junk" -> stringResource(Res.string.role_junk)
    "trash" -> stringResource(Res.string.role_trash)
    else -> folder.name
}

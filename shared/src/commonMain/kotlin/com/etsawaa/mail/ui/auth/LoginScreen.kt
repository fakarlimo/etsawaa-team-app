package com.etsawaa.mail.ui.auth

import com.etsawaa.mail.resources.*
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import com.etsawaa.mail.ui.components.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.ui.components.BrandLogoImage
import com.etsawaa.mail.ui.components.EtsawaaOutlineButton
import com.etsawaa.mail.ui.components.EtsawaaPrimaryButton
import com.etsawaa.mail.ui.components.EtsawaaTextField
import com.etsawaa.mail.ui.components.StatusBanner
import com.etsawaa.mail.ui.components.VerticalHairline
import com.etsawaa.mail.ui.theme.LocalEtsawaaPalette
import com.etsawaa.mail.ui.theme.MailIcons

@Composable
fun LoginScreen(
    currentLang: AppLang,
    isSubmitting: Boolean,
    errorMessage: String?,
    onToggleLanguage: () -> Unit,
    onSubmitLogin: (email: String, password: String) -> Unit,
) {
    val palette = LocalEtsawaaPalette.current
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }

    BoxWithConstraints(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.surfaceCard)
            .statusBarsPadding()
            .imePadding()
            .testTag("login_screen"),
    ) {
        val showSplitBrandPane = maxWidth >= 760.dp

        Row(modifier = Modifier.fillMaxSize()) {
            if (showSplitBrandPane) {
                Column(
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .weight(1.1f)
                        .fillMaxHeight()
                        .background(palette.surfaceBackground)
                        .padding(40.dp),
                ) {
                    BrandLogoImage(width = 250.dp)
                    Spacer(Modifier.height(28.dp))
                    Box(
                        modifier = Modifier
                            .width(48.dp)
                            .height(2.dp)
                            .background(palette.brandPrimary),
                    )
                    Spacer(Modifier.height(18.dp))
                    Text(
                        text = stringResource(Res.string.app_name),
                        style = MaterialTheme.typography.headlineMedium,
                        color = palette.textPrimary,
                        textAlign = TextAlign.Center,
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = stringResource(Res.string.brand_tagline),
                        style = MaterialTheme.typography.bodyLarge,
                        color = palette.textMuted,
                        textAlign = TextAlign.Center,
                    )
                }
                VerticalHairline()
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxHeight()
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 24.dp, vertical = 20.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    if (!showSplitBrandPane) {
                        BrandLogoImage(width = 122.dp)
                    } else {
                        Spacer(Modifier.width(1.dp))
                    }
                    EtsawaaOutlineButton(
                        text = if (currentLang == AppLang.AR) stringResource(Res.string.english) else stringResource(Res.string.arabic),
                        leadingIcon = MailIcons.Languages,
                        onClick = onToggleLanguage,
                        modifier = Modifier.testTag("login_lang_switch"),
                    )
                }

                Spacer(Modifier.weight(1f))

                Column(
                    modifier = Modifier
                        .widthIn(max = 400.dp)
                        .fillMaxWidth()
                        .align(Alignment.CenterHorizontally)
                        .padding(vertical = 24.dp),
                ) {
                    Text(
                        text = stringResource(Res.string.sign_in_title),
                        style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Bold,
                        color = palette.textPrimary,
                    )
                    Spacer(Modifier.height(8.dp))
                    Box(
                        modifier = Modifier
                            .width(40.dp)
                            .height(2.dp)
                            .background(palette.brandPrimary),
                    )

                    if (!errorMessage.isNullOrBlank()) {
                        Spacer(Modifier.height(20.dp))
                        StatusBanner(
                            text = errorMessage,
                            isError = true,
                            modifier = Modifier.testTag("login_error_banner"),
                        )
                    }

                    Spacer(Modifier.height(26.dp))

                    EtsawaaTextField(
                        value = email,
                        onValueChange = { email = it },
                        label = stringResource(Res.string.email),
                        placeholder = stringResource(Res.string.email_hint),
                        forceLtr = true,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Email,
                            imeAction = ImeAction.Next,
                        ),
                        modifier = Modifier.testTag("login_email_field"),
                    )

                    Spacer(Modifier.height(18.dp))

                    EtsawaaTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = stringResource(Res.string.password),
                        forceLtr = true,
                        isPassword = true,
                        keyboardOptions = KeyboardOptions(
                            keyboardType = KeyboardType.Password,
                            imeAction = ImeAction.Done,
                        ),
                        keyboardActions = KeyboardActions(
                            onDone = {
                                if (email.isNotBlank() && password.isNotBlank()) {
                                    onSubmitLogin(email, password)
                                }
                            }
                        ),
                        modifier = Modifier.testTag("login_password_field"),
                    )

                    Spacer(Modifier.height(28.dp))

                    EtsawaaPrimaryButton(
                        text = stringResource(Res.string.sign_in),
                        loading = isSubmitting,
                        enabled = email.isNotBlank() && password.isNotBlank(),
                        trailingIcon = MailIcons.ArrowForward,
                        onClick = { onSubmitLogin(email, password) },
                        modifier = Modifier
                            .fillMaxWidth()
                            .testTag("login_submit_button"),
                    )
                }

                Spacer(Modifier.weight(1f))
            }
        }
    }
}

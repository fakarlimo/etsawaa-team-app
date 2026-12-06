package com.etsawaa.mail.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.etsawaa.mail.R
import java.util.Locale

private val mainAddresses = setOf("notifications@etsawaa.com", "no-reply@etsawaa.com", "noreply@etsawaa.com", "support@etsawaa.com")
private val hugAddresses = setOf("employees@etsawaa.com", "hug@etsawaa.com")
private val hugDomains = setOf("employees.etsawaa.com", "hug.etsawaa.com")

@Composable
internal fun SenderAvatar(name: String?, email: String?, size: Dp, unreadAccent: Boolean = false) {
    val address = email.orEmpty().trim().lowercase(Locale.ROOT)
    val logo = when {
        address in mainAddresses -> R.drawable.sender_main
        address in hugAddresses || address.substringAfterLast('@', "") in hugDomains -> R.drawable.sender_staff
        else -> null
    }
    if (logo == null) InitialsAvatar(name, email, size = size, unreadAccent = unreadAccent)
    else Image(painterResource(logo), null, Modifier.size(size).clip(RoundedCornerShape(8.dp)), contentScale = ContentScale.Crop)
}

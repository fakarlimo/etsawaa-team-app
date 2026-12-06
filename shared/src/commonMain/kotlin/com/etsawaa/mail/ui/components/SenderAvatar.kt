package com.etsawaa.mail.ui.components

import com.etsawaa.mail.resources.*
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import org.jetbrains.compose.resources.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

private val mainAddresses = setOf("notifications@etsawaa.com", "no-reply@etsawaa.com", "noreply@etsawaa.com", "support@etsawaa.com")
private val hugAddresses = setOf("employees@etsawaa.com", "hug@etsawaa.com")
private val hugDomains = setOf("employees.etsawaa.com", "hug.etsawaa.com")

@Composable
internal fun SenderAvatar(name: String?, email: String?, size: Dp, unreadAccent: Boolean = false) {
    val address = email.orEmpty().trim().lowercase()
    val logo = when {
        address in mainAddresses -> Res.drawable.sender_main
        address in hugAddresses || address.substringAfterLast('@', "") in hugDomains -> Res.drawable.sender_staff
        else -> null
    }
    if (logo == null) InitialsAvatar(name, email, size = size, unreadAccent = unreadAccent)
    else Image(painterResource(logo), null, Modifier.size(size).clip(RoundedCornerShape(8.dp)), contentScale = ContentScale.Crop)
}

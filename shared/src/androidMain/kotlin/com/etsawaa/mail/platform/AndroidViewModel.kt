package com.etsawaa.mail.platform

import android.content.Context
import com.etsawaa.mail.data.MailRepository
import com.etsawaa.mail.domain.EmailUtils
import com.etsawaa.mail.ui.mailbox.MailViewModel
import com.etsawaa.mail.updater.AppUpdate
import kotlinx.coroutines.flow.StateFlow

fun createAndroidMailViewModel(
    context: Context,
    repository: MailRepository,
    foreground: StateFlow<Boolean>,
    hasPush: () -> Boolean,
    updates: AppUpdate,
): MailViewModel {
    val platform = AndroidPlatformUi(context)
    return MailViewModel(repository, foreground, hasPush, { handle ->
        platform.readFile(handle, EmailUtils.MAX_ATTACHMENT_BYTES.toInt())
    }, updates)
}

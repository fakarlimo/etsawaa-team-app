package com.etsawaa.mail.staff

import android.content.Context
import androidx.work.WorkManager
import com.etsawaa.mail.BuildConfig
import com.etsawaa.mail.notifications.StaffNotifications
import com.etsawaa.mail.ui.staff.PortalImages

fun createStaffRepository(context: Context): StaffRepository {
    val store = StaffSessionStore(context)
    return StaffRepository(
        store = store,
        client = StaffClient(store, BuildConfig.STAFF_SUPABASE_URL, BuildConfig.STAFF_SUPABASE_KEY),
        i18n = StaffI18n { name -> context.assets.open(name).bufferedReader().use { it.readText() } },
        platformId = "android",
        appVersion = BuildConfig.VERSION_NAME,
        onClearAccount = {
            PortalImages.clear()
            StaffNotifications.cancelAll(context)
            WorkManager.getInstance(context).cancelAllWorkByTag("staff")
        },
    )
}

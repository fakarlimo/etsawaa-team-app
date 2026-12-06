package com.etsawaa.mail

import com.etsawaa.mail.data.AndroidMailPlatform
import android.app.Application
import com.etsawaa.mail.data.MailDatabase
import com.etsawaa.mail.data.openMailDatabase
import com.etsawaa.mail.data.MailRepository
import com.etsawaa.mail.data.MobileApiClient
import com.etsawaa.mail.data.SecureSessionStore
import com.etsawaa.mail.notifications.AppNotificationHelper
import com.etsawaa.mail.notifications.AppVisibilityTracker
import com.etsawaa.mail.notifications.MailWorkScheduler
import com.etsawaa.mail.updater.ApkUpdateManager
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

class EtsawaaMailApp : Application() {
    private val appScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    lateinit var sessionStore: SecureSessionStore
        private set
    lateinit var database: MailDatabase
        private set
    lateinit var apiClient: MobileApiClient
        private set
    lateinit var repository: MailRepository
        private set
    lateinit var updateManager: ApkUpdateManager
        private set
    lateinit var staff: com.etsawaa.mail.staff.StaffRepository
        private set

    override fun onCreate() {
        super.onCreate()
        AppVisibilityTracker.register()
        AppNotificationHelper.ensureChannels(this)

        sessionStore = SecureSessionStore(this)
        database = openMailDatabase(this)
        apiClient = MobileApiClient(
            sessionStore = sessionStore,
            onSessionRevoked = { repository.handleSessionRevoked() },
        )
        repository = MailRepository(
            platform = AndroidMailPlatform(this, sessionStore, apiClient),
            sessionStore = sessionStore,
            db = database,
            apiClient = apiClient,
        )
        staff = com.etsawaa.mail.staff.createStaffRepository(this)
        updateManager = ApkUpdateManager(
            context = this,
            apiClient = apiClient,
        )

        appScope.launch {
            if (sessionStore.prefsFlow.first().isSignedIn) {
                MailWorkScheduler.schedulePeriodicSync(this@EtsawaaMailApp)
            }
        }
    }
}

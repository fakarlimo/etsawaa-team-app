package com.etsawaa.mail

import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.etsawaa.mail.domain.AppLang
import com.etsawaa.mail.domain.ThemeMode
import kotlinx.coroutines.runBlocking
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@OptIn(ExperimentalTestApi::class)
@RunWith(AndroidJUnit4::class)
class MailAppUiTest {

    @get:Rule
    val composeRule = createAndroidComposeRule<MainActivity>()

    private fun editableFieldIn(wrapperTag: String): SemanticsNodeInteraction =
        composeRule.onNode(hasSetTextAction() and hasAnyAncestor(hasTestTag(wrapperTag)))

    @Before
    fun resetCleanSignedOutState() {
        val app = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as EtsawaaMailApp
        runBlocking {
            app.repository.signOut()
            app.sessionStore.setLanguage(AppLang.EN)
            app.sessionStore.setThemeMode(ThemeMode.LIGHT)
        }
        composeRule.waitUntilExactlyOneExists(hasTestTag("login_screen"), timeoutMillis = 15_000)
    }

    @Test
    fun loginScreen_togglesEnglishAndArabicRtl_andShowsAuthErrorOnBadPassword() {
        composeRule.onNodeWithText("Sign in to your mailbox").assertIsDisplayed()

        // Switch to Arabic (RTL)
        composeRule.onNodeWithTag("login_lang_switch").performClick()
        composeRule.waitUntilExactlyOneExists(hasText("سجّل الدخول إلى بريدك"), timeoutMillis = 5_000)
        composeRule.onNodeWithText("سجّل الدخول إلى بريدك").assertIsDisplayed()

        // Switch back to English (LTR)
        composeRule.onNodeWithTag("login_lang_switch").performClick()
        composeRule.waitUntilExactlyOneExists(hasText("Sign in to your mailbox"), timeoutMillis = 5_000)

        // Submit wrong password using username without @etsawaa.com (auto-domain)
        editableFieldIn("login_email_field").performTextInput("sara")
        editableFieldIn("login_password_field").performTextInput("WrongPassword999!")
        composeRule.onNodeWithTag("login_submit_button").performScrollTo().performClick()

        composeRule.waitUntilExactlyOneExists(hasTestTag("login_error_banner"), timeoutMillis = 15_000)
        composeRule.onNodeWithTag("login_error_banner").assertIsDisplayed()
    }

    @Test
    fun endToEnd_signIn_safeHtmlBlockedImages_richTextComposeSend_settingsAndSignOut() {
        // 1. Sign in against local Mobile API + Mock Stalwart
        editableFieldIn("login_email_field").performTextInput("sara")
        editableFieldIn("login_password_field").performTextInput("TestPass1234!")
        composeRule.onNodeWithTag("login_submit_button").performScrollTo().performClick()

        // Wait for either first-run Android 13+ notification rationale dialog OR main adaptive shell
        composeRule.waitUntil(timeoutMillis = 20_000) {
            composeRule.onAllNodesWithTag("notif_not_now_button").fetchSemanticsNodes().isNotEmpty() ||
                composeRule.onAllNodesWithTag("adaptive_mail_shell").fetchSemanticsNodes().isNotEmpty()
        }

        // Dismiss first-run notification rationale dialog if shown on API 33+
        if (composeRule.onAllNodesWithTag("notif_not_now_button").fetchSemanticsNodes().isNotEmpty()) {
            composeRule.onNodeWithTag("notif_not_now_button").performClick()
        }

        composeRule.waitUntilExactlyOneExists(hasTestTag("adaptive_mail_shell"), timeoutMillis = 15_000)

        // 2. Verify seeded inbox messages loaded and open message with external tracking image
        composeRule.waitUntilExactlyOneExists(hasTestTag("message_row_em_101"), timeoutMillis = 15_000)
        composeRule.onNodeWithTag("message_row_em_101").performClick()

        composeRule.waitUntilExactlyOneExists(hasTestTag("message_reader_screen"), timeoutMillis = 20_000)
        composeRule.waitUntilExactlyOneExists(hasTestTag("blocked_images_banner"), timeoutMillis = 25_000)
        composeRule.onNodeWithTag("blocked_images_banner").assertIsDisplayed()

        // Tap "Show images" -> remote images allowed for this message and banner disappears
        composeRule.onNodeWithTag("show_images_button").performClick()
        composeRule.waitUntilDoesNotExist(hasTestTag("blocked_images_banner"), timeoutMillis = 20_000)

        // Return to list if on 1-pane compact screen
        if (composeRule.onAllNodesWithTag("reader_back_button").fetchSemanticsNodes().isNotEmpty()) {
            composeRule.onNodeWithTag("reader_back_button").performClick()
        }

        // 3. Open Rich-Text Compose editor, format & send a message
        composeRule.waitUntil(timeoutMillis = 5_000) {
            composeRule.onAllNodesWithTag("fab_compose").fetchSemanticsNodes().isNotEmpty() ||
                composeRule.onAllNodesWithTag("sidebar_compose_button").fetchSemanticsNodes().isNotEmpty() ||
                composeRule.onAllNodesWithTag("rail_compose_button").fetchSemanticsNodes().isNotEmpty()
        }
        when {
            composeRule.onAllNodesWithTag("fab_compose").fetchSemanticsNodes().isNotEmpty() ->
                composeRule.onNodeWithTag("fab_compose").performClick()
            composeRule.onAllNodesWithTag("sidebar_compose_button").fetchSemanticsNodes().isNotEmpty() ->
                composeRule.onNodeWithTag("sidebar_compose_button").performClick()
            else ->
                composeRule.onNodeWithTag("rail_compose_button").performClick()
        }

        composeRule.waitUntilExactlyOneExists(hasTestTag("compose_screen"), timeoutMillis = 10_000)
        composeRule.onNodeWithTag("rich_text_toolbar").assertIsDisplayed()
        composeRule.onNodeWithTag("compose_to_field").performTextInput("omar@etsawaa.com")
        composeRule.onNodeWithTag("compose_subject_field").performTextInput("Automated Rich Compose Verification")
        composeRule.onNodeWithTag("fmt_bold_btn").performClick()
        composeRule.onNodeWithTag("fmt_bullet_btn").performClick()
        composeRule.onNodeWithTag("compose_body_editor").performScrollTo().performTextInput("Verified bold bullet item from Android UI test")
        composeRule.onNodeWithTag("compose_send_button").performClick()

        composeRule.waitUntilDoesNotExist(hasTestTag("compose_screen"), timeoutMillis = 15_000)

        // 4. Open Settings, switch Dark theme, and sign out
        when {
            composeRule.onAllNodesWithTag("header_settings_button").fetchSemanticsNodes().isNotEmpty() ->
                composeRule.onNodeWithTag("header_settings_button").performClick()
            composeRule.onAllNodesWithTag("sidebar_settings_button").fetchSemanticsNodes().isNotEmpty() ->
                composeRule.onNodeWithTag("sidebar_settings_button").performClick()
            else ->
                composeRule.onNodeWithTag("rail_settings_button").performClick()
        }

        composeRule.waitUntilExactlyOneExists(hasTestTag("settings_screen"), timeoutMillis = 10_000)
        if (composeRule.onAllNodesWithText("Dark").fetchSemanticsNodes().isNotEmpty()) {
            composeRule.onNodeWithText("Dark").performScrollTo().performClick()
        }
        composeRule.onNodeWithTag("settings_signout_button").performClick()

        composeRule.waitUntilExactlyOneExists(hasTestTag("login_screen"), timeoutMillis = 10_000)
    }
}

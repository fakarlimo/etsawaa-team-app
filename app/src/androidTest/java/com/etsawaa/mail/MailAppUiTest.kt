package com.etsawaa.mail

import androidx.compose.runtime.*
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.etsawaa.mail.domain.*
import com.etsawaa.mail.staff.*
import com.etsawaa.mail.ui.app.*
import com.etsawaa.mail.ui.theme.EtsawaaTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** Offline fixtures render the unified linking flow without launching authenticated app services. */
class MailAppUiTest {
    @get:Rule val composeRule=createComposeRule()
    private fun render(stage:StaffStage=StaffStage.SIGNED_OUT,onVerify:(String)->Unit={}){
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        composeRule.setContent {
            var ar by remember{mutableStateOf(false)}
            var dark by remember{mutableStateOf(false)}
            EtsawaaTheme(if(dark)ThemeMode.DARK else ThemeMode.LIGHT,if(ar)AppLang.AR else AppLang.EN){
                CompositionLocalProvider(LocalTr provides Tr(StaffI18n(context),ar),LocalAppActions provides AppActions(dark,ar,{dark=!dark},{ar=!ar})){
                    LinkingFlow(StaffAuthState(stage=stage),false,false,null,false,null,LinkingCallbacks({_,_->},{},{},onVerify,{_,_->},{},{},{},{_,_->},{},{},{},{_,_->}))
                }
            }
        }
    }
    @Test fun linkingStartShowsBothAccountsAndThemeLanguageControls(){
        render()
        composeRule.onNodeWithText("Link the staff portal").assertExists()
        composeRule.onNodeWithText("Link mail").assertExists()
        composeRule.onNodeWithContentDescription("Dark mode").performClick()
        composeRule.onNodeWithContentDescription("Light mode").assertExists()
        composeRule.onNodeWithContentDescription("العربية").performClick()
        composeRule.onNodeWithContentDescription("English").assertExists()
    }
    @Test fun portalStepUsesTheUnifiedSignInForm(){
        render()
        composeRule.onNodeWithText("Link the staff portal").performClick()
        composeRule.onNodeWithText("Sign in and link the portal").assertExists()
    }
    @Test fun otpBoxesActuallyAcceptTypingAndPaste(){
        var verified=""
        val context=InstrumentationRegistry.getInstrumentation().targetContext
        composeRule.setContent{EtsawaaTheme(ThemeMode.LIGHT,AppLang.EN){CompositionLocalProvider(LocalTr provides Tr(StaffI18n(context),false)){OtpBoxes(true,{verified=it})}}}
        composeRule.onNode(hasSetTextAction()).performTextInput("١٢٣٤٥٦")
        composeRule.runOnIdle{assertEquals("123456",verified)}
    }
}

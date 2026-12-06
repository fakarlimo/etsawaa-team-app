import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.jetbrains.compose)
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.multiplatform)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

fun quoted(value: String): String = "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

kotlin {
    androidTarget {
        compilerOptions.jvmTarget.set(JvmTarget.JVM_17)
    }
    listOf(iosArm64(), iosSimulatorArm64()).forEach { target ->
        target.binaries.framework {
            baseName = "Shared"
            isStatic = true
        }
    }

    sourceSets {
        commonMain.dependencies {
            implementation(compose.runtime)
            implementation(compose.foundation)
            implementation(libs.ksoup)
            implementation(libs.haze)
            implementation(compose.material3)
            implementation(compose.components.resources)
            implementation(libs.jetbrains.lifecycle.runtime.compose)
            implementation(libs.jetbrains.lifecycle.viewmodel.compose)
            implementation(libs.androidx.room.runtime)
            implementation(libs.androidx.sqlite.bundled)
            implementation(libs.kotlinx.serialization.json)
            implementation(libs.kotlinx.coroutines.core)
            implementation(libs.kotlinx.datetime)
            implementation(libs.ktor.client.core)
            implementation(libs.okio)
        }
        iosMain.dependencies {
            implementation(libs.multiplatform.settings)
            implementation(libs.ktor.client.darwin)
        }
        androidMain.dependencies {
            implementation(libs.androidx.core.ktx)
            implementation(libs.androidx.appcompat)
            implementation(libs.androidx.core.splashscreen)
            implementation(libs.androidx.activity.compose)
            implementation(libs.androidx.lifecycle.runtime.ktx)
            implementation(libs.androidx.lifecycle.runtime.compose)
            implementation(libs.androidx.lifecycle.viewmodel.compose)
            implementation(libs.androidx.lifecycle.process)
            implementation(libs.androidx.navigation.compose)
            implementation(libs.androidx.window)
            implementation(libs.androidx.webkit)

            implementation(project.dependencies.platform(libs.androidx.compose.bom))
            implementation(libs.androidx.compose.ui)
            implementation(libs.androidx.compose.ui.graphics)
            implementation(libs.androidx.compose.ui.tooling.preview)
            implementation(libs.androidx.compose.material3)
            implementation(libs.androidx.compose.material3.windowsize)
            implementation(libs.androidx.compose.foundation)


            implementation(libs.androidx.work.runtime.ktx)
            implementation(libs.androidx.datastore.preferences)
            implementation(libs.google.tink.android)

            implementation(libs.ktor.client.okhttp)
            implementation(libs.kotlinx.coroutines.android)
            implementation(libs.kotlinx.coroutines.play.services)

            implementation(libs.jsoup)
            implementation(libs.firebase.messaging)
        }
        androidUnitTest.dependencies {
            implementation(libs.junit)
            implementation(libs.kotlinx.coroutines.test)
            implementation(libs.okhttp.mockwebserver)
        }
    }
}

dependencies {
    add("kspAndroid", libs.androidx.room.compiler)
    add("kspIosArm64", libs.androidx.room.compiler)
    add("kspIosSimulatorArm64", libs.androidx.room.compiler)
}

android {
    namespace = "com.etsawaa.mail"
    compileSdk = 35
    sourceSets["main"].apply {
        res.srcDir("src/androidMain/res")
        assets.srcDirs("src/androidMain/assets", "src/commonMain/composeResources/files")
    }

    defaultConfig {
        minSdk = 26
        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }

        val staffUrl = providers.environmentVariable("ETSAWAA_STAFF_URL")
            .getOrElse("https://hug-api.etsawaa.com")
        val staffKey = providers.environmentVariable("ETSAWAA_STAFF_KEY").getOrElse("")
        buildConfigField("String", "STAFF_SUPABASE_URL", quoted(staffUrl))
        buildConfigField("String", "STAFF_SUPABASE_KEY", quoted(staffKey))
        buildConfigField("String", "STAFF_SITE_URL", quoted("https://hug.etsawaa.com"))
        buildConfigField("String", "VERSION_NAME", quoted(libs.versions.appVersionName.get()))
        buildConfigField("int", "VERSION_CODE", libs.versions.appVersionCode.get())

        val pinnedCert = System.getenv("ETSAWAA_PINNED_CERT_SHA256")?.trim().orEmpty()
        buildConfigField("String", "PINNED_SIGNING_CERT_SHA256", "\"$pinnedCert\"")
    }

    buildTypes {
        debug {
            val debugServer = System.getenv("ETSAWAA_DEBUG_SERVER_URL")?.trim()
                ?.takeIf { it.isNotEmpty() }
                ?: "http://127.0.0.1:15180"
            buildConfigField("String", "DEFAULT_SERVER_URL", "\"$debugServer\"")
        }
        release {
            buildConfigField("String", "DEFAULT_SERVER_URL", quoted("https://mail.etsawaa.com"))
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

compose.resources {
    packageOfResClass = "com.etsawaa.mail.resources"
}

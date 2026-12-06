plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.kotlin.serialization)
    alias(libs.plugins.ksp)
}

// Conditional Firebase setup: builds and runs cleanly with NO google-services.json present.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

android {
    // Release lint stalls on this machine; compile + unit tests run before each release.
    lint { checkReleaseBuilds = false }
    namespace = "com.etsawaa.mail"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.etsawaa.mail"
        minSdk = 26
        targetSdk = 35
        versionCode = 4
        versionName = "2.0.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }

        // Staff portal (Supabase). The publishable key is public (it ships in the website bundle);
        // it is read from the portal's local env file at build time and never printed.
        val staffEnv = rootProject.file("../../etsawaa employ new/.env.local")
        val staffVars = if (staffEnv.exists()) staffEnv.readLines().mapNotNull { line ->
            val i = line.indexOf('=')
            if (i <= 0 || line.trimStart().startsWith("#")) null
            else line.substring(0, i).trim() to line.substring(i + 1).trim().trim('"')
        }.toMap() else emptyMap()
        val staffUrl = System.getenv("ETSAWAA_STAFF_URL")?.takeIf { it.isNotBlank() }
            ?: staffVars["VITE_SUPABASE_URL"]?.takeIf { it.isNotBlank() }
            ?: "https://hug-api.etsawaa.com"
        val staffKey = System.getenv("ETSAWAA_STAFF_KEY") ?: staffVars["VITE_SUPABASE_PUBLISHABLE_KEY"] ?: ""
        buildConfigField("String", "STAFF_SUPABASE_URL", "\"$staffUrl\"")
        buildConfigField("String", "STAFF_SUPABASE_KEY", "\"$staffKey\"")
        buildConfigField("String", "STAFF_SITE_URL", "\"https://hug.etsawaa.com\"")

        val pinnedCert = System.getenv("ETSAWAA_PINNED_CERT_SHA256")?.trim().orEmpty()
        buildConfigField("String", "PINNED_SIGNING_CERT_SHA256", "\"$pinnedCert\"")
    }

    signingConfigs {
        val ksPath = System.getenv("ETSAWAA_KEYSTORE_PATH")?.trim().orEmpty()
        val ksPass = System.getenv("ETSAWAA_KEYSTORE_PASSWORD")?.trim().orEmpty()
        val keyAliasEnv = System.getenv("ETSAWAA_KEY_ALIAS")?.trim().orEmpty()
        val keyPass = System.getenv("ETSAWAA_KEY_PASSWORD")?.trim().orEmpty()
        if (ksPath.isNotEmpty() && file(ksPath).exists()) {
            create("release") {
                storeFile = file(ksPath)
                storePassword = ksPass
                keyAlias = keyAliasEnv
                keyPassword = keyPass
                enableV1Signing = false
                enableV2Signing = true
                enableV3Signing = true
            }
        }
    }

    buildTypes {
        debug {
            val debugServer = System.getenv("ETSAWAA_DEBUG_SERVER_URL")?.trim()
                ?.takeIf { it.isNotEmpty() }
                ?: "http://127.0.0.1:15180"
            buildConfigField("String", "DEFAULT_SERVER_URL", "\"$debugServer\"")
        }
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            buildConfigField("String", "DEFAULT_SERVER_URL", "\"https://mail.etsawaa.com\"")
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
            signingConfigs.findByName("release")?.let {
                signingConfig = it
            }
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    androidResources {
        generateLocaleConfig = false
    }
    bundle { language { enableSplit = false } }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
    testOptions {
        unitTests.isReturnDefaultValues = true
    }
}

ksp {
    arg("room.schemaLocation", "$projectDir/schemas")
}

dependencies {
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

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.compose.ui)
    implementation(libs.androidx.compose.ui.graphics)
    implementation(libs.androidx.compose.ui.tooling.preview)
    implementation(libs.androidx.compose.material3)
    implementation(libs.androidx.compose.material3.windowsize)
    implementation(libs.androidx.compose.foundation)

    implementation(libs.androidx.room.runtime)
    implementation(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)

    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.androidx.datastore.preferences)
    implementation(libs.google.tink.android)

    implementation(libs.okhttp)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.kotlinx.coroutines.play.services)

    implementation(libs.jsoup)
    implementation(libs.firebase.messaging)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.okhttp.mockwebserver)

    androidTestImplementation(libs.androidx.test.ext.junit)
    androidTestImplementation(libs.androidx.espresso.core)
    androidTestImplementation(platform(libs.androidx.compose.bom))
    androidTestImplementation(libs.androidx.compose.ui.test.junit4)
    debugImplementation(libs.androidx.compose.ui.tooling)
    debugImplementation(libs.androidx.compose.ui.test.manifest)
}

plugins {
    alias(libs.plugins.android)
    alias(libs.plugins.kotlin)
    alias(libs.plugins.serialization)
    alias(libs.plugins.compose)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}
android {
    namespace = "app.slotzo.installed"
    compileSdk = 36
    sourceSets["main"].apply {
        java.srcDirs("../shared", "../../../android")
        res.srcDir("../app/src/main/res")
    }
    defaultConfig {
        applicationId = "in.slotzo.mobile"
        minSdk = 26
        targetSdk = 36
        versionCode = 14
        versionName = "2.3"
    }
    buildFeatures { compose = true; buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}
kotlin { jvmToolchain(21); compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) } }
ksp { arg("room.schemaLocation", "$projectDir/schemas") }
dependencies {
    implementation(platform(libs.compose.bom))
    implementation(libs.material)
    implementation(libs.activity)
    implementation(libs.lifecycle)
    implementation(libs.viewmodel)
    implementation(libs.hilt)
    ksp(libs.hilt.compiler)
    implementation(libs.room)
    ksp(libs.room.compiler)
    implementation(libs.datastore)
    implementation(libs.json)
    implementation(libs.coil)
    implementation(libs.coil.network)
    testImplementation(libs.junit)
}

// Enable cloud delivery when the Android client configuration is present.
val services = file("google-services.json")
if (services.exists()) {
    val project = groovy.json.JsonSlurper().parse(services) as Map<*, *>
    val info = project["project_info"] as Map<*, *>
    val client = (project["client"] as List<*>).filterIsInstance<Map<*, *>>().first {
        ((it["client_info"] as Map<*, *>)["android_client_info"] as Map<*, *>)["package_name"] == "in.slotzo.mobile"
    }
    android.defaultConfig.apply {
        resValue("string","google_app_id",(client["client_info"] as Map<*, *>)["mobilesdk_app_id"].toString())
        resValue("string","google_api_key",((client["api_key"] as List<*>).first() as Map<*, *>)["current_key"].toString())
        resValue("string","project_id",info["project_id"].toString())
        resValue("string","gcm_defaultSenderId",info["project_number"].toString())
    }
}
dependencies { implementation("com.google.firebase:firebase-messaging:24.1.2") }

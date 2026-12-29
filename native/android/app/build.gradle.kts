import java.util.Properties
plugins {
    alias(libs.plugins.android)
    alias(libs.plugins.kotlin)
    alias(libs.plugins.serialization)
    alias(libs.plugins.compose)
    alias(libs.plugins.ksp)
    alias(libs.plugins.hilt)
}
val config = Properties().apply {
    rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}
android {
    namespace = "app.slotzo.nativeclient"
    compileSdk = 36
    sourceSets["main"].java.srcDir("../shared")
    defaultConfig {
        applicationId = "app.slotzo.nativeclient"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "0.1.0"
        for (key in listOf("SUPABASE_URL","SUPABASE_PUBLISHABLE_KEY")) {
            val value = config.getProperty(key) ?: System.getenv(key).orEmpty()
            require(value.matches(Regex("[A-Za-z0-9.:/_-]*")))
            buildConfigField("String",key,"\"$value\"")
        }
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
    implementation(platform(libs.supabase.bom))
    implementation(libs.material)
    implementation(libs.activity)
    implementation(libs.lifecycle)
    implementation(libs.viewmodel)
    implementation(libs.hilt)
    ksp(libs.hilt.compiler)
    implementation(libs.room)
    implementation(libs.work)
    ksp(libs.room.compiler)
    implementation(libs.datastore)
    implementation(libs.auth)
    implementation(libs.postgrest)
    implementation(libs.realtime)
    implementation(libs.storage)
    implementation(libs.ktor)
    implementation(libs.coil)
    implementation(libs.coil.network)
    testImplementation(libs.junit)
}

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
        versionCode = 12
        versionName = "2.1"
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

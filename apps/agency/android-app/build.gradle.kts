plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val agencyWebHost = providers.gradleProperty("nosmoAgencyWebHost").orElse("agency.android.nosmo.invalid")
require(agencyWebHost.get().matches(Regex("[a-z0-9]+(?:[.-][a-z0-9]+)+"))) { "Use an HTTPS host without scheme, port or path." }

android {
    namespace = "tech.nosmo.agency"
    compileSdk = 36

    defaultConfig {
        applicationId = "tech.nosmo.agency"
        minSdk = 26
        targetSdk = 36
        versionCode = 10051
        versionName = "1.0051"
        buildConfigField("String", "AGENCY_WEB_HOST", "\"${agencyWebHost.get()}\"")
    }
    buildFeatures { buildConfig = true }
    sourceSets.named("main") {
        java.srcDir(rootProject.file("../../../packages/shared/android/src/main/kotlin"))
        assets.srcDir(layout.buildDirectory.dir("generated/bundledAssets"))
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

val bundleAgencyWeb by tasks.registering(Sync::class) {
    from(layout.projectDirectory.dir("../runtime/public"))
    into(layout.buildDirectory.dir("generated/bundledAssets/web"))
}
tasks.named("preBuild") { dependsOn(bundleAgencyWeb) }

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
}

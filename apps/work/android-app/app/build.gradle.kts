plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val workWebHost = providers.gradleProperty("nosmoWorkWebHost").orElse("work.android.nosmo.invalid")
require(workWebHost.get().matches(Regex("[a-z0-9]+(?:[.-][a-z0-9]+)+"))) { "Use an HTTPS host without scheme, port or path." }

android {
    namespace = "tech.nosmo.work"
    compileSdk = 36

    defaultConfig {
        applicationId = "tech.nosmo.work"
        minSdk = 26
        targetSdk = 36
        versionCode = 10219
        versionName = "1.0219"
        manifestPlaceholders["workAppLabel"] = "NOSMO Work"
        buildConfigField("String", "WORK_WEB_HOST", "\"${workWebHost.get()}\"")
    }

    buildFeatures { buildConfig = true }
    sourceSets.named("main") {
        java.srcDir(rootProject.file("../../../packages/shared/android/src/main/kotlin"))
        assets.srcDir(layout.buildDirectory.dir("generated/bundledAssets"))
    }
    buildTypes {
        create("foldQa") {
            initWith(getByName("debug"))
            applicationIdSuffix = ".qa.scan"
            manifestPlaceholders["workAppLabel"] = "NOSMO Worker QA Scan"
            buildConfigField("String", "WORK_WEB_HOST", "\"work.qa.nosmo.invalid\"")
        }
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

val bundleWorkWeb by tasks.registering(Exec::class) {
    val assetsDir = layout.buildDirectory.dir("generated/bundledAssets")
    outputs.dir(assetsDir)
    // The verified web build owns its cache and must always reflect this checkout.
    outputs.upToDateWhen { false }
    doFirst { delete(assetsDir) }
    commandLine("bash", "package-web-assets.sh", assetsDir.get().asFile.absolutePath)
}
tasks.named("preBuild") { dependsOn(bundleWorkWeb) }

dependencies {
    implementation("androidx.activity:activity-ktx:1.10.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.mlkit:text-recognition:16.0.1")
    testImplementation("junit:junit:4.13.2")
}

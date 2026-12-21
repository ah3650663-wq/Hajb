plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val apiBaseUrl = providers.gradleProperty("API_BASE_URL")
    .orElse(providers.environmentVariable("API_BASE_URL"))
    .getOrElse("")
    .trim()
    .replace("\\", "\\\\")
    .replace("\"", "\\\"")

android {
    namespace = "com.yallaarabi.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.yallaarabi.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = "3.0.0"

        ndk {
            abiFilters += "arm64-v8a"
        }

        buildConfigField("String", "API_BASE_URL", "\"$apiBaseUrl\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    buildFeatures {
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "META-INF/versions/9/OSGI-INF/MANIFEST.MF"
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.13.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // Maintained JSch fork supporting OpenSSH/RSA passphrase-encrypted keys, SFTP & SSH exec for LG webOS
    implementation("com.github.mwiede:jsch:0.2.21")
    // Local LAN WebSocket signaling server for LG webOS .ipk pairing + heartbeat
    implementation("org.java-websocket:Java-WebSocket:1.5.7")
    // Native WebRTC capture and peer connection (MediaProjection -> H.264 video + DataChannel)
    implementation("io.github.webrtc-sdk:android:150.7871.10")
    // On-device OCR extraction
    implementation("com.google.mlkit:text-recognition:16.0.1")
}

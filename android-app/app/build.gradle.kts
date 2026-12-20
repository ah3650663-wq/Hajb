plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.yallaarabi.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.yallaarabi.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 3
        versionName = "3.0.0"

        // Set your deployed Vercel API proxy URL (never store API keys inside the APK!)
        buildConfigField("String", "TRANSLATE_PROXY_URL", "\"https://YOUR-DOMAIN.vercel.app/api/translate\"")
    }

    buildTypes {
        release {
            isMinifyEnabled = false
        }
    }

    buildFeatures {
        buildConfig = true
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
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    // Maintained JSch fork supporting OpenSSH/RSA passphrase-encrypted keys, SFTP & SSH exec for LG webOS
    implementation("com.github.mwiede:jsch:0.2.21")
    // Local LAN WebSocket signaling server for LG webOS .ipk pairing + heartbeat
    implementation("org.java-websocket:Java-WebSocket:1.5.7")
    // On-device OCR extraction
    implementation("com.google.mlkit:text-recognition:16.0.1")
    // Uncomment when wiring native hardware-accelerated WebRTC video sender:
    // implementation("io.getstream:stream-webrtc-android:1.2.2")
}

import JSZip from 'jszip';

const DEFAULT_FALLBACK_URL =
  'https://ais-pre-3lhzaea26uarhyz2stnt2x-141533086809.europe-west3.run.app';

export const ANDROID_PERMISSIONS_SUMMARY = [
  { name: 'SYSTEM_ALERT_WINDOW', label: 'الظهور فوق التطبيقات والألعاب (لإظهار الترجمة فوق الشاشة)' },
  { name: 'RECORD_AUDIO', label: 'الميكروفون (الاستماع الصوتي الحي)' },
  { name: 'CAMERA', label: 'الكاميرا (مسح QR وقراءة شريط الترجمة OCR)' },
  { name: 'BLUETOOTH_CONNECT / SCAN', label: 'البلوتوث (ربط يد PlayStation وXbox)' },
  { name: 'CHANGE_WIFI_MULTICAST_STATE', label: 'الشبكة المحلية (اكتشاف التلفاز وRemote Play)' },
  { name: 'FOREGROUND_SERVICE / WAKE_LOCK', label: 'منع إغلاق الترجمة ودرع «حجب» في الخلفية' },
  { name: 'VIBRATE / POST_NOTIFICATIONS', label: 'اهتزاز وتنبيهات عند تفعيل «حجب»' },
] as const;

function sanitizeAppUrl(url: string): string {
  const trimmed = (url || '').trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/\/+$/, '');
  }
  return DEFAULT_FALLBACK_URL;
}

export async function downloadAndroidApkProjectZip(appUrlInput?: string): Promise<void> {
  const appUrl = sanitizeAppUrl(
    appUrlInput || (typeof window !== 'undefined' ? window.location.origin : DEFAULT_FALLBACK_URL)
  );
  const tvOverlayUrl = `${appUrl}/?mode=tv&overlay=1`;

  const zip = new JSZip();

  zip.file(
    'settings.gradle.kts',
    `pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "YallaArabi"
include(":app")
`
  );

  zip.file(
    'build.gradle.kts',
    `plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`
  );

  zip.file(
    'gradle.properties',
    `org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=true
android.nonTransitiveRClass=true
kotlin.code.style=official
`
  );

  zip.file(
    'app/build.gradle.kts',
    `plugins {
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
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "APP_URL", ${JSON.stringify(`"${appUrl}"`)})
        buildConfigField("String", "TV_OVERLAY_URL", ${JSON.stringify(`"${tvOverlayUrl}"`)})
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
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
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.12.1")
}
`
  );

  zip.file('app/proguard-rules.pro', `# Keep WebView JS interfaces if added later\n`);

  zip.file(
    'app/src/main/AndroidManifest.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <!-- Network & Local Wi-Fi Discovery (TV QR + Remote Play) -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />

    <!-- Direct Overlay Above Games & Apps (Phone + Android TV) -->
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />

    <!-- Live Voice Recognition & OCR Camera / QR Scanner -->
    <uses-permission android:name="android.permission.RECORD_AUDIO" />
    <uses-permission android:name="android.permission.CAMERA" />

    <!-- Bluetooth Controllers (DualSense / DualShock / Xbox) -->
    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
    <uses-permission android:name="android.permission.BLUETOOTH_SCAN" />

    <!-- Background Subtitle & Shield Persistence -->
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_SPECIAL_USE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />
    <uses-permission android:name="android.permission.VIBRATE" />
    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" />
    <uses-feature android:name="android.hardware.bluetooth" android:required="false" />
    <uses-feature android:name="android.software.leanback" android:required="false" />

    <application
        android:allowBackup="true"
        android:label="@string/app_name"
        android:icon="@drawable/app_icon"
        android:banner="@drawable/app_icon"
        android:hardwareAccelerated="true"
        android:usesCleartextTraffic="true"
        android:supportsRtl="true"
        android:theme="@style/AppTheme">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden|smallestScreenSize|screenLayout"
            android:launchMode="singleTask">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
            <!-- Android TV / Google TV Launcher -->
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".OverlayService"
            android:exported="false"
            android:foregroundServiceType="specialUse">
            <property
                android:name="android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE"
                android:value="Live Arabic subtitle overlay and Hajb shield over games" />
        </service>
    </application>
</manifest>
`
  );

  zip.file(
    'app/src/main/res/values/strings.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">يلا عربي</string>
</resources>
`
  );

  zip.file(
    'app/src/main/res/values/styles.xml',
    `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="Theme.AppCompat.NoActionBar">
        <item name="android:windowBackground">#050506</item>
        <item name="android:statusBarColor">#050506</item>
        <item name="android:navigationBarColor">#050506</item>
    </style>
</resources>
`
  );

  zip.file(
    'app/src/main/java/com/yallaarabi/app/MainActivity.kt',
    `package com.yallaarabi.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.UiModeManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        requestOverlayPermissionIfNeeded()
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        webView = WebView(this).apply {
            layoutParams = ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            setBackgroundColor(Color.parseColor("#050506"))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.databaseEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            settings.allowFileAccess = true
            settings.useWideViewPort = true
            settings.loadWithOverviewMode = true
            webViewClient = WebViewClient()
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread {
                        request.grant(request.resources)
                    }
                }
            }
        }

        setContentView(webView)
        requestRuntimePermissions()

        val uiModeManager = getSystemService(Context.UI_MODE_SERVICE) as UiModeManager
        val isTv = uiModeManager.currentModeType == Configuration.UI_MODE_TYPE_TELEVISION
        val targetUrl = if (isTv) BuildConfig.TV_OVERLAY_URL else BuildConfig.APP_URL
        webView.loadUrl(targetUrl)
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf(
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.CAMERA
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            needed.add(Manifest.permission.BLUETOOTH_CONNECT)
            needed.add(Manifest.permission.BLUETOOTH_SCAN)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        val missing = needed.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            permissionLauncher.launch(missing.toTypedArray())
        } else {
            requestOverlayPermissionIfNeeded()
        }
    }

    private fun requestOverlayPermissionIfNeeded() {
        if (!Settings.canDrawOverlays(this)) {
            val intent = Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:$packageName")
            )
            try {
                startActivity(intent)
            } catch (_: Exception) {
                // Some Android TV firmware restricts direct overlay settings screen
            }
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }
}
`
  );

  zip.file(
    'app/src/main/java/com/yallaarabi/app/OverlayService.kt',
    `package com.yallaarabi.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder

class OverlayService : Service() {

    override fun onCreate() {
        super.onCreate()
        val channelId = "yalla_arabi_overlay"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                channelId,
                "يلا عربي — الترجمة الحية",
                NotificationManager.IMPORTANCE_LOW
            )
            getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
            val notification = Notification.Builder(this, channelId)
                .setContentTitle("يلا عربي نشط")
                .setContentText("طبقة الترجمة العربية ودرع حجب جاهزان")
                .setSmallIcon(R.drawable.app_icon)
                .build()
            startForeground(101, notification)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
`
  );

  zip.file(
    '.github/workflows/build-apk.yml',
    `name: Build Yalla Arabi Android APK

on:
  push:
    branches: [ main, master ]
  workflow_dispatch:

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: '17'

      - name: Setup Android SDK
        uses: android-actions/setup-android@v3

      - name: Setup Gradle
        uses: gradle/actions/setup-gradle@v4
        with:
          gradle-version: '8.10.2'

      - name: Build Debug APK
        run: gradle assembleDebug --no-daemon

      - name: Upload APK Artifact
        uses: actions/upload-artifact@v4
        with:
          name: yalla-arabi-debug-apk
          path: app/build/outputs/apk/debug/app-debug.apk
`
  );

  zip.file(
    'README-AR.md',
    `# بناء ملف APK لتطبيق «يلا عربي» (مجاني 100%)

يحتوي هذا المشروع على كافة **الأذونات الأصلية لنظام Android وAndroid TV**:
- \`SYSTEM_ALERT_WINDOW\`: الظهور فوق التطبيقات والألعاب (لعرض الترجمة مباشرة على الشاشة).
- \`RECORD_AUDIO\`: الميكروفون للاستماع الصوتي الحي.
- \`CAMERA\`: الكاميرا لمسح QR وقراءة شريط الترجمة (OCR).
- \`BLUETOOTH_CONNECT\` / \`BLUETOOTH_SCAN\`: ربط يد PlayStation وXbox بالبلوتوث.
- \`CHANGE_WIFI_MULTICAST_STATE\`: اكتشاف التلفاز وأجهزة Remote Play على نفس الواي فاي.
- \`FOREGROUND_SERVICE\` / \`WAKE_LOCK\` / \`VIBRATE\` / \`POST_NOTIFICATIONS\`.

كما يدعم نفس ملف APK العمل على **جوالات أندرويد** و**Android TV / Google TV**.

## الطريقة 1: بناء APK مجاناً بدون كمبيوتر (GitHub Actions)
1. أنشئ مستودعاً جديداً مجانياً على [GitHub](https://github.com/new).
2. ارفع محتويات هذا المجلد (بما فيها مجلد \`.github/workflows/build-apk.yml\`).
3. افتح تبويب **Actions** وشغّل **Build Yalla Arabi Android APK**.
4. بعد دقيقتين تقريباً نزّل ملف \`app-debug.apk\` مباشرة من قسم **Artifacts** وثبّته على جوالك أو التلفاز.

## الطريقة 2: عبر Android Studio على الكمبيوتر
1. افتح المجلد داخل Android Studio المجاني.
2. اضغط **Build ← Build Bundle(s) / APK(s) ← Build APK(s)**.
3. ستحصل على \`app/build/outputs/apk/debug/app-debug.apk\`.

رابط التطبيق المدمج:
- الجوال: ${appUrl}
- شاشة التلفاز الشفافة: ${tvOverlayUrl}
`
  );

  // Embed official Yalla Arabi app icon directly from /pwa-512x512.png
  try {
    const iconRes = await fetch('/pwa-512x512.png');
    if (iconRes.ok) {
      const iconBuf = await iconRes.arrayBuffer();
      zip.file('app/src/main/res/drawable/app_icon.png', iconBuf);
    }
  } catch {
    // Non-fatal; icon can still be added manually if fetch is blocked offline
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const blobUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = 'yalla-arabi-android-apk-project.zip';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500);
}

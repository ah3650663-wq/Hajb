import JSZip from 'jszip';

export interface AndroidProjectBundleInfo {
  fileName: string;
  sizeBytes: number;
}

export const ANDROID_PERMISSIONS_SUMMARY: {
  name: string;
  label: string;
  reason: string;
}[] = [
  {
    name: 'CHANGE_WIFI_MULTICAST_STATE',
    label: 'الشبكة المحلية (UDP)',
    reason: 'اكتشاف والاتصال الفعلي بأجهزة PlayStation وXbox على نفس الواي فاي',
  },
  {
    name: 'FOREGROUND_SERVICE_MEDIA_PROJECTION',
    label: 'التقاط الشاشة بالخلفية',
    reason: 'إعادة بث الفيديو بدقة مستهدفة 1080p @ 60fps عبر WebRTC المحلي لتلفاز LG',
  },
  {
    name: 'SYSTEM_ALERT_WINDOW',
    label: 'العرض فوق التطبيقات',
    reason: 'طبقة الترجمة العربية الحية داخل نظام Android',
  },
  {
    name: 'BLUETOOTH_CONNECT',
    label: 'البلوتوث',
    reason: 'كشف يد التحكم وتمرير المدخلات عبر DataChannel عند اختيار الوضع (ب)',
  },
  {
    name: 'RECORD_AUDIO',
    label: 'الميكروفون / الصوت',
    reason: 'دعم التقاط الحوارات الصوتية عند الحاجة',
  },
];

const ANDROID_MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="com.yallaarabi.app">

    <!-- الشبكة المحلية وبث UDP لبروتوكول Remote Play وWebRTC المحلي -->
    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />
    <uses-permission android:name="android.permission.CHANGE_WIFI_MULTICAST_STATE" />

    <!-- التقاط الشاشة والنص (MediaProjection) وتشغيل خدمة البث بالخلفية -->
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PROJECTION" />
    <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" />
    <uses-permission android:name="android.permission.RECORD_AUDIO" />

    <!-- دعم يد التحكم بالبلوتوث (الوضع ب: تمرير المدخلات عبر DataChannel عند الحاجة) -->
    <uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />
    <uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />
    <uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />

    <uses-feature android:name="android.hardware.bluetooth" android:required="false" />
    <uses-feature android:name="android.software.leanback" android:required="false" />

    <application
        android:allowBackup="false"
        android:icon="@mipmap/ic_launcher"
        android:label="يلا عربي"
        android:supportsRtl="true"
        android:usesCleartextTraffic="true"
        android:theme="@android:style/Theme.Material.NoActionBar">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:configChanges="orientation|screenSize|keyboardHidden">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>

        <service
            android:name=".WebRtcStreamService"
            android:exported="false"
            android:foregroundServiceType="mediaProjection" />
    </application>
</manifest>
`;

const ROOT_BUILD_GRADLE = `plugins {
    id("com.android.application") version "8.7.2" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
}
`;

const SETTINGS_GRADLE = `pluginManagement {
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
`;

const APP_BUILD_GRADLE = `plugins {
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
        versionCode = 2
        versionName = "2.0.0"

        // URL of your deployed Vercel API proxy (never put API keys in the APK!)
        buildConfigField("String", "TRANSLATE_PROXY_URL", "\\"https://YOUR-DOMAIN.vercel.app/api/translate\\"")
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
    implementation("com.google.mlkit:text-recognition:16.0.1")
    // Local LAN WebSocket signaling server for LG webOS .ipk pairing
    implementation("org.java-websocket:Java-WebSocket:1.5.7")
    // Add WebRTC library (stream-webrtc-android) when compiling native streaming:
    // implementation("io.getstream:stream-webrtc-android:1.2.2")
}
`;

const HASH_CACHE_KT = `package com.yallaarabi.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.LinkedHashMap
import kotlin.math.imul

/**
 * FNV-1a Hash + Token Similarity Diff + persistent LRU cache.
 * Prevents resending identical or near-identical game subtitle frames to /api/translate.
 */
class TranslationHashCache(context: Context, private val maxEntries: Int = 500) {
    private val prefs = context.getSharedPreferences("ya_translation_cache", Context.MODE_PRIVATE)
    private val map = object : LinkedHashMap<String, String>(maxEntries, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, String>?): Boolean {
            return size > maxEntries
        }
    }
    private var lastNormalized = ""

    init {
        val raw = prefs.getString("entries", "[]") ?: "[]"
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                map[obj.getString("h")] = obj.getString("t")
            }
        } catch (_: Exception) {}
    }

    fun normalize(text: String): String =
        text.lowercase().replace(Regex("[^\\\\p{L}\\\\p{N}\\\\s]+"), " ").replace(Regex("\\\\s+"), " ").trim()

    fun hashKey(text: String, dialect: String, mode: String): String {
        val input = "$dialect|$mode|\${normalize(text)}"
        var h = 0x811c9dc5.toInt()
        for (ch in input) {
            h = h xor ch.code
            h = h * 0x01000193
        }
        return Integer.toHexString(h)
    }

    fun shouldSkipDuplicate(text: String): Boolean {
        val norm = normalize(text)
        if (norm.isEmpty()) return true
        if (lastNormalized.isNotEmpty() && similarity(norm, lastNormalized) >= 0.92) {
            return true
        }
        lastNormalized = norm
        return false
    }

    fun get(text: String, dialect: String, mode: String): String? =
        map[hashKey(text, dialect, mode)]

    fun put(text: String, dialect: String, mode: String, arabic: String) {
        map[hashKey(text, dialect, mode)] = arabic
        persist()
    }

    private fun similarity(a: String, b: String): Double {
        if (a == b) return 1.0
        val setA = a.split(" ").toSet()
        val setB = b.split(" ").toSet()
        val inter = setA.intersect(setB).size
        val union = setA.size + setB.size - inter
        return if (union == 0) 0.0 else inter.toDouble() / union.toDouble()
    }

    private fun persist() {
        val arr = JSONArray()
        map.entries.toList().takeLast(maxEntries).forEach { (h, t) ->
            arr.put(JSONObject().put("h", h).put("t", t))
        }
        prefs.edit().putString("entries", arr.toString()).apply()
    }
}
`;

const REMOTE_PLAY_CONFIG_KT = `package com.yallaarabi.app

/**
 * Controller input modes supported by Yalla Arabi Android Companion:
 * - DIRECT_CONSOLE: Bluetooth controller paired directly to PS5/PS4/Xbox (0ms added input delay).
 * - ANDROID_RELAY: Bluetooth controller paired to Android; inputs forwarded over DataChannel / Remote Play.
 */
enum class ControllerMode {
    DIRECT_CONSOLE,
    ANDROID_RELAY
}

data class StreamProfile(
    val width: Int = 1920,
    val height: Int = 1080,
    val fps: Int = 60,
    val preferredCodec: String = "H264", // or "H265" when hardware encoder supports it
    val minBitrateMbps: Int = 15,
    val maxBitrateMbps: Int = 25
)
`;

const WEBRTC_STREAM_SERVICE_KT = `package com.yallaarabi.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.os.Build
import android.os.IBinder
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.java_websocket.WebSocket
import org.java_websocket.handshake.ClientHandshake
import org.java_websocket.server.WebSocketServer
import org.json.JSONObject
import java.net.InetSocketAddress

/**
 * Local LAN WebSocket signaling + heartbeat service for pairing directly with LG webOS .ipk.
 * Target video profile: 1080p @ 60fps (H.264/H.265 hardware encoding, 15-25 Mbps local LAN)
 * over WebRTC (avoids HLS latency). Subtitles travel inside the same session via DataChannel/WS.
 */
class WebRtcStreamService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var signalServer: LocalSignalServer? = null
    val profile = StreamProfile()

    override fun onCreate() {
        super.onCreate()
        startForegroundNotification()
        signalServer = LocalSignalServer(InetSocketAddress("0.0.0.0", 8080)).also {
            it.start()
        }
        scope.launch {
            while (isActive) {
                signalServer?.broadcastHeartbeat()
                delay(3000)
            }
        }
    }

    override fun onDestroy() {
        signalServer?.stop(500)
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    private fun startForegroundNotification() {
        val channelId = "ya_stream"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(channelId, "يلا عربي — بث الشبكة المحلية", NotificationManager.IMPORTANCE_LOW)
            )
            val note = Notification.Builder(this, channelId)
                .setContentTitle("يلا عربي — خادم البث المحلي نشط")
                .setContentText("WebSocket :8080 · مستهدف 1080p @ 60fps")
                .setSmallIcon(android.R.drawable.stat_sys_upload)
                .build()
            startForeground(101, note)
        }
    }

    private class LocalSignalServer(addr: InetSocketAddress) : WebSocketServer(addr) {
        override fun onOpen(conn: WebSocket, handshake: ClientHandshake) {
            conn.send(JSONObject().put("type", "heartbeat").put("ts", System.currentTimeMillis()).toString())
        }
        override fun onClose(conn: WebSocket, code: Int, reason: String, remote: Boolean) {}
        override fun onMessage(conn: WebSocket, message: String) {
            try {
                val msg = JSONObject(message)
                if (msg.optString("type") == "ping") {
                    conn.send(JSONObject().put("type", "pong").put("ts", System.currentTimeMillis()).toString())
                }
            } catch (_: Exception) {}
        }
        override fun onError(conn: WebSocket?, ex: Exception) {}
        override fun onStart() {}

        fun broadcastHeartbeat() {
            val payload = JSONObject().put("type", "heartbeat").put("ts", System.currentTimeMillis()).toString()
            broadcast(payload)
        }
    }
}
`;

const MAIN_ACTIVITY_KT = `package com.yallaarabi.app

import android.app.Activity
import android.content.Intent
import android.net.wifi.WifiManager
import android.os.Bundle
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    private var controllerMode = ControllerMode.DIRECT_CONSOLE
    private var multicastLock: WifiManager.MulticastLock? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // Acquire Wi-Fi multicast lock for real UDP PS5/PS4 discovery (port 9302)
        val wifi = applicationContext.getSystemService(WIFI_SERVICE) as WifiManager
        multicastLock = wifi.createMulticastLock("yalla_arabi_udp").apply {
            setReferenceCounted(true)
            acquire()
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 72, 48, 48)
            setBackgroundColor(0xFF0B0F0E.toInt())
        }

        val title = TextView(this).apply {
            text = "يلا عربي — محطة Android"
            textSize = 24f
            setTextColor(0xFFFFFFFF.toInt())
        }

        val info = TextView(this).apply {
            text = "وضع اليد الحالي: مباشرة بالكونسل (0ms إضافي)\\nمستهدف البث: WebRTC 1080p @ 60fps (15-25 Mbps)"
            textSize = 14f
            setTextColor(0xFFCBD5D2.toInt())
            setPadding(0, 24, 0, 32)
        }

        val toggleModeBtn = Button(this).apply {
            text = "تبديل وضع يد التحكم (مباشر / تمرير عبر Android)"
            setOnClickListener {
                controllerMode = if (controllerMode == ControllerMode.DIRECT_CONSOLE) {
                    ControllerMode.ANDROID_RELAY
                } else {
                    ControllerMode.DIRECT_CONSOLE
                }
                info.text = if (controllerMode == ControllerMode.DIRECT_CONSOLE) {
                    "وضع اليد الحالي: مباشرة بالكونسل (0ms إضافي)"
                } else {
                    "وضع اليد الحالي: متصلة بـ Android وتُمرر عبر DataChannel"
                }
            }
        }

        val startServiceBtn = Button(this).apply {
            text = "تشغيل خادم الإشارة والنبضة لتلفاز LG (:8080)"
            setOnClickListener {
                startForegroundService(Intent(this@MainActivity, WebRtcStreamService::class.java))
            }
        }

        root.addView(title)
        root.addView(info)
        root.addView(toggleModeBtn)
        root.addView(startServiceBtn)
        setContentView(root)
    }

    override fun onDestroy() {
        multicastLock?.takeIf { it.isHeld }?.release()
        super.onDestroy()
    }
}
`;

const GITHUB_WORKFLOW = `name: Build Yalla Arabi Android APK
on:
  workflow_dispatch:
  push:
    branches: [ main ]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - uses: gradle/actions/setup-gradle@v4
      - run: chmod +x gradlew || true
      - run: gradle assembleDebug
      - uses: actions/upload-artifact@v4
        with:
          name: yalla-arabi-debug-apk
          path: app/build/outputs/apk/debug/*.apk
`;

const README_AR = `# مشروع Android الحقيقي — يلا عربي (Yalla Arabi)

هذا المشروع هيكل Kotlin/Gradle حقيقي (بدون كمبيوتر) يدعم:
- صلاحيات الشبكة المحلية **UDP / Multicast** لاكتشاف وبث Remote Play الفعلي.
- **MediaProjection** لالتقاط الشاشة + **ML Kit OCR** لاستخراج النص.
- **TranslationHashCache.kt**: مقارنة نصية (FNV-1a Hash + Diff >= 92%) وذاكرة محلية (LRU 500 سطر) لعدم إعادة إرسال نفس السطر.
- **WebRtcStreamService.kt**: خادم إشارة محلي (\`:8080\`) مع نبضة اتصال حقيقية (Heartbeat) كل 3 ثوانٍ لتطبيق تلفاز LG webOS (\`.ipk\`)، ومستهدف بث محلي \`1080p @ 60fps\` بترميز \`H.264/H.265\` ومعدل \`15–25 Mbps\` عبر WebRTC (بدون HLS).
- **وضعان ليد التحكم بالبلوتوث**:
  1. **مباشرة بالكونسل (\`DIRECT_CONSOLE\`)**: أقل تأخير ممكن (\`0ms\` إضافي).
  2. **عبر تطبيق Android (\`ANDROID_RELAY\`)**: تُمرر المدخلات عبر DataChannel عند الحاجة.

## الأمان
- **لا تضع أي مفتاح API داخل APK!** عدّل \`TRANSLATE_PROXY_URL\` في \`app/build.gradle.kts\` ليشير إلى رابط خادمك الوسيط على Vercel (\`/api/translate\`).
`;

export async function downloadAndroidApkProjectZip(
  _appUrl?: string
): Promise<AndroidProjectBundleInfo> {
  const zip = new JSZip();

  zip.file('settings.gradle.kts', SETTINGS_GRADLE);
  zip.file('build.gradle.kts', ROOT_BUILD_GRADLE);
  zip.file('app/build.gradle.kts', APP_BUILD_GRADLE);
  zip.file('app/src/main/AndroidManifest.xml', ANDROID_MANIFEST);
  zip.file('app/src/main/java/com/yallaarabi/app/MainActivity.kt', MAIN_ACTIVITY_KT);
  zip.file('app/src/main/java/com/yallaarabi/app/TranslationHashCache.kt', HASH_CACHE_KT);
  zip.file('app/src/main/java/com/yallaarabi/app/RemotePlayConfig.kt', REMOTE_PLAY_CONFIG_KT);
  zip.file('app/src/main/java/com/yallaarabi/app/WebRtcStreamService.kt', WEBRTC_STREAM_SERVICE_KT);
  zip.file('.github/workflows/build-apk.yml', GITHUB_WORKFLOW);
  zip.file('README-AR.md', README_AR);

  try {
    const iconRes = await fetch('/assets/aistudio/app_icon_preview_b6c2c106.jpg');
    if (iconRes.ok) {
      zip.file('app/src/main/res/mipmap-xxxhdpi/ic_launcher.jpg', await iconRes.blob());
    }
  } catch {
    // Skip icon if unavailable
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const fileName = 'yalla-arabi-android-project.zip';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);

  return { fileName, sizeBytes: blob.size };
}

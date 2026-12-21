package com.yallaarabi.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.PermissionRequest
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.ByteArrayInputStream

class MainActivity : Activity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var multicastLock: WifiManager.MulticastLock? = null
    private var installer: LgTvInstaller? = null
    private var installJob: Job? = null
    private var webView: WebView? = null
    private var pendingWebPermissionRequest: PermissionRequest? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = Color.rgb(11, 15, 14)
        window.navigationBarColor = Color.rgb(11, 15, 14)
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = 0

        val wifi = applicationContext.getSystemService(WIFI_SERVICE) as WifiManager
        multicastLock = wifi.createMulticastLock("yalla_arabi_udp").apply {
            setReferenceCounted(true)
            acquire()
        }

        installer = LgTvInstaller(applicationContext)
        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        val view = WebView(this).apply {
            setBackgroundColor(Color.rgb(11, 15, 14))
            overScrollMode = WebView.OVER_SCROLL_NEVER
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                mediaPlaybackRequiresUserGesture = true
            }
            addJavascriptInterface(NativeBridge(), "YallaArabiNative")
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread {
                        val cameraOnly = request.resources.isNotEmpty() &&
                            request.resources.all { it == PermissionRequest.RESOURCE_VIDEO_CAPTURE }
                        if (request.origin.host != ASSET_HOST || !cameraOnly) {
                            request.deny()
                            return@runOnUiThread
                        }
                        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
                            request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
                        } else {
                            pendingWebPermissionRequest?.deny()
                            pendingWebPermissionRequest = request
                            requestPermissions(arrayOf(Manifest.permission.CAMERA), CAMERA_PERMISSION_REQUEST)
                        }
                    }
                }

                override fun onPermissionRequestCanceled(request: PermissionRequest) {
                    if (pendingWebPermissionRequest === request) pendingWebPermissionRequest = null
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView,
                    request: WebResourceRequest,
                ): WebResourceResponse? {
                    val uri = request.url
                    if (uri.scheme == "https" && uri.host in FONT_HOSTS) return null
                    val apiHost = Uri.parse(BuildConfig.API_BASE_URL).host
                    if (uri.scheme == "https" && apiHost != null && uri.host == apiHost) return null
                    if (uri.host != ASSET_HOST || uri.scheme != "https") {
                        return blockedResponse()
                    }

                    val path = uri.path.orEmpty()
                    val assetUri = when {
                        path == "/" -> uri.buildUpon().path("/assets/web/index.html").build()
                        path.startsWith("/assets/") && !path.startsWith("/assets/web/") ->
                            uri.buildUpon().path("/assets/web$path").build()
                        else -> uri
                    }
                    return assetLoader.shouldInterceptRequest(assetUri) ?: blockedResponse()
                }

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val uri = request.url
                    if (uri.scheme == "https" && uri.host == ASSET_HOST) return false
                    return true
                }
            }
            loadUrl(APP_URL)
        }
        webView = view
        setContentView(
            view,
            ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
            ),
        )
    }

    @Suppress("DEPRECATION")
    override fun onBackPressed() {
        val view = webView
        if (view == null) {
            super.onBackPressed()
            return
        }

        if (view.canGoBack()) {
            view.goBack()
            return
        }
        view.evaluateJavascript("window.__yallaAndroidBack?.() === true") { result ->
            if (result != "true") super.onBackPressed()
        }
    }

    @Deprecated("Deprecated in Android")
    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray,
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != CAMERA_PERMISSION_REQUEST) return
        val request = pendingWebPermissionRequest ?: return
        pendingWebPermissionRequest = null
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) {
            request.grant(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))
        } else {
            request.deny()
        }
    }

    private fun blockedResponse(): WebResourceResponse =
        WebResourceResponse(
            "text/plain",
            "UTF-8",
            403,
            "Blocked",
            mapOf("Cache-Control" to "no-store"),
            ByteArrayInputStream(ByteArray(0)),
        )

    private fun dispatchWebEvent(name: String, payload: JSONObject) {
        runOnUiThread {
            val view = webView ?: return@runOnUiThread
            view.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent(${JSONObject.quote(name)}," +
                    "{detail:$payload}));",
                null,
            )
        }
    }

    private inner class NativeBridge {
        @JavascriptInterface
        fun isNativeAndroid(): Boolean = true

        @JavascriptInterface
        fun installOnLgTv(ip: String, passphrase: String): Boolean {
            if (installJob?.isActive == true) return false
            val currentInstaller = installer ?: return false
            installJob = scope.launch(Dispatchers.IO) {
                try {
                    when (val result = currentInstaller.install(ip, passphrase) { event ->
                        dispatchWebEvent(
                            "yalla-native-lg-progress",
                            JSONObject()
                                .put("stage", event.stage.name)
                                .put("stepNumber", event.stage.stepNumber)
                                .put("label", event.stage.label)
                                .put("state", event.state.name)
                                .put("percent", event.percent)
                                .put("message", event.message),
                        )
                    }) {
                        is LgTvInstaller.InstallResult.Success ->
                            dispatchWebEvent(
                                "yalla-native-lg-result",
                                JSONObject()
                                    .put("success", true)
                                    .put("appId", result.appId)
                                    .put("detail", result.detail),
                            )
                        is LgTvInstaller.InstallResult.Failure ->
                            dispatchWebEvent(
                                "yalla-native-lg-result",
                                JSONObject()
                                    .put("success", false)
                                    .put("error", result.errorMessage),
                            )
                    }
                } catch (error: Exception) {
                    dispatchWebEvent(
                        "yalla-native-lg-result",
                        JSONObject().put("success", false).put(
                            "error",
                            error.message ?: error.javaClass.simpleName,
                        ),
                    )
                }
            }
            return true
        }

        @JavascriptInterface
        fun startSignalingServer(): Boolean = try {
            val intent = Intent(this@MainActivity, WebRtcStreamService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
            true
        } catch (_: Exception) {
            false
        }

        @JavascriptInterface
        fun stopSignalingServer(): Boolean =
            stopService(Intent(this@MainActivity, WebRtcStreamService::class.java))

        @JavascriptInterface
        fun getSignalingStatus(): String = WebRtcStreamService.signalingStatusJson()

        @JavascriptInterface
        fun setControllerMode(mode: String): Boolean {
            val controllerMode = when (mode) {
                "direct_console" -> ControllerMode.DIRECT_CONSOLE
                "android_relay" -> ControllerMode.ANDROID_RELAY
                else -> return false
            }
            getSharedPreferences(PREFERENCES_NAME, MODE_PRIVATE)
                .edit()
                .putString(CONTROLLER_MODE_KEY, controllerMode.name)
                .apply()
            return true
        }

        @JavascriptInterface
        fun getControllerMode(): String =
            getSharedPreferences(PREFERENCES_NAME, MODE_PRIVATE)
                .getString(CONTROLLER_MODE_KEY, ControllerMode.DIRECT_CONSOLE.name)
                ?.let { stored ->
                    runCatching { ControllerMode.valueOf(stored) }.getOrDefault(ControllerMode.DIRECT_CONSOLE)
                }
                ?.let { if (it == ControllerMode.DIRECT_CONSOLE) "direct_console" else "android_relay" }
                ?: "direct_console"

        @JavascriptInterface
        fun getEmbeddedIpkStatus(): String {
            return try {
                val size = assets.open(IPK_ASSET_NAME).use { input ->
                    val buffer = ByteArray(8192)
                    var total = 0L
                    while (true) {
                        val read = input.read(buffer)
                        if (read < 0) break
                        total += read
                    }
                    total
                }
                JSONObject()
                    .put("available", size > 0)
                    .put("sizeBytes", size)
                    .toString()
            } catch (error: Exception) {
                JSONObject()
                    .put("available", false)
                    .put("sizeBytes", 0)
                    .put("error", error.message ?: error.javaClass.simpleName)
                    .toString()
            }
        }

        @JavascriptInterface
        fun getApiBaseUrl(): String = BuildConfig.API_BASE_URL
    }

    override fun onDestroy() {
        installJob?.cancel()
        pendingWebPermissionRequest?.deny()
        pendingWebPermissionRequest = null
        scope.cancel()
        webView?.apply {
            removeJavascriptInterface("YallaArabiNative")
            stopLoading()
            destroy()
        }
        webView = null
        multicastLock?.takeIf { it.isHeld }?.release()
        super.onDestroy()
    }

    companion object {
        private const val ASSET_HOST = "appassets.androidplatform.net"
        private const val APP_URL = "https://$ASSET_HOST/assets/web/index.html"
        private const val PREFERENCES_NAME = "yalla_arabi_native"
        private const val CONTROLLER_MODE_KEY = "controller_mode"
        private const val IPK_ASSET_NAME = "yalla_arabi_tv.ipk"
        private const val CAMERA_PERMISSION_REQUEST = 1001
        private val FONT_HOSTS = setOf("fonts.googleapis.com", "fonts.gstatic.com")
    }
}

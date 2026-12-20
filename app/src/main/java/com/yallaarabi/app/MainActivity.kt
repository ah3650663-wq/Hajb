package com.yallaarabi.app

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import android.widget.Toast

class MainActivity : Activity() {
    private lateinit var webView: WebView
    private var waitingForOverlaySettings = false

    private val websiteHost = "ais-pre-3lhzaea26uarhyz2stnt2x-141533086809.europe-west3.run.app"

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this).apply {
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.mediaPlaybackRequiresUserGesture = false
            addJavascriptInterface(OverlayBridge(), "YallaOverlay")
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    return request.url.scheme != "https" || request.url.host != websiteHost
                }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onPermissionRequest(request: PermissionRequest) {
                    runOnUiThread {
                        val permissionsGranted = request.resources.all { resource ->
                            val permission = when (resource) {
                                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
                                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
                                else -> null
                            }
                            permission != null &&
                                checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED
                        }
                        if (permissionsGranted) {
                            request.grant(request.resources)
                        } else {
                            request.deny()
                        }
                    }
                }
            }
        }
        setContentView(
            FrameLayout(this).apply {
                setBackgroundColor(android.graphics.Color.BLACK)
                addView(
                    webView,
                    FrameLayout.LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT
                    )
                )
            }
        )

        requestRuntimePermissions()
    }

    private fun requestRuntimePermissions() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            requestOverlayAccessAndLoad()
            return
        }

        val permissions = buildList {
            add(Manifest.permission.RECORD_AUDIO)
            add(Manifest.permission.CAMERA)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                add(Manifest.permission.BLUETOOTH_CONNECT)
                add(Manifest.permission.BLUETOOTH_SCAN)
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                add(Manifest.permission.POST_NOTIFICATIONS)
            }
        }.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }

        if (permissions.isEmpty()) {
            requestOverlayAccessAndLoad()
        } else {
            requestPermissions(permissions.toTypedArray(), REQUEST_RUNTIME_PERMISSIONS)
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_RUNTIME_PERMISSIONS) {
            requestOverlayAccessAndLoad()
        }
    }

    private fun requestOverlayAccessAndLoad() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            !Settings.canDrawOverlays(this) &&
            !waitingForOverlaySettings
        ) {
            waitingForOverlaySettings = true
            startActivityForResult(
                Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:$packageName")
                ),
                REQUEST_OVERLAY_PERMISSION
            )
            return
        }
        loadWebsite()
    }

    @Deprecated("Deprecated in Android API; retained for API 23 compatibility.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_OVERLAY_PERMISSION) {
            waitingForOverlaySettings = false
            loadWebsite()
        }
    }

    private fun loadWebsite() {
        val isTelevision =
            resources.configuration.uiMode and Configuration.UI_MODE_TYPE_MASK ==
                Configuration.UI_MODE_TYPE_TELEVISION
        val url = if (isTelevision) {
            "https://$websiteHost/?mode=tv&overlay=1"
        } else {
            "https://$websiteHost"
        }
        webView.loadUrl(url)
    }

    private inner class OverlayBridge {
        @JavascriptInterface
        fun showSubtitle(text: String) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this@MainActivity)) {
                runOnUiThread {
                    Toast.makeText(
                        this@MainActivity,
                        R.string.overlay_permission_required,
                        Toast.LENGTH_SHORT
                    ).show()
                }
                return
            }
            val intent = Intent(this@MainActivity, OverlayService::class.java)
                .setAction(OverlayService.ACTION_SHOW)
                .putExtra(OverlayService.EXTRA_TEXT, text)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                startForegroundService(intent)
            } else {
                startService(intent)
            }
        }

        @JavascriptInterface
        fun hideSubtitle() {
            stopService(Intent(this@MainActivity, OverlayService::class.java))
        }
    }

    private companion object {
        const val REQUEST_RUNTIME_PERMISSIONS = 100
        const val REQUEST_OVERLAY_PERMISSION = 101
    }
}

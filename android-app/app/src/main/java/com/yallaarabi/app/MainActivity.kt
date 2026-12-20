package com.yallaarabi.app

import android.app.Activity
import android.content.Intent
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.net.wifi.WifiManager
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView

class MainActivity : Activity() {
    private var controllerMode = ControllerMode.DIRECT_CONSOLE
    private var multicastLock: WifiManager.MulticastLock? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val wifi = applicationContext.getSystemService(WIFI_SERVICE) as WifiManager
        multicastLock = wifi.createMulticastLock("yalla_arabi_udp").apply {
            setReferenceCounted(true)
            acquire()
        }

        val bg = Color.parseColor("#0B0F0E")
        val card = Color.parseColor("#121917")
        val emerald = Color.parseColor("#10B981")
        val white = Color.parseColor("#FFFFFF")
        val muted = Color.parseColor("#CBD5D2")

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(32), dp(20), dp(24))
            setBackgroundColor(bg)
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }

        val title = TextView(this).apply {
            text = "يلا عربي | Yalla Arabi"
            textSize = 24f
            setTextColor(white)
            paint.isFakeBoldText = true
        }

        val info = TextView(this).apply {
            text = "وضع اليد الحالي: مباشرة بالكونسل (0ms إضافي)\nمستهدف البث: WebRTC 1080p @ 60fps (15–25 Mbps)"
            textSize = 13f
            setTextColor(muted)
            setPadding(0, dp(8), 0, dp(20))
        }

        val installLgBtn = Button(this).apply {
            text = "تثبيت على تلفاز LG (بدون كمبيوتر)"
            textSize = 15f
            isAllCaps = false
            setTextColor(bg)
            paint.isFakeBoldText = true
            background = roundedBox(emerald, dp(8).toFloat())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(50)
            ).apply { bottomMargin = dp(12) }
            layoutParams = lp
            setOnClickListener {
                startActivity(Intent(this@MainActivity, LgTvInstallerActivity::class.java))
            }
        }

        val toggleModeBtn = Button(this).apply {
            text = "تبديل وضع يد التحكم (مباشر / تمرير عبر Android)"
            textSize = 13f
            isAllCaps = false
            setTextColor(white)
            background = roundedBox(card, dp(8).toFloat())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(46)
            ).apply { bottomMargin = dp(12) }
            layoutParams = lp
            setOnClickListener {
                controllerMode = if (controllerMode == ControllerMode.DIRECT_CONSOLE) {
                    ControllerMode.ANDROID_RELAY
                } else {
                    ControllerMode.DIRECT_CONSOLE
                }
                info.text = if (controllerMode == ControllerMode.DIRECT_CONSOLE) {
                    "وضع اليد الحالي: مباشرة بالكونسل (0ms إضافي)\nمستهدف البث: WebRTC 1080p @ 60fps (15–25 Mbps)"
                } else {
                    "وضع اليد الحالي: متصلة بـ Android وتُمرر عبر DataChannel\nمستهدف البث: WebRTC 1080p @ 60fps (15–25 Mbps)"
                }
            }
        }

        val startServiceBtn = Button(this).apply {
            text = "تشغيل خادم الإشارة والنبضة لتلفاز LG (:8080)"
            textSize = 13f
            isAllCaps = false
            setTextColor(white)
            background = roundedBox(card, dp(8).toFloat())
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(46)
            )
            layoutParams = lp
            setOnClickListener {
                startForegroundService(Intent(this@MainActivity, WebRtcStreamService::class.java))
            }
        }

        root.addView(title)
        root.addView(info)
        root.addView(installLgBtn)
        root.addView(toggleModeBtn)
        root.addView(startServiceBtn)
        setContentView(root)
    }

    private fun roundedBox(fillColor: Int, radiusPx: Float): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = radiusPx
            setColor(fillColor)
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    override fun onDestroy() {
        multicastLock?.takeIf { it.isHeld }?.release()
        super.onDestroy()
    }
}

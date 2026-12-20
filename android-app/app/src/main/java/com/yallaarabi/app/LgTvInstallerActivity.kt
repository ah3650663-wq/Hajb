package com.yallaarabi.app

import android.app.Activity
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * Simple Arabic RTL screen: «تثبيت على تلفاز LG»
 * Zero PC required — connects directly over LAN to LG Developer Mode TV.
 * Strict palette: #0B0F0E / #121917 / #10B981 / #059669 / #FFFFFF / #CBD5D2
 * Radii: buttons 8dp, cards 12dp.
 */
class LgTvInstallerActivity : Activity() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private lateinit var installer: LgTvInstaller
    private val stageViews = mutableMapOf<LgTvInstaller.Stage, TextView>()
    private var installing = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        installer = LgTvInstaller(applicationContext)

        val bg = Color.parseColor("#0B0F0E")
        val cardColor = Color.parseColor("#121917")
        val emerald = Color.parseColor("#10B981")
        val white = Color.parseColor("#FFFFFF")
        val muted = Color.parseColor("#CBD5D2")

        val scroll = ScrollView(this).apply {
            setBackgroundColor(bg)
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(20), dp(28), dp(20), dp(32))
            layoutDirection = View.LAYOUT_DIRECTION_RTL
        }

        val title = TextView(this).apply {
            text = "تثبيت على تلفاز LG"
            textSize = 24f
            setTextColor(white)
            paint.isFakeBoldText = true
        }

        val subtitle = TextView(this).apply {
            text = "فعّل Developer Mode وKey Server على تلفاز LG فقط، ثم أدخل IP وPassphrase لتثبيت يلا عربي مباشرة من جوالك بدون كمبيوتر."
            textSize = 13f
            setTextColor(muted)
            setPadding(0, dp(6), 0, dp(18))
        }

        // Input Card
        val formCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(16))
            background = roundedBox(cardColor, dp(12).toFloat(), muted, 0x26)
        }

        val ipLabel = TextView(this).apply {
            text = "عنوان IP التلفاز"
            textSize = 13f
            setTextColor(white)
            setPadding(0, 0, 0, dp(6))
        }
        val ipInput = EditText(this).apply {
            hint = "192.168.1.X"
            setHintTextColor(0x88CBD5D2.toInt())
            setTextColor(white)
            inputType = InputType.TYPE_CLASS_TEXT
            textDirection = View.TEXT_DIRECTION_LTR
            gravity = Gravity.LEFT or Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = roundedBox(bg, dp(8).toFloat(), muted, 0x33)
        }

        val passLabel = TextView(this).apply {
            text = "Passphrase (من Developer Mode في LG)"
            textSize = 13f
            setTextColor(white)
            setPadding(0, dp(14), 0, dp(6))
        }
        val passInput = EditText(this).apply {
            hint = "مثال: A1B2C3"
            setHintTextColor(0x88CBD5D2.toInt())
            setTextColor(white)
            inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS
            textDirection = View.TEXT_DIRECTION_LTR
            gravity = Gravity.LEFT or Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(12), dp(12), dp(12))
            background = roundedBox(bg, dp(8).toFloat(), muted, 0x33)
        }

        val installBtn = Button(this).apply {
            text = "تثبيت على الشاشة"
            textSize = 15f
            isAllCaps = false
            setTextColor(bg)
            paint.isFakeBoldText = true
            background = roundedBox(emerald, dp(8).toFloat(), emerald, 0xFF)
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(48)
            ).apply { topMargin = dp(16) }
            layoutParams = lp
        }

        formCard.addView(ipLabel)
        formCard.addView(ipInput)
        formCard.addView(passLabel)
        formCard.addView(passInput)
        formCard.addView(installBtn)

        // Real 6-step Progress Card
        val progressCard = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(16), dp(16), dp(16), dp(16))
            background = roundedBox(cardColor, dp(12).toFloat(), muted, 0x26)
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                LinearLayout.LayoutParams.WRAP_CONTENT
            ).apply { topMargin = dp(16) }
            layoutParams = lp
        }

        val progressHeading = TextView(this).apply {
            text = "مراحل التثبيت الفعلية"
            textSize = 14f
            setTextColor(white)
            paint.isFakeBoldText = true
            setPadding(0, 0, 0, dp(8))
        }

        val progressBar = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            max = 100
            progress = 0
            val lp = LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT,
                dp(8)
            ).apply { bottomMargin = dp(12) }
            layoutParams = lp
        }

        val statusOutput = TextView(this).apply {
            text = "جاهز لبدء الاتصال عند إدخال IP وPassphrase."
            textSize = 12f
            setTextColor(muted)
            setPadding(0, dp(10), 0, 0)
        }

        progressCard.addView(progressHeading)
        progressCard.addView(progressBar)

        LgTvInstaller.Stage.values().forEach { stage ->
            val tv = TextView(this).apply {
                text = "○  ${stage.stepNumber}. ${stage.label}"
                textSize = 13f
                setTextColor(muted)
                setPadding(0, dp(4), 0, dp(4))
            }
            stageViews[stage] = tv
            progressCard.addView(tv)
        }
        progressCard.addView(statusOutput)

        installBtn.setOnClickListener {
            if (installing) return@setOnClickListener
            installing = true
            installBtn.isEnabled = false
            installBtn.text = "جاري التنفيذ..."
            progressBar.progress = 0
            resetStageViews(muted)

            scope.launch {
                val result = installer.install(
                    rawIp = ipInput.text.toString(),
                    rawPassphrase = passInput.text.toString(),
                ) { event ->
                    runOnUiThread {
                        if (event.percent > 0) progressBar.progress = event.percent
                        val row = stageViews[event.stage]
                        val prefix = when (event.state) {
                            LgTvInstaller.StageState.PENDING -> "○"
                            LgTvInstaller.StageState.RUNNING -> "◐"
                            LgTvInstaller.StageState.DONE -> "●"
                            LgTvInstaller.StageState.ERROR -> "✕"
                        }
                        row?.text = "$prefix  ${event.stage.stepNumber}. ${event.stage.label}"
                        row?.setTextColor(
                            when (event.state) {
                                LgTvInstaller.StageState.DONE -> emerald
                                LgTvInstaller.StageState.RUNNING -> white
                                LgTvInstaller.StageState.ERROR -> white
                                LgTvInstaller.StageState.PENDING -> muted
                            }
                        )
                        statusOutput.text = event.message
                    }
                }

                when (result) {
                    is LgTvInstaller.InstallResult.Success -> {
                        progressBar.progress = 100
                        statusOutput.setTextColor(emerald)
                        statusOutput.text = "نجح التثبيت الفعلي: ${result.detail}"
                    }
                    is LgTvInstaller.InstallResult.Failure -> {
                        statusOutput.setTextColor(white)
                        statusOutput.text = "فشل عند الخطوة ${result.stage.stepNumber}: ${result.errorMessage}"
                    }
                }
                installing = false
                installBtn.isEnabled = true
                installBtn.text = "تثبيت على الشاشة"
            }
        }

        root.addView(title)
        root.addView(subtitle)
        root.addView(formCard)
        root.addView(progressCard)
        scroll.addView(root)
        setContentView(scroll)
    }

    private fun resetStageViews(muted: Int) {
        LgTvInstaller.Stage.values().forEach { stage ->
            stageViews[stage]?.apply {
                text = "○  ${stage.stepNumber}. ${stage.label}"
                setTextColor(muted)
            }
        }
    }

    private fun roundedBox(fillColor: Int, radiusPx: Float, strokeColor: Int, strokeAlpha: Int): GradientDrawable {
        return GradientDrawable().apply {
            shape = GradientDrawable.RECTANGLE
            cornerRadius = radiusPx
            setColor(fillColor)
            if (strokeAlpha > 0) {
                val c = Color.argb(strokeAlpha, Color.red(strokeColor), Color.green(strokeColor), Color.blue(strokeColor))
                setStroke(dp(1), c)
            }
        }
    }

    private fun dp(value: Int): Int = (value * resources.displayMetrics.density).toInt()

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}

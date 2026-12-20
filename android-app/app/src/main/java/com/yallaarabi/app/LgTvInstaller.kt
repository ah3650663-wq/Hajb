package com.yallaarabi.app

import android.content.Context
import com.jcraft.jsch.ChannelExec
import com.jcraft.jsch.ChannelSftp
import com.jcraft.jsch.JSch
import com.jcraft.jsch.JSchException
import com.jcraft.jsch.Session
import com.jcraft.jsch.SftpProgressMonitor
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Properties
import java.util.concurrent.TimeUnit

/**
 * Real, end-to-end LG webOS Developer Mode installer running directly on Android (NO PC required).
 *
 * Stages:
 *  1. Verify LAN TCP connectivity to the TV (port 9991 Key Server / port 9922 SSH).
 *  2. Pull encrypted SSH private key from http://<TV_IP>:9991/webos_rsa.
 *  3. Decrypt the RSA/OpenSSH private key using the user-supplied Passphrase.
 *  4. Open an authenticated SSH + SFTP session on port 9922 as user `prisoner`.
 *  5. Upload embedded `assets/yalla_arabi_tv.ipk` to `/media/developer/temp/yalla_arabi_tv.ipk`.
 *  6. Run official webOS `luna-send-pub` against `luna://com.webos.appInstallService/dev/install`
 *     and stream real installation progress until installed (or report the exact error).
 */
class LgTvInstaller(private val context: Context) {

    enum class Stage(val stepNumber: Int, val label: String) {
        LAN_CHECK(1, "التحقق من الاتصال بالتلفاز على الشبكة المحلية"),
        FETCH_KEY(2, "سحب مفتاح SSH الخاص من Key Server (منفذ 9991)"),
        DECRYPT_KEY(3, "فك تشفير المفتاح باستخدام Passphrase"),
        SSH_CONNECT(4, "فتح اتصال SSH/SFTP بالتلفاز (منفذ 9922 / prisoner)"),
        UPLOAD_IPK(5, "رفع حزمة yalla_arabi_tv.ipk إلى التلفاز"),
        LUNA_INSTALL(6, "تثبيت التطبيق عبر luna-send-pub على webOS"),
    }

    enum class StageState { PENDING, RUNNING, DONE, ERROR }

    data class ProgressEvent(
        val stage: Stage,
        val state: StageState,
        val percent: Int,
        val message: String,
    )

    sealed class InstallResult {
        data class Success(val appId: String, val detail: String) : InstallResult()
        data class Failure(val stage: Stage, val errorMessage: String) : InstallResult()
    }

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(8, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .build()

    companion object {
        private const val KEY_SERVER_PORT = 9991
        private const val SSH_PORT = 9922
        private const val SSH_USER = "prisoner"
        private const val ASSET_IPK_NAME = "yalla_arabi_tv.ipk"
        private const val REMOTE_TEMP_DIR = "/media/developer/temp"
        private const val REMOTE_IPK_PATH = "/media/developer/temp/yalla_arabi_tv.ipk"
        private const val WEBOS_APP_ID = "com.yallaarabi.tv"
        private const val MAX_KEY_BYTES = 64 * 1024

        // Fixed command — zero user input interpolated to prevent shell injection.
        private const val LUNA_INSTALL_CMD =
            "if command -v luna-send-pub >/dev/null 2>&1; then " +
                "luna-send-pub -i -f luna://com.webos.appInstallService/dev/install " +
                "'{\"id\":\"$WEBOS_APP_ID\",\"ipkUrl\":\"$REMOTE_IPK_PATH\",\"subscribe\":true}'; " +
                "else /usr/bin/luna-send-pub -i -f luna://com.webos.appInstallService/dev/install " +
                "'{\"id\":\"$WEBOS_APP_ID\",\"ipkUrl\":\"$REMOTE_IPK_PATH\",\"subscribe\":true}'; fi"

        private const val LUNA_LAUNCH_CMD =
            "if command -v luna-send-pub >/dev/null 2>&1; then " +
                "luna-send-pub -n 1 luna://com.webos.applicationManager/launch '{\"id\":\"$WEBOS_APP_ID\"}'; " +
                "else /usr/bin/luna-send-pub -n 1 luna://com.webos.applicationManager/launch " +
                "'{\"id\":\"$WEBOS_APP_ID\"}'; fi"

        private val IPV4_REGEX = Regex(
            "^((25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\\.){3}(25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$"
        )

        fun isValidLanIp(raw: String): Boolean = IPV4_REGEX.matches(raw.trim())
    }

    suspend fun install(
        rawIp: String,
        rawPassphrase: String,
        onProgress: (ProgressEvent) -> Unit,
    ): InstallResult = withContext(Dispatchers.IO) {
        val tvIp = rawIp.trim()
        val passphrase = rawPassphrase.trim()

        if (!isValidLanIp(tvIp)) {
            return@withContext InstallResult.Failure(
                Stage.LAN_CHECK,
                "عنوان IP غير صالح. أدخل عنوان التلفاز مثل 192.168.1.50."
            )
        }
        if (passphrase.isEmpty()) {
            return@withContext InstallResult.Failure(
                Stage.DECRYPT_KEY,
                "أدخل رمز Passphrase الظاهر داخل تطبيق Developer Mode على تلفاز LG."
            )
        }

        // Verify the embedded .ipk actually exists inside APK assets before opening network connections.
        val ipkSize = try {
            context.assets.open(ASSET_IPK_NAME).use { stream ->
                var total = 0L
                val buf = ByteArray(8192)
                while (true) {
                    val read = stream.read(buf)
                    if (read <= 0) break
                    total += read
                }
                total
            }
        } catch (_: Exception) {
            return@withContext InstallResult.Failure(
                Stage.UPLOAD_IPK,
                "ملف $ASSET_IPK_NAME غير مدمج داخل موارد هذا الـ APK. أعد بناء APK عبر سكربت البناء أو GitHub Actions."
            )
        }

        if (ipkSize <= 0L) {
            return@withContext InstallResult.Failure(
                Stage.UPLOAD_IPK,
                "ملف $ASSET_IPK_NAME المدمج فارغ (0 بايت)."
            )
        }

        var session: Session? = null
        val passBytes = passphrase.toByteArray(Charsets.UTF_8)

        try {
            // === Stage 1: Real LAN reachability check ===
            onProgress(ProgressEvent(Stage.LAN_CHECK, StageState.RUNNING, 5, "جاري فحص الاتصال مع $tvIp ..."))
            val keyServerOpen = isTcpPortOpen(tvIp, KEY_SERVER_PORT, 4500)
            val sshOpen = isTcpPortOpen(tvIp, SSH_PORT, 4500)
            if (!keyServerOpen && !sshOpen) {
                throw StageException(
                    Stage.LAN_CHECK,
                    "تعذر الوصول إلى تلفاز LG على $tvIp. تأكد أن الجوال والتلفاز على نفس شبكة الواي فاي وأن Developer Mode مفعّل."
                )
            }
            if (!keyServerOpen) {
                throw StageException(
                    Stage.LAN_CHECK,
                    "التلفاز متصل لكن المنفذ 9991 (Key Server) مغلق. فعّل خيار Key Server داخل تطبيق Developer Mode على الشاشة."
                )
            }
            onProgress(ProgressEvent(Stage.LAN_CHECK, StageState.DONE, 15, "تم التأكد من اتصال التلفاز على الشبكة المحلية."))

            // === Stage 2: Fetch real SSH private key from LG Key Server (port 9991) ===
            onProgress(ProgressEvent(Stage.FETCH_KEY, StageState.RUNNING, 22, "جاري سحب المفتاح من http://$tvIp:$KEY_SERVER_PORT/webos_rsa ..."))
            val keyBytes = fetchWebosPrivateKey(tvIp)
            onProgress(ProgressEvent(Stage.FETCH_KEY, StageState.DONE, 32, "تم سحب مفتاح SSH الخاص (${keyBytes.size} بايت)."))

            // === Stage 3: Decrypt private key using Passphrase ===
            onProgress(ProgressEvent(Stage.DECRYPT_KEY, StageState.RUNNING, 40, "جاري فك تشفير المفتاح باستخدام Passphrase..."))
            val jsch = JSch()
            try {
                jsch.addIdentity("webos_dev", keyBytes, null, passBytes)
            } catch (e: JSchException) {
                throw StageException(
                    Stage.DECRYPT_KEY,
                    "فشل فك تشفير مفتاح SSH — تأكد أن Passphrase مطابق تماماً لما يظهر في شاشة Developer Mode (${e.message ?: "خطأ في المفتاح"})."
                )
            }
            onProgress(ProgressEvent(Stage.DECRYPT_KEY, StageState.DONE, 48, "تم قبول المفتاح وفك تشفيره بنجاح."))

            // === Stage 4: Open real SSH/SFTP session on port 9922 as prisoner ===
            onProgress(ProgressEvent(Stage.SSH_CONNECT, StageState.RUNNING, 54, "جاري فتح جلسة SSH إلى $SSH_USER@$tvIp:$SSH_PORT ..."))
            session = jsch.getSession(SSH_USER, tvIp, SSH_PORT).apply {
                val config = Properties()
                // Developer Mode uses a per-TV self-signed host key generated on the user's LAN.
                config["StrictHostKeyChecking"] = "no"
                config["PreferredAuthentications"] = "publickey"
                config["server_host_key"] =
                    "ecdsa-sha2-nistp256,ecdsa-sha2-nistp384,ecdsa-sha2-nistp521,rsa-sha2-512,rsa-sha2-256,ssh-rsa"
                val pubkeyAlgorithms =
                    "ssh-ed25519,ecdsa-sha2-nistp256,ecdsa-sha2-nistp384,ecdsa-sha2-nistp521,rsa-sha2-512,rsa-sha2-256,ssh-rsa"
                config["PubkeyAcceptedAlgorithms"] = pubkeyAlgorithms
                config["PubkeyAcceptedKeyTypes"] = pubkeyAlgorithms
                setConfig(config)
                connect(12_000)
            }
            onProgress(ProgressEvent(Stage.SSH_CONNECT, StageState.DONE, 62, "تم فتح جلسة SSH الحقيقية بنجاح."))

            // === Stage 5: Upload yalla_arabi_tv.ipk over SFTP ===
            onProgress(ProgressEvent(Stage.UPLOAD_IPK, StageState.RUNNING, 64, "جاري رفع $ASSET_IPK_NAME ($ipkSize بايت)..."))
            val sftp = session.openChannel("sftp") as ChannelSftp
            try {
                sftp.connect(10_000)
                try {
                    sftp.stat(REMOTE_TEMP_DIR)
                } catch (_: Exception) {
                    try {
                        sftp.mkdir(REMOTE_TEMP_DIR)
                    } catch (_: Exception) {
                        // Directory may already exist or be created by webOS; put() will report real error if unwritable.
                    }
                }
                context.assets.open(ASSET_IPK_NAME).use { inputStream ->
                    var transferred = 0L
                    sftp.put(
                        inputStream,
                        REMOTE_IPK_PATH,
                        object : SftpProgressMonitor {
                            override fun init(op: Int, src: String?, dest: String?, max: Long) {}
                            override fun count(chunk: Long): Boolean {
                                transferred += chunk
                                val ratio = (transferred.toDouble() / ipkSize.toDouble()).coerceIn(0.0, 1.0)
                                val pct = 64 + (ratio * 18).toInt()
                                onProgress(
                                    ProgressEvent(
                                        Stage.UPLOAD_IPK,
                                        StageState.RUNNING,
                                        pct,
                                        "جاري رفع الحزمة: ${(ratio * 100).toInt()}%"
                                    )
                                )
                                return true
                            }
                            override fun end() {}
                        },
                        ChannelSftp.OVERWRITE
                    )
                }
            } finally {
                if (sftp.isConnected) sftp.disconnect()
            }
            onProgress(ProgressEvent(Stage.UPLOAD_IPK, StageState.DONE, 82, "تم رفع $ASSET_IPK_NAME إلى التلفاز بنجاح."))

            // === Stage 6: Execute official webOS luna-send-pub install ===
            onProgress(ProgressEvent(Stage.LUNA_INSTALL, StageState.RUNNING, 85, "جاري تنفيذ التثبيت عبر com.webos.appInstallService/dev/install ..."))
            val installDetail = runLunaInstall(session) { pct, label ->
                val mapped = 85 + ((pct.coerceIn(0, 100)) * 14 / 100)
                onProgress(ProgressEvent(Stage.LUNA_INSTALL, StageState.RUNNING, mapped, label))
            }

            // Launch app on TV and remove temp .ipk file (best-effort)
            runExecQuick(session, LUNA_LAUNCH_CMD)
            runExecQuick(session, "rm -f $REMOTE_IPK_PATH")

            onProgress(ProgressEvent(Stage.LUNA_INSTALL, StageState.DONE, 100, "اكتمل التثبيت وظهرت أيقونة «يلا عربي» على تلفاز LG."))
            InstallResult.Success(WEBOS_APP_ID, installDetail)
        } catch (se: StageException) {
            onProgress(ProgressEvent(se.stage, StageState.ERROR, 0, se.message))
            InstallResult.Failure(se.stage, se.message)
        } catch (je: JSchException) {
            val msg = "خطأ SSH/SFTP حقيقي: ${je.message ?: "تعذر المصادقة مع التلفاز"}"
            onProgress(ProgressEvent(Stage.SSH_CONNECT, StageState.ERROR, 0, msg))
            InstallResult.Failure(Stage.SSH_CONNECT, msg)
        } catch (e: Exception) {
            val msg = "حدث خطأ فعلي أثناء التثبيت: ${e.message ?: e.javaClass.simpleName}"
            onProgress(ProgressEvent(Stage.LUNA_INSTALL, StageState.ERROR, 0, msg))
            InstallResult.Failure(Stage.LUNA_INSTALL, msg)
        } finally {
            passBytes.fill(0)
            if (session != null && session.isConnected) {
                session.disconnect()
            }
        }
    }

    private fun isTcpPortOpen(host: String, port: Int, timeoutMs: Int): Boolean {
        return try {
            Socket().use { socket ->
                socket.connect(InetSocketAddress(host, port), timeoutMs)
                true
            }
        } catch (_: Exception) {
            false
        }
    }

    private fun fetchWebosPrivateKey(tvIp: String): ByteArray {
        val url = "http://$tvIp:$KEY_SERVER_PORT/webos_rsa"
        val request = Request.Builder().url(url).get().build()
        httpClient.newCall(request).execute().use { response ->
            if (!response.isSuccessful) {
                throw StageException(
                    Stage.FETCH_KEY,
                    "رفض Key Server طلب المفتاح (HTTP ${response.code}). تأكد أن Key Server مفعّل داخل Developer Mode."
                )
            }
            val body = response.body?.bytes()
                ?: throw StageException(Stage.FETCH_KEY, "استجابة فارغة من Key Server.")
            if (body.isEmpty() || body.size > MAX_KEY_BYTES) {
                throw StageException(Stage.FETCH_KEY, "حجم ملف المفتاح المستلم غير صالح (${body.size} بايت).")
            }
            val header = String(body, 0, minOf(body.size, 64), Charsets.US_ASCII)
            if (!header.contains("PRIVATE KEY")) {
                throw StageException(Stage.FETCH_KEY, "المحتوى المستلم من المنفذ 9991 ليس مفتاح SSH خاصاً صالحاً.")
            }
            return body
        }
    }

    private fun runLunaInstall(
        session: Session,
        onStatus: (percent: Int, message: String) -> Unit,
    ): String {
        val channel = session.openChannel("exec") as ChannelExec
        channel.setCommand(LUNA_INSTALL_CMD)
        val stdout = channel.inputStream
        val stderr = channel.errStream
        channel.connect(10_000)

        val jsonBuffer = StringBuilder()
        val rawLog = StringBuilder()
        val errBuf = StringBuilder()
        var installed = false
        var lastState = ""
        val deadline = System.currentTimeMillis() + 120_000L

        try {
            val stdoutPending = StringBuilder()
            val readBuffer = ByteArray(4096)

            fun processLine(line: String): Boolean {
                rawLog.appendLine(line)
                val trimmedLine = line.trim()
                if (jsonBuffer.isEmpty() && !trimmedLine.startsWith("{")) return false
                jsonBuffer.append(trimmedLine)

                val json = jsonBuffer.toString().trim()
                if (!json.startsWith("{") || !json.endsWith("}")) return false
                try {
                    val obj = JSONObject(json)
                    jsonBuffer.setLength(0)

                    if (obj.has("returnValue") && !obj.getBoolean("returnValue")) {
                        val errText = obj.optString("errorText")
                            .ifBlank { obj.optString("reason") }
                            .ifBlank { "رفض webOS طلب التثبيت" }
                        throw StageException(Stage.LUNA_INSTALL, "رفض webOS التثبيت: $errText")
                    }

                    val details = obj.optJSONObject("details")
                    val statusValue = obj.optInt("statusValue", details?.optInt("statusValue", -1) ?: -1)
                    val state = details?.optString("state", "") ?: ""
                    val progress = details?.optInt("progress", -1) ?: -1
                    val reason = details?.optString("reason", "") ?: ""

                    if (state.isNotEmpty()) lastState = state
                    if (progress >= 0) {
                        onStatus(progress, "حالة webOS: $state ($progress%)")
                    } else if (state.isNotEmpty()) {
                        onStatus(if (installed) 100 else 50, "حالة webOS: $state")
                    }

                    if (state.contains("failed", ignoreCase = true) || reason.contains("fail", ignoreCase = true)) {
                        throw StageException(
                            Stage.LUNA_INSTALL,
                            "فشل التثبيت على LG webOS: ${reason.ifBlank { state }}"
                        )
                    }
                    if (state.equals("installed", ignoreCase = true) || statusValue == 30) {
                        installed = true
                    }
                } catch (se: StageException) {
                    throw se
                } catch (_: Exception) {
                    jsonBuffer.setLength(0)
                }
                return installed
            }

            fun readAvailable(
                input: java.io.InputStream,
                pending: StringBuilder,
                onLine: (String) -> Boolean,
            ): Boolean {
                while (input.available() > 0) {
                    val count = input.read(readBuffer, 0, minOf(readBuffer.size, input.available()))
                    if (count <= 0) break
                    pending.append(String(readBuffer, 0, count, Charsets.UTF_8))
                    while (true) {
                        val newline = pending.indexOf("\n")
                        if (newline < 0) break
                        val line = pending.substring(0, newline).trimEnd('\r')
                        pending.delete(0, newline + 1)
                        if (onLine(line)) return true
                    }
                }
                return false
            }

            fun readStderr() {
                while (stderr.available() > 0) {
                    val count = stderr.read(readBuffer, 0, minOf(readBuffer.size, stderr.available()))
                    if (count <= 0) break
                    errBuf.append(String(readBuffer, 0, count, Charsets.UTF_8))
                }
            }

            while (System.currentTimeMillis() < deadline && !installed) {
                val completed = readAvailable(stdout, stdoutPending) { line -> processLine(line) }
                readStderr()
                if (completed) break
                if (channel.isClosed) break
                Thread.sleep(100)
            }

            if (!installed) readAvailable(stdout, stdoutPending) { line -> processLine(line) }
            readStderr()
            if (stdoutPending.isNotEmpty() && !installed) {
                processLine(stdoutPending.toString().trimEnd('\r'))
            }

            if (!installed) {
                val detail = errBuf.toString().trim().ifBlank { rawLog.toString().trim() }
                    .ifBlank { "انتهت المهلة دون تأكيد حالة التثبيت خلال 120 ثانية" }
                throw StageException(
                    Stage.LUNA_INSTALL,
                    "لم يؤكد webOS اكتمال التثبيت (آخر حالة: ${lastState.ifBlank { "غير معروفة" }}). التفاصيل: $detail"
                )
            }
            return "تم تثبيت $WEBOS_APP_ID بنجاح ($lastState)."
        } finally {
            if (channel.isConnected) channel.disconnect()
        }
    }

    private fun runExecQuick(session: Session, command: String) {
        var ch: ChannelExec? = null
        try {
            ch = (session.openChannel("exec") as ChannelExec).apply {
                setCommand(command)
                connect(5_000)
            }
            val endAt = System.currentTimeMillis() + 4_000L
            while (!ch.isClosed && System.currentTimeMillis() < endAt) {
                Thread.sleep(100)
            }
        } catch (_: Exception) {
            // Cleanup/launch is best-effort after confirmed install.
        } finally {
            if (ch != null && ch.isConnected) ch.disconnect()
        }
    }

    private class StageException(val stage: Stage, override val message: String) : Exception(message)
}

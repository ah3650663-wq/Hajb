package com.yallaarabi.app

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
 * Local LAN WebSocket signaling + heartbeat service on port 8080.
 * This service does not capture or stream video.
 */
class WebRtcStreamService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var signalServer: LocalSignalServer? = null
    @Volatile
    private var serverRunning = false
    @Volatile
    private var serverError: String? = null

    override fun onCreate() {
        super.onCreate()
        currentInstance = this
        startForegroundNotification()
        try {
            signalServer = LocalSignalServer(
                InetSocketAddress("0.0.0.0", SIGNALING_PORT),
                onStateChanged = { running, error ->
                    serverRunning = running
                    serverError = error?.message
                },
            ).also {
                it.start()
            }
        } catch (error: Exception) {
            serverRunning = false
            serverError = error.message ?: error.javaClass.simpleName
        }
        scope.launch {
            while (isActive) {
                if (serverRunning) signalServer?.broadcastHeartbeat()
                delay(3000)
            }
        }
    }

    override fun onDestroy() {
        serverRunning = false
        signalServer?.stop(500)
        signalServer = null
        if (currentInstance === this) currentInstance = null
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onTimeout(startId: Int, fgsType: Int) {
        serverRunning = false
        signalServer?.stop(500)
        stopSelf(startId)
    }

    private fun startForegroundNotification() {
        val channelId = "ya_stream"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(
                NotificationChannel(channelId, "يلا عربي — بث الشبكة المحلية", NotificationManager.IMPORTANCE_LOW)
            )
            val note = Notification.Builder(this, channelId)
                .setContentTitle("يلا عربي — خادم الإشارة المحلي نشط")
                .setContentText("WebSocket heartbeat · :8080")
                .setSmallIcon(android.R.drawable.stat_sys_upload)
                .build()
            startForeground(101, note)
        }
    }

    private class LocalSignalServer(
        addr: InetSocketAddress,
        private val onStateChanged: (Boolean, Exception?) -> Unit,
    ) : WebSocketServer(addr) {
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
        override fun onError(conn: WebSocket?, ex: Exception) {
            onStateChanged(false, ex)
        }
        override fun onStart() {
            onStateChanged(true, null)
        }

        fun broadcastHeartbeat() {
            val payload = JSONObject().put("type", "heartbeat").put("ts", System.currentTimeMillis()).toString()
            broadcast(payload)
        }
    }

    companion object {
        private const val SIGNALING_PORT = 8080

        @Volatile
        private var currentInstance: WebRtcStreamService? = null

        fun signalingStatusJson(): String {
            val instance = currentInstance
            return JSONObject()
                .put("running", instance?.serverRunning == true)
                .put("port", SIGNALING_PORT)
                .put("error", instance?.serverError)
                .toString()
        }
    }
}

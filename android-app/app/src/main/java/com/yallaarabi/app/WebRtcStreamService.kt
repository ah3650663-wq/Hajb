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
                .setContentTitle("يلا عربي — خادم الإشارة المحلي نشط")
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

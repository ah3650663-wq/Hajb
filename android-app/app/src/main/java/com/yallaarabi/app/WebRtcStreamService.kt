package com.yallaarabi.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.projection.MediaProjection
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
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
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaConstraints
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.ScreenCapturerAndroid
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import java.net.Inet4Address
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.nio.ByteBuffer
import java.util.Collections
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

class WebRtcStreamService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val mainHandler = Handler(Looper.getMainLooper())
    private var signalServer: LocalSignalServer? = null
    private var activeTv: WebSocket? = null
    private var activePairCode: String? = null
    private var eglBase: EglBase? = null
    private var peerFactory: PeerConnectionFactory? = null
    private var videoSource: VideoSource? = null
    private var videoCapturer: ScreenCapturerAndroid? = null
    private var textureHelper: SurfaceTextureHelper? = null
    private var videoTrack: VideoTrack? = null
    private var peerConnection: PeerConnection? = null
    private var dataChannel: DataChannel? = null
    private val pendingIceCandidates = mutableListOf<IceCandidate>()
    @Volatile private var serverRunning = false
    @Volatile private var serverError: String? = null
    @Volatile private var streamError: String? = null
    @Volatile private var captureActive = false
    @Volatile private var peerConnected = false
    @Volatile private var stoppingCapture = false
    @Volatile private var captureFrames = 0L
    @Volatile private var remoteGamepadConnected = false

    override fun onCreate() {
        super.onCreate()
        currentInstance = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val startCapture = intent?.action == ACTION_START_STREAM
        val projectionData = if (startCapture) intent?.projectionData() else null
        startForegroundFor((startCapture && projectionData != null) || captureActive)
        startSignalServerIfNeeded()

        if (startCapture) {
            if (projectionData == null) {
                streamError = "لم يصل إذن MediaProjection من Android."
            } else {
                startScreenCapture(projectionData)
            }
        } else if (intent?.action == ACTION_STOP_STREAM) {
            stopScreenCapture()
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        stopScreenCapture(updateForeground = false)
        serverRunning = false
        signalServer?.let { server ->
            try {
                server.stop(500)
            } catch (error: Exception) {
                serverError = error.message ?: error.javaClass.simpleName
            }
        }
        signalServer = null
        if (currentInstance === this) currentInstance = null
        scope.cancel()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onTimeout(startId: Int, fgsType: Int) {
        stopScreenCapture(updateForeground = false)
        stopSelf(startId)
    }

    private fun startForegroundFor(includeMediaProjection: Boolean) {
        val channelId = "ya_stream"
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(
                NotificationChannel(
                    channelId,
                    "يلا عربي — بث الشبكة المحلية",
                    NotificationManager.IMPORTANCE_LOW,
                ),
            )
        }
        val notification = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, channelId)
        } else {
            @Suppress("DEPRECATION")
            Notification.Builder(this)
        }.setContentTitle("يلا عربي — بث محلي")
            .setContentText(if (includeMediaProjection) "التقاط شاشة الجهاز ومشاركة WebRTC" else "خادم الإشارة :8080")
            .setSmallIcon(android.R.drawable.stat_sys_upload)
            .setOngoing(true)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            var types = ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
            if (includeMediaProjection) {
                types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            }
            startForeground(NOTIFICATION_ID, notification, types)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
    }

    private fun startSignalServerIfNeeded() {
        if (signalServer != null) return
        try {
            signalServer = LocalSignalServer(
                InetSocketAddress("0.0.0.0", SIGNALING_PORT),
                onStateChanged = { running, error ->
                    serverRunning = running
                    serverError = error?.message
                },
                onTvRegistered = ::onTvRegistered,
                onTvClosed = ::onTvClosed,
                onSignal = ::handleSignal,
            ).also { it.start() }
            scope.launch {
                while (isActive) {
                    if (serverRunning) signalServer?.broadcastHeartbeat()
                    delay(HEARTBEAT_INTERVAL_MS)
                }
            }
        } catch (error: Exception) {
            serverRunning = false
            serverError = error.message ?: error.javaClass.simpleName
        }
    }

    private fun onTvRegistered(conn: WebSocket, code: String) {
        mainHandler.post {
            if (activeTv !== conn || activePairCode != code) closePeerConnection()
            activeTv?.takeIf { it !== conn }?.close(4001, "A new TV paired")
            activeTv = conn
            activePairCode = code
            conn.send(
                JSONObject()
                    .put("type", "pair")
                    .put("paired", true)
                    .put("code", code)
                    .toString(),
            )
            if (captureActive) {
                try {
                    createPeerConnection(conn)
                } catch (error: Exception) {
                    streamError = error.message ?: error.javaClass.simpleName
                    closePeerConnection()
                }
            }
        }
    }

    private fun onTvClosed(conn: WebSocket) {
        mainHandler.post {
            if (activeTv !== conn) return@post
            activeTv = null
            activePairCode = null
            closePeerConnection()
        }
    }

    private fun handleSignal(conn: WebSocket, message: JSONObject) {
        mainHandler.post {
            if (conn !== activeTv || message.optString("code") != activePairCode) return@post
            try {
                when (message.optString("type")) {
                    "answer" -> {
                        val sdp = message.optString("sdp")
                        if (sdp.isBlank()) {
                            streamError = "وصلت إجابة WebRTC فارغة من التلفاز."
                            return@post
                        }
                        peerConnection?.setRemoteDescription(
                            object : SdpObserver {
                                override fun onCreateSuccess(description: SessionDescription?) = Unit
                                override fun onSetSuccess() {
                                    pendingIceCandidates.toList().forEach { peerConnection?.addIceCandidate(it) }
                                    pendingIceCandidates.clear()
                                }
                                override fun onCreateFailure(error: String?) = Unit
                                override fun onSetFailure(error: String?) {
                                    streamError = "تعذر تطبيق إجابة WebRTC: ${error.orEmpty()}"
                                }
                            },
                            SessionDescription(SessionDescription.Type.ANSWER, sdp),
                        )
                    }
                    "ice", "ice-candidate" -> addRemoteIceCandidate(message.optJSONObject("candidate"))
                }
            } catch (error: Exception) {
                streamError = error.message ?: error.javaClass.simpleName
            }
        }
    }

    private fun addRemoteIceCandidate(candidateJson: JSONObject?) {
        if (candidateJson == null) return
        val candidate = IceCandidate(
            candidateJson.optString("sdpMid", "0"),
            candidateJson.optInt("sdpMLineIndex", 0),
            candidateJson.optString("candidate"),
        )
        val connection = peerConnection ?: return
        if (connection.remoteDescription == null) {
            pendingIceCandidates += candidate
        } else if (!connection.addIceCandidate(candidate)) {
            streamError = "رفض WebRTC مرشح ICE الوارد من التلفاز."
        }
    }

    private fun startScreenCapture(projectionData: Intent) {
        if (captureActive) return
        streamError = null
        try {
            initializePeerFactory()
            val source = peerFactory?.createVideoSource(true)
                ?: error("تعذر إنشاء مصدر فيديو WebRTC.")
            videoSource = source
            val helper = SurfaceTextureHelper.create("YallaScreenCapture", eglBase?.eglBaseContext)
                ?: error("تعذر إنشاء SurfaceTextureHelper.")
            textureHelper = helper
            val capturer = ScreenCapturerAndroid(
                projectionData,
                object : MediaProjection.Callback() {
                    override fun onStop() {
                        if (!stoppingCapture) mainHandler.post { stopScreenCapture() }
                    }
                },
            )
            videoCapturer = capturer
            capturer.initialize(helper, applicationContext, source.capturerObserver)
            capturer.startCapture(TARGET_WIDTH, TARGET_HEIGHT, TARGET_FPS)
            val track = peerFactory?.createVideoTrack("yalla-screen", source)
                ?: error("تعذر إنشاء مسار فيديو WebRTC.")
            track.setEnabled(true)

            videoTrack = track
            captureActive = true
            captureFrames = 0L
            startForegroundFor(includeMediaProjection = true)
            activeTv?.let { createPeerConnection(it) }
        } catch (error: Exception) {
            streamError = error.message ?: error.javaClass.simpleName
            stopScreenCapture()
        }
    }

    private fun initializePeerFactory() {
        if (peerFactory != null) return
        synchronized(factoryLock) {
            if (!factoryInitialized.get()) {
                PeerConnectionFactory.initialize(
                    PeerConnectionFactory.InitializationOptions.builder(applicationContext)
                        .createInitializationOptions(),
                )
                factoryInitialized.set(true)
            }
        }
        val egl = EglBase.create()
        val encoderFactory = DefaultVideoEncoderFactory(egl.eglBaseContext, true, true)
        val decoderFactory = DefaultVideoDecoderFactory(egl.eglBaseContext)
        if (encoderFactory.supportedCodecs.none { it.name.equals("H264", ignoreCase = true) }) {
            egl.release()
            error("لا يتوفر مرمّز H.264 في هذا الجهاز.")
        }
        eglBase = egl
        peerFactory = PeerConnectionFactory.builder()
            .setVideoEncoderFactory(encoderFactory)
            .setVideoDecoderFactory(decoderFactory)
            .createPeerConnectionFactory()
    }

    private fun createPeerConnection(conn: WebSocket?) {
        val tv = conn ?: return
        if (!captureActive || tv !== activeTv || peerConnection != null) return
        val factory = peerFactory ?: return
        val track = videoTrack ?: return
        val configuration = PeerConnection.RTCConfiguration(emptyList()).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            enableCpuOveruseDetection = true
        }
        val connection = factory.createPeerConnection(
            configuration,
            object : PeerConnection.Observer {
                override fun onSignalingChange(state: PeerConnection.SignalingState) = Unit
                override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) {
                    if (state == PeerConnection.IceConnectionState.FAILED ||
                        state == PeerConnection.IceConnectionState.DISCONNECTED
                    ) {
                        peerConnected = false
                    }
                }
                override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
                override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) = Unit
                override fun onIceCandidate(candidate: IceCandidate) {
                    activeTv?.takeIf { it === tv && it.isOpen }?.send(
                        JSONObject()
                            .put("type", "ice-candidate")
                            .put("code", activePairCode)
                            .put(
                                "candidate",
                                JSONObject()
                                    .put("sdpMid", candidate.sdpMid)
                                    .put("sdpMLineIndex", candidate.sdpMLineIndex)
                                    .put("candidate", candidate.sdp),
                            )
                            .toString(),
                    )
                }
                override fun onIceCandidatesRemoved(candidates: Array<IceCandidate>) = Unit
                override fun onAddStream(stream: org.webrtc.MediaStream) = Unit
                override fun onRemoveStream(stream: org.webrtc.MediaStream) = Unit
                override fun onDataChannel(channel: DataChannel) {
                    channel.dispose()
                }
                override fun onRenegotiationNeeded() = Unit
                override fun onConnectionChange(state: PeerConnection.PeerConnectionState) {
                    peerConnected = state == PeerConnection.PeerConnectionState.CONNECTED
                    if (state == PeerConnection.PeerConnectionState.FAILED) {
                        streamError = "فشل اتصال WebRTC مع التلفاز."
                    }
                }
            },
        ) ?: error("تعذر إنشاء اتصال PeerConnection.")
        peerConnection = connection
        pendingIceCandidates.clear()
        connection.addTrack(track, listOf("yalla-screen"))
            ?.let(::configureSenderBitrate)
        dataChannel = connection.createDataChannel(
            DATA_CHANNEL_LABEL,
            DataChannel.Init().apply { ordered = true },
        ).also(::observeDataChannel)

        connection.createOffer(
            object : SdpObserver {
                override fun onCreateSuccess(description: SessionDescription) {
                    val preferred = try {
                        preferH264(description.description)
                    } catch (error: Exception) {
                        streamError = error.message ?: error.javaClass.simpleName
                        return
                    }
                    connection.setLocalDescription(
                        object : SdpObserver {
                            override fun onCreateSuccess(local: SessionDescription?) = Unit
                            override fun onSetSuccess() {
                                val local = connection.localDescription ?: return
                                if (activeTv === tv && tv.isOpen) {
                                    try {
                                        tv.send(
                                            JSONObject()
                                                .put("type", "offer")
                                                .put("code", activePairCode)
                                                .put("sdp", local.description)
                                                .toString(),
                                        )
                                    } catch (error: Exception) {
                                        streamError = error.message ?: error.javaClass.simpleName
                                    }
                                }
                            }
                            override fun onCreateFailure(error: String?) = Unit
                            override fun onSetFailure(error: String?) {
                                streamError = "تعذر تعيين وصف WebRTC المحلي: ${error.orEmpty()}"
                            }
                        },
                        SessionDescription(description.type, preferred),
                    )
                }
                override fun onSetSuccess() = Unit
                override fun onCreateFailure(error: String?) {
                    streamError = "تعذر إنشاء عرض WebRTC: ${error.orEmpty()}"
                }
                override fun onSetFailure(error: String?) = Unit
            },
            MediaConstraints(),
        )
    }

    private fun configureSenderBitrate(sender: org.webrtc.RtpSender) {
        val parameters = sender.parameters
        parameters.encodings.firstOrNull()?.let { encoding ->
            encoding.minBitrateBps = MIN_BITRATE_BPS
            encoding.maxBitrateBps = MAX_BITRATE_BPS
            encoding.maxFramerate = TARGET_FPS
            if (!sender.setParameters(parameters)) {
                streamError = "تعذر تطبيق هدف معدل WebRTC بين 15 و25 Mbps؛ سيستخدم المرمّز إعداداته التكيفية."
            }
        }
    }

    private fun observeDataChannel(channel: DataChannel) {
        channel.registerObserver(
            object : DataChannel.Observer {
                override fun onBufferedAmountChange(amount: Long) = Unit
                override fun onStateChange() {
                    if (channel.state() == DataChannel.State.OPEN) {
                        sendControllerMode(getSharedPreferences(PREFERENCES_NAME, MODE_PRIVATE)
                            .getString(CONTROLLER_MODE_KEY, ControllerMode.DIRECT_CONSOLE.name)
                            .orEmpty())
                    }
                }
                override fun onMessage(buffer: DataChannel.Buffer) {
                    if (buffer.binary) return
                    val bytes = ByteArray(buffer.data.remaining())
                    buffer.data.slice().get(bytes)
                    val message = try {
                        JSONObject(String(bytes, Charsets.UTF_8))
                    } catch (_: Exception) {
                        return
                    }
                    if (message.optString("type") == "gamepad") {
                        remoteGamepadConnected = message.optBoolean("connected")
                    }
                }
            },
        )
    }

    private fun sendControllerMode(mode: String): Boolean =
        sendToDataChannel(JSONObject().put("type", "controller").put("mode", mode).toString())

    private fun sendToDataChannel(payload: String): Boolean {
        val channel = dataChannel
        if (channel?.state() == DataChannel.State.OPEN) {
            return channel.send(DataChannel.Buffer(ByteBuffer.wrap(payload.toByteArray(Charsets.UTF_8)), false))
        }
        val tv = activeTv
        if (tv?.isOpen == true) {
            tv.send(payload)
            return true
        }
        return false
    }

    private fun sendMessage(payload: String): Boolean {
        if (Looper.myLooper() == Looper.getMainLooper()) return sendToDataChannel(payload)
        val sent = AtomicBoolean(false)
        val completed = CountDownLatch(1)
        mainHandler.post {
            sent.set(sendToDataChannel(payload))
            completed.countDown()
        }
        return completed.await(1, TimeUnit.SECONDS) && sent.get()
    }

    private fun stopScreenCapture(updateForeground: Boolean = true) {
        if (stoppingCapture) return
        if (!captureActive && videoCapturer == null && videoSource == null && peerFactory == null) return
        stoppingCapture = true
        captureActive = false
        peerConnected = false
        closePeerConnection()
        try {
            videoCapturer?.stopCapture()
        } catch (error: Exception) {
            streamError = error.message ?: error.javaClass.simpleName
        }
        videoCapturer?.dispose()
        videoCapturer = null
        videoTrack?.dispose()
        videoTrack = null
        textureHelper?.dispose()
        textureHelper = null
        videoSource?.dispose()
        videoSource = null
        eglBase?.release()
        eglBase = null
        peerFactory?.dispose()
        peerFactory = null
        if (updateForeground) startForegroundFor(includeMediaProjection = false)
        stoppingCapture = false
    }

    private fun closePeerConnection() {
        dataChannel?.unregisterObserver()
        dataChannel?.close()
        dataChannel?.dispose()
        dataChannel = null
        peerConnection?.close()
        peerConnection?.dispose()
        peerConnection = null
        remoteGamepadConnected = false
        pendingIceCandidates.clear()
        peerConnected = false
    }

    private fun preferH264(sdp: String): String {
        val lines = sdp.split("\r\n").toMutableList()
        val videoIndex = lines.indexOfFirst { it.startsWith("m=video ") }
        if (videoIndex < 0) error("عرض WebRTC لا يحتوي على مسار فيديو.")
        val h264Payloads = lines.mapNotNull { line ->
            H264_RTPMAP.matchEntire(line)?.groupValues?.get(1)
        }.toSet()
        if (h264Payloads.isEmpty()) error("لم يعلن المرمّز عن H.264 في عرض WebRTC.")
        val fields = lines[videoIndex].split(' ').toMutableList()
        val payloads = fields.drop(3)
        val ordered = payloads.filter { it in h264Payloads } + payloads.filterNot { it in h264Payloads }
        lines[videoIndex] = (fields.take(3) + ordered).joinToString(" ")
        return lines.joinToString("\r\n")
    }

    private inner class LocalSignalServer(
        address: InetSocketAddress,
        private val onStateChanged: (Boolean, Exception?) -> Unit,
        private val onTvRegistered: (WebSocket, String) -> Unit,
        private val onTvClosed: (WebSocket) -> Unit,
        private val onSignal: (WebSocket, JSONObject) -> Unit,
    ) : WebSocketServer(address) {
        override fun onOpen(conn: WebSocket, handshake: ClientHandshake) {
            conn.send(JSONObject().put("type", "server-ready").put("port", SIGNALING_PORT).toString())
        }

        override fun onClose(conn: WebSocket, code: Int, reason: String, remote: Boolean) {
            onTvClosed(conn)
        }

        override fun onMessage(conn: WebSocket, message: String) {
            val payload = try {
                JSONObject(message)
            } catch (_: Exception) {
                conn.send(JSONObject().put("type", "error").put("error", "رسالة JSON غير صالحة.").toString())
                return
            }
            when (payload.optString("type")) {
                "ping" -> conn.send(JSONObject().put("type", "pong").put("ts", System.currentTimeMillis()).toString())
                "pair", "tv:register" -> {
                    val code = payload.optString("code")
                    if (payload.optString("role", "tv") != "tv" ||
                        payload.optString("target", "lg-webos") != "lg-webos" ||
                        !SIX_DIGIT_CODE.matches(code)
                    ) {
                        conn.send(JSONObject().put("type", "error").put("error", "رمز الاقتران يجب أن يتكون من 6 أرقام.").toString())
                        return
                    }
                    onTvRegistered(conn, code)
                }
                "answer", "ice", "ice-candidate" -> onSignal(conn, payload)
            }
        }

        override fun onError(conn: WebSocket?, ex: Exception) {
            if (conn == null) onStateChanged(false, ex)
            else if (conn.isOpen) {
                conn.send(JSONObject().put("type", "error").put("error", ex.message).toString())
            }
        }

        override fun onStart() {
            onStateChanged(true, null)
        }

        fun broadcastHeartbeat() {
            broadcast(
                JSONObject()
                    .put("type", "heartbeat")
                    .put("ts", System.currentTimeMillis())
                    .toString(),
            )
        }
    }

    private fun Intent.projectionData(): Intent? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getParcelableExtra(EXTRA_PROJECTION_DATA, Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            getParcelableExtra(EXTRA_PROJECTION_DATA)
        }

    companion object {
        const val ACTION_START_SERVER = "com.yallaarabi.app.START_SIGNALING"
        const val ACTION_START_STREAM = "com.yallaarabi.app.START_SCREEN_STREAM"
        const val ACTION_STOP_STREAM = "com.yallaarabi.app.STOP_SCREEN_STREAM"
        const val EXTRA_PROJECTION_DATA = "projection_data"
        private const val SIGNALING_PORT = 8080
        private const val NOTIFICATION_ID = 101
        private const val HEARTBEAT_INTERVAL_MS = 3000L
        private const val TARGET_WIDTH = 1920
        private const val TARGET_HEIGHT = 1080
        private const val TARGET_FPS = 60
        private const val MIN_BITRATE_BPS = 15_000_000
        private const val MAX_BITRATE_BPS = 25_000_000
        private const val DATA_CHANNEL_LABEL = "yalla-subtitles"
        private const val PREFERENCES_NAME = "yalla_arabi_native"
        private const val CONTROLLER_MODE_KEY = "controller_mode"
        private val SIX_DIGIT_CODE = Regex("\\d{6}")
        private val H264_RTPMAP = Regex("a=rtpmap:(\\d+) H264/90000", RegexOption.IGNORE_CASE)
        private val factoryLock = Any()
        private val factoryInitialized = AtomicBoolean(false)
        @Volatile private var currentInstance: WebRtcStreamService? = null

        fun signalingStatusJson(): String = currentInstance?.statusJson() ?: JSONObject()
            .put("running", false)
            .put("port", SIGNALING_PORT)
            .put("paired", false)
            .put("streaming", false)
            .put("connected", false)
            .toString()

        fun startScreenStreamService(context: android.content.Context, projectionData: Intent) {
            val intent = Intent(context, WebRtcStreamService::class.java)
                .setAction(ACTION_START_STREAM)
                .putExtra(EXTRA_PROJECTION_DATA, projectionData)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) context.startForegroundService(intent)
            else context.startService(intent)
        }

        fun stopScreenStream(): Boolean {
            val service = currentInstance ?: return false
            if (!service.captureActive) return false
            service.mainHandler.post { service.stopScreenCapture() }
            return true
        }

        fun isScreenStreamActive(): Boolean = currentInstance?.captureActive == true

        fun sendSubtitle(payload: String): Boolean {
            val service = currentInstance ?: return false
            return service.sendMessage(payload)
        }

        fun sendControllerMode(mode: String): Boolean {
            val service = currentInstance ?: return false
            return service.sendMessage(JSONObject().put("type", "controller").put("mode", mode).toString())
        }
    }

    private fun statusJson(): String {
        val capturerFrames = try {
            videoCapturer?.numCapturedFrames ?: captureFrames
        } catch (_: Exception) {
            captureFrames
        }
        return JSONObject()
            .put("running", serverRunning)
            .put("port", SIGNALING_PORT)
            .put("localIps", localIpv4Addresses())
            .put("paired", activeTv?.isOpen == true && activePairCode != null)
            .put("pairingCode", activePairCode)
            .put("streaming", captureActive)
            .put("captureFrames", capturerFrames)
            .put("connected", peerConnected)
            .put("peerConnectionState", peerConnection?.connectionState()?.name ?: "new")
            .put("remoteGamepadConnected", remoteGamepadConnected)
            .put("error", serverError)
            .put("streamError", streamError)
            .toString()
    }

    private fun localIpv4Addresses(): List<String> = try {
        Collections.list(NetworkInterface.getNetworkInterfaces())
            .filter { it.isUp && !it.isLoopback }
            .flatMap { Collections.list(it.inetAddresses) }
            .filterIsInstance<Inet4Address>()
            .filterNot { it.isLoopbackAddress }
            .map { it.hostAddress }
            .distinct()
    } catch (_: Exception) {
        emptyList()
    }
}

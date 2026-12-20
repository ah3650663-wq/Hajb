package com.yallaarabi.app

/**
 * Controller input modes supported by Yalla Arabi Android app:
 * - DIRECT_CONSOLE: Bluetooth controller paired directly to PS5/PS4/Xbox (0ms added delay).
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

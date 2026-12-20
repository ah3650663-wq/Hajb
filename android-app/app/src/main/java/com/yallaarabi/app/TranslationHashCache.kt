package com.yallaarabi.app

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.LinkedHashMap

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
        text.lowercase().replace(Regex("[^\\p{L}\\p{N}\\s]+"), " ").replace(Regex("\\s+"), " ").trim()

    fun hashKey(text: String, dialect: String, mode: String): String {
        val input = "$dialect|$mode|${normalize(text)}"
        var h = 0x811c9dc5.toInt()
        for (ch in input) {
            h = h xor ch.code
            h *= 0x01000193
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

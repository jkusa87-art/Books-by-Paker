package io.github.jkusa87art.books

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import android.webkit.WebResourceResponse
import org.json.JSONArray
import org.json.JSONObject
import java.io.FileInputStream
import java.io.InputStream
import java.security.MessageDigest
import java.text.Normalizer
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

/**
 * Folder z książkami wybrany przez użytkownika. Pliki zostają na swoim miejscu, program tylko je czyta;
 * miejsce czytania zapisuje w pliku „.paker-ksiazki.json” w tym folderze (tak samo jak wersja na komputer).
 */
class BookFolder(private val ctx: Context) {
    private class Item(val uri: Uri, val size: Long, val name: String)

    private val prefs = ctx.getSharedPreferences("folder", Context.MODE_PRIVATE)
    private val files = ConcurrentHashMap<String, Item>()
    private var posUri: Uri? = null

    private fun tree(): Uri? = prefs.getString("tree", null)?.let { Uri.parse(it) }

    fun set(uri: Uri) {
        off()
        val rw = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        try {
            ctx.contentResolver.takePersistableUriPermission(uri, rw)
        } catch (e: SecurityException) {
            ctx.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        prefs.edit().putString("tree", uri.toString()).apply()
    }

    fun off() {
        val t = tree()
        if (t != null) {
            ctx.contentResolver.persistedUriPermissions.filter { it.uri == t }.forEach {
                var f = 0
                if (it.isReadPermission) f = f or Intent.FLAG_GRANT_READ_URI_PERMISSION
                if (it.isWritePermission) f = f or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
                try { ctx.contentResolver.releasePersistableUriPermission(t, f) } catch (e: SecurityException) { /* już cofnięte */ }
            }
        }
        files.clear()
        posUri = null
        prefs.edit().remove("tree").apply()
    }

    private fun idOf(rel: String): String {
        val s = Normalizer.normalize(rel.lowercase(Locale.ROOT), Normalizer.Form.NFC)
        return MessageDigest.getInstance("SHA-1").digest(s.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }.substring(0, 24)
    }

    /** Lista książek w folderze albo null, gdy folder nie jest wybrany. */
    @Synchronized
    fun scan(): JSONObject? {
        val t = tree() ?: return null
        files.clear()
        posUri = null
        val items = JSONArray()
        val rootId = DocumentsContract.getTreeDocumentId(t)
        val name = rootId.substringAfterLast('/').substringAfterLast(':').ifEmpty { rootId }
        val out = JSONObject().put("name", name).put("items", items)
        val queue = ArrayDeque<Pair<String, String>>()
        queue.add(rootId to "")
        val cols = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE)
        while (queue.isNotEmpty() && items.length() < MAX) {
            val (docId, base) = queue.removeFirst()
            try {
                ctx.contentResolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(t, docId), cols, null, null, null)?.use { c ->
                    while (c.moveToNext() && items.length() < MAX) {
                        val id = c.getString(0) ?: continue
                        val n = c.getString(1) ?: continue
                        val uri = DocumentsContract.buildDocumentUriUsingTree(t, id)
                        if (base.isEmpty() && n == POS) { posUri = uri; continue }
                        if (n.startsWith(".")) continue
                        val rel = if (base.isEmpty()) n else "$base/$n"
                        if (c.getString(2) == Document.MIME_TYPE_DIR) {
                            if (rel.count { it == '/' } < 11) queue.add(id to rel)
                            continue
                        }
                        if (!BOOK.matches(n)) continue
                        val size = if (c.isNull(3)) 0L else c.getLong(3)
                        val key = idOf(rel)
                        files[key] = Item(uri, size, n)
                        items.put(JSONObject().put("id", key).put("rel", rel).put("size", size))
                    }
                }
            } catch (e: Exception) {
                if (docId == rootId) return out.put("missing", true).put("pos", JSONObject())
            }
        }
        return out.put("pos", readPos())
    }

    private fun readPos(): JSONObject = try {
        val u = posUri
        if (u == null) JSONObject()
        else ctx.contentResolver.openInputStream(u)?.use { JSONObject(it.readBytes().toString(Charsets.UTF_8)).optJSONObject("b") } ?: JSONObject()
    } catch (e: Exception) { JSONObject() }

    @Synchronized
    fun save(id: String, entry: String) {
        val t = tree() ?: return
        if (id.length > 600 || entry.length > 200_000) return
        try {
            val e = JSONObject(entry)
            val b = readPos()
            val old = b.optJSONObject(id)
            if (old != null && old.optLong("opened") > e.optLong("opened")) return // inne urządzenie zapisało coś nowszego
            b.put(id, e)
            val u = posUri ?: DocumentsContract.createDocument(
                ctx.contentResolver, DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t)), "application/json", POS,
            ).also { posUri = it } ?: return
            val bytes = JSONObject().put("v", 1).put("b", b).toString().toByteArray(Charsets.UTF_8)
            ctx.contentResolver.openOutputStream(u, "wt")?.use { it.write(bytes) }
        } catch (e: Exception) { /* folder tylko do odczytu */ }
    }

    /** Odpowiedź na /ksiazka/<id>, także we fragmentach (przewijanie audiobooka). */
    fun open(id: String, range: String?): WebResourceResponse {
        val none = WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
        val f = files[id] ?: return none
        try {
            val pfd = ctx.contentResolver.openFileDescriptor(f.uri, "r") ?: return none
            val size = if (pfd.statSize > 0) pfd.statSize else f.size
            val mime = MIME[f.name.substringAfterLast('.').lowercase(Locale.ROOT)] ?: "application/octet-stream"
            val h = hashMapOf("Accept-Ranges" to "bytes", "Cache-Control" to "no-store")
            var a = 0L
            var z = size - 1
            var part = false
            val m = Regex("^bytes=(\\d*)-(\\d*)$").find(range ?: "")
            if (m != null && size > 0) {
                val x = m.groupValues[1].toLongOrNull()
                val y = m.groupValues[2].toLongOrNull()
                if (x != null) { a = x; if (y != null) z = minOf(z, y); part = true } else if (y != null) { a = maxOf(0L, size - y); part = true }
                if (a > z) {
                    pfd.close()
                    return WebResourceResponse("text/plain", "UTF-8", 416, "Range Not Satisfiable", mapOf("Content-Range" to "bytes */$size"), null)
                }
            }
            if (part) h["Content-Range"] = "bytes $a-$z/$size"
            if (size > 0) h["Content-Length"] = (z - a + 1).toString()
            val body = Part(pfd, a, if (size > 0) z + 1 else Long.MAX_VALUE, size)
            return WebResourceResponse(mime, null, if (part) 206 else 200, if (part) "Partial Content" else "OK", h, body)
        } catch (e: Exception) {
            return none
        }
    }

    /**
     * Fragment pliku. WebView, widząc nagłówek Range, sam przewija strumień (skip) do początku fragmentu;
     * gdyby jakaś wersja tego nie robiła, przewijamy przy pierwszym odczycie. Dzięki temu początek zawsze się zgadza.
     */
    private class Part(pfd: ParcelFileDescriptor, private val start: Long, private val end: Long, private val size: Long) : InputStream() {
        private val s = ParcelFileDescriptor.AutoCloseInputStream(pfd)
        private var pos = 0L
        private var ready = false

        private fun seek(to: Long) {
            try {
                (s as FileInputStream).channel.position(to)
                pos = to
            } catch (e: Exception) { // źródło bez przewijania (np. dysk sieciowy)
                while (pos < to) { val n = s.skip(to - pos); if (n <= 0) break; pos += n }
            }
        }

        private fun prepare() { if (!ready) { ready = true; if (pos != start) seek(start) } }

        override fun available(): Int = if (size <= 0) 0 else (size - pos).coerceIn(0L, Int.MAX_VALUE.toLong()).toInt()

        override fun skip(n: Long): Long {
            if (n <= 0) return 0
            val old = pos
            seek(if (size > 0) minOf(size, pos + n) else pos + n)
            return pos - old
        }

        override fun read(): Int { val b = ByteArray(1); return if (read(b, 0, 1) <= 0) -1 else b[0].toInt() and 255 }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            prepare()
            if (pos >= end) return -1
            val n = s.read(b, off, minOf(len.toLong(), end - pos).toInt())
            if (n > 0) pos += n
            return n
        }

        override fun close() = s.close()
    }

    private companion object {
        const val POS = ".paker-ksiazki.json"
        const val MAX = 20000
        val BOOK = Regex(".+\\.(epub|fb2|zip|cbz|txt|pdf|mp3|m4b|m4a|aac|ogg|oga|opus|flac|wav)", RegexOption.IGNORE_CASE)
        val MIME = mapOf(
            "mp3" to "audio/mpeg", "m4b" to "audio/mp4", "m4a" to "audio/mp4", "aac" to "audio/aac", "ogg" to "audio/ogg",
            "oga" to "audio/ogg", "opus" to "audio/ogg", "flac" to "audio/flac", "wav" to "audio/wav",
        )
    }
}

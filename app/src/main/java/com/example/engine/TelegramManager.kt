package com.example.engine

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.text.StaticLayout
import android.text.TextPaint
import com.example.R
import com.example.data.AppPreferencesRepository
import com.example.domain.model.CitaDetails
import com.example.domain.model.PendingTelegramPhoto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

class TelegramManager(
    private val context: Context,
    private val repo: AppPreferencesRepository
) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(40, TimeUnit.SECONDS)
        .writeTimeout(40, TimeUnit.SECONDS)
        .build()

    companion object {
        const val TG_DEFAULT_TOKEN = "9089216628:AAGEmI7szEETb56V9fm1j7wys5eHb8tv654"
        const val TG_OLD_TOKEN = "8719883446:AAFlexq84IZMbWev2a8w3b9nz0Z1ubYMcuw"
        const val TG_DEFAULT_CHAT = "6830263206"
    }

    private fun resolveCreds(tokenRaw: String, chatRaw: String): Pair<String, String> {
        val tk = if (tokenRaw.isBlank() || tokenRaw == TG_OLD_TOKEN) TG_DEFAULT_TOKEN else tokenRaw.trim()
        val ch = chatRaw.ifBlank { TG_DEFAULT_CHAT }.trim()
        return tk to ch
    }

    private fun madridNow(): String {
        val sdf = SimpleDateFormat("dd/MM/yyyy HH:mm", Locale("es", "ES"))
        sdf.timeZone = TimeZone.getTimeZone("Europe/Madrid")
        return sdf.format(Date())
    }

    private fun esc(s: String): String =
        s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")

    private fun vHtml(s: String): String {
        val clean = s.replace(Regex("\\s+"), " ").trim()
        return if (clean.isNotEmpty()) esc(clean) else "<i>no detectado</i>"
    }

    private fun codeHtml(s: String): String {
        val clean = s.trim()
        return if (clean.isNotEmpty()) "<code>${esc(clean)}</code>" else "<i>no detectado</i>"
    }

    fun buildCitaHtml(d: CitaDetails, isTest: Boolean = false): String {
        val sep = "━━━━━━━━━━━━━━━━━━━━"
        val out = mutableListOf<String>()
        out += "🇪🇸 <b>CITA JUSTIFICATION</b>"
        out += sep
        out += ""
        out += if (isTest) "🧪 <b>MENSAJE DE PRUEBA</b>" else "🟢 ✅ <b>CITA CONFIRMADA</b>"
        out += if (isTest) "🔔 <b>TEST NOTIFICATION</b>" else "🎉 <b>APPOINTMENT SUCCESSFULLY BOOKED</b>"
        out += ""
        out += "🔷 📋 <b>INFORMACIÓN DEL TRÁMITE</b>"
        out += sep
        out += "🔹 Trámite: ${vHtml(d.tramite)}"
        out += "🔹 Provincia: ${vHtml(d.provincia)}"
        out += ""
        out += "🟨 🎫 <b>JUSTIFICANTE DE CITA</b>"
        out += sep
        out += "🔖 Número: ${codeHtml(d.justificante)}"
        out += "📅 Fecha de confirmación: ${vHtml(d.fechaConfirmacion.ifBlank { madridNow() })}"
        out += ""
        out += "🟪 👤 <b>DATOS COMPLETOS DEL TITULAR</b>"
        out += sep
        out += "👤 Nombre completo: ${vHtml(d.nombre)}"
        if (d.presentador.isNotBlank()) out += "🧾 Presentador: ${vHtml(d.presentador)}"
        out += "🪪 NIE: ${codeHtml(d.nie)}"
        out += "📞 Teléfono: ${vHtml(d.telefono)}"
        out += "📧 Correo electrónico: ${vHtml(d.email)}"
        out += ""
        out += "🟦 📍 <b>DATOS DE LA OFICINA</b>"
        out += sep
        out += "📍 Dirección: ${vHtml(d.direccion)}"
        out += "🌍 Provincia: ${vHtml(d.provincia)}"
        if (d.mesa.isNotBlank()) out += "🪑 Mesa: ${vHtml(d.mesa)}"
        out += ""
        out += "🟩 📅 <b>FECHA Y HORA DE LA CITA</b>"
        out += sep
        out += "📆 Fecha: <b>${vHtml(d.fecha)}</b>"
        out += "⏰ Hora: <b>${vHtml(d.hora)}</b>"
        out += ""
        out += sep
        out += "🎯 <b>ESTADO: ${if (isTest) "🧪 PRUEBA" else "✅ CONFIRMADA"}</b>"
        out += ""
        out += "<blockquote>🤖 <b>CITA JUSTIFICATION</b>\n🇪🇸 SPAIN AUTOMATED MONITORING SYSTEM\n⚡ INSTANT TELEGRAM NOTIFICATIONS</blockquote>"
        return out.joinToString("\n")
    }

    fun buildCardBitmap(d: CitaDetails, isTest: Boolean): Bitmap? {
        if (!isTest && d.presentador.isBlank()) {
            buildCardFromTemplate(d)?.let { return it }
        }
        return buildVectorCard(d, isTest)
    }

    private fun buildCardFromTemplate(d: CitaDetails): Bitmap? = runCatching {
        val base = BitmapFactory.decodeResource(context.resources, R.drawable.cita_card_template)
            ?: return null
        val bmp = base.copy(Bitmap.Config.ARGB_8888, true)
        val g = Canvas(bmp)

        val yel = Color.parseColor("#FFD21F")
        val wht = Color.WHITE
        val gry = Color.parseColor("#8A97B5")

        fun fitSize(paint: TextPaint, maxW: Float, startSize: Float, text: String): Float {
            var s = startSize
            while (s > 16f) {
                paint.textSize = s
                if (paint.measureText(text) <= maxW) return s
                s -= 1f
            }
            return s
        }

        fun wrapLines(paint: TextPaint, text: String, maxW: Float, startSize: Float, minSize: Float): Pair<Float, List<String>>? {
            val words = text.split(Regex("\\s+")).filter { it.isNotEmpty() }
            var size = startSize
            while (size >= minSize) {
                paint.textSize = size
                val lines = mutableListOf<String>()
                var cur = ""
                for (w in words) {
                    val t = if (cur.isEmpty()) w else "$cur $w"
                    if (cur.isNotEmpty() && paint.measureText(t) > maxW) {
                        lines.add(cur)
                        cur = w
                    } else {
                        cur = t
                    }
                }
                if (cur.isNotEmpty()) lines.add(cur)
                if (lines.size <= 2) return size to lines
                size -= 1f
            }
            return null
        }

        fun valText(v: String): Pair<String, Boolean> {
            val t = v.replace(Regex("\\s+"), " ").trim()
            return if (t.isNotEmpty()) t to false else "no detectado" to true
        }

        val normPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.SANS_SERIF }
        val boldPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply { typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD) }

        fun put(v: String, x: Float, yb: Float, maxW: Float, size: Float, bold: Boolean, col: Int) {
            val (txt, miss) = valText(v)
            val p = if (bold) boldPaint else normPaint
            p.textSize = fitSize(p, maxW, size, txt)
            p.color = if (miss) gry else col
            p.textAlign = Paint.Align.LEFT
            g.drawText(txt, x, yb, p)
        }

        // 1) Tramite
        val (trTxt, trMiss) = valText(d.tramite)
        val trWrapped = wrapLines(normPaint, trTxt, 786f, 32f, 20f) ?: return null
        normPaint.textSize = trWrapped.first
        normPaint.color = if (trMiss) gry else wht
        trWrapped.second.forEachIndexed { idx, line ->
            g.drawText(line, 180f, 478f + idx * 42f, normPaint)
        }

        // 2) Justificante pill
        val (jt, _) = valText(d.justificante)
        val jRect = RectF(152f, 617f, 152f + 391f, 617f + 83f)
        val pillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            shader = LinearGradient(0f, jRect.top, 0f, jRect.bottom, Color.parseColor("#FFE066"), Color.parseColor("#F5B700"), Shader.TileMode.CLAMP)
        }
        g.drawRoundRect(jRect, 20f, 20f, pillPaint)
        val js = fitSize(boldPaint, 351f, 64f, jt)
        boldPaint.textSize = js
        boldPaint.color = Color.parseColor("#111827")
        boldPaint.textAlign = Paint.Align.CENTER
        g.drawText(jt, jRect.centerX(), jRect.centerY() + js * 0.36f, boldPaint)
        boldPaint.textAlign = Paint.Align.LEFT

        // 3) Fecha confirmacion
        normPaint.textSize = 26f
        normPaint.color = wht
        g.drawText("Fecha de confirmación:", 685f, 642f, normPaint)
        put(d.fechaConfirmacion.ifBlank { madridNow() }, 685f, 694f, 280f, 52f, true, yel)

        // 4) Titular
        put(d.nombre, 375f, 836f, 337f, 32f, true, yel)
        put(d.nie, 375f, 877f, 337f, 32f, true, yel)
        put(d.telefono, 375f, 918f, 337f, 32f, true, yel)
        put(d.email, 375f, 959f, 337f, 32f, true, yel)

        // 5) Oficina + Mesa + Direccion
        put(d.provincia, 278f, 1093f, 438f, 32f, true, yel)
        normPaint.textSize = 28f
        normPaint.color = wht
        val mLbl = "Mesa:"
        val mLx = 430f
        val mlw = normPaint.measureText(mLbl)
        g.drawText(mLbl, mLx, 1093f, normPaint)
        put(d.mesa, mLx + mlw + 14f, 1093f, 716f - (mLx + mlw + 14f), 32f, true, yel)

        val bulletPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = wht }
        g.drawCircle(72f, 1122f, 6f, bulletPaint)
        g.drawText("Dirección:", 106f, 1133f, normPaint)
        val (dirTxt, dirMiss) = valText(d.direccion)
        val dirWrapped = if (dirMiss) (30f to listOf(dirTxt)) else (wrapLines(boldPaint, dirTxt, 438f, 30f, 20f) ?: return null)
        boldPaint.textSize = dirWrapped.first
        boldPaint.color = if (dirMiss) gry else yel
        dirWrapped.second.forEachIndexed { idx, line ->
            g.drawText(line, 278f, 1133f + idx * 40f, boldPaint)
        }

        // 6) Fecha y hora
        put(d.fecha, 140f, 1346f, 214f, 46f, true, yel)
        put(d.hora, 478f, 1346f, 124f, 46f, true, yel)

        bmp
    }.getOrNull()

    private fun buildVectorCard(d: CitaDetails, isTest: Boolean): Bitmap {
        val w = 1080
        val h = 1580
        val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val g = Canvas(bmp)
        val bgPaint = Paint().apply {
            shader = LinearGradient(
                0f, 0f, 0f, h.toFloat(),
                intArrayOf(Color.parseColor("#040B22"), Color.parseColor("#0A1F4F"), Color.parseColor("#040B22")),
                floatArrayOf(0f, 0.5f, 1f),
                Shader.TileMode.CLAMP
            )
        }
        g.drawRect(0f, 0f, w.toFloat(), h.toFloat(), bgPaint)

        val borderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = 4f
            color = Color.parseColor("#2F7BFF")
        }
        g.drawRoundRect(RectF(16f, 16f, w - 16f, h - 16f), 36f, 36f, borderPaint)

        val panelFill = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#0B204A")
        }
        val titlePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textSize = 44f
            color = Color.WHITE
        }
        val accentPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textSize = 36f
            color = Color.parseColor("#FFD21F")
        }
        val greenPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textSize = 72f
            color = if (isTest) Color.parseColor("#94A3B8") else Color.parseColor("#3DDC5A")
        }
        val labelPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.SANS_SERIF
            textSize = 28f
            color = Color.parseColor("#CBD5E1")
        }
        val valuePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textSize = 30f
            color = Color.parseColor("#FFD21F")
        }

        // Header
        g.drawRoundRect(RectF(40f, 40f, w - 40f, 140f), 24f, 24f, panelFill)
        g.drawRoundRect(RectF(40f, 40f, w - 40f, 140f), 24f, 24f, borderPaint)
        g.drawText("CITA JUSTIFICATION", 72f, 104f, titlePaint)

        // Hero
        g.drawText(if (isTest) "PRUEBA DE NOTIFICACIÓN" else "CITA CONFIRMADA", 60f, 248f, greenPaint)
        g.drawText("CITA PREVIA EXTRANJERÍA · ESPAÑA", 60f, 298f, accentPaint.apply { textSize = 30f })

        fun drawSection(top: Float, bottom: Float, heading: String, rows: List<Pair<String, String>>) {
            val rect = RectF(40f, top, w - 40f, bottom)
            g.drawRoundRect(rect, 24f, 24f, panelFill)
            g.drawRoundRect(rect, 24f, 24f, borderPaint)
            g.drawText(heading, 72f, top + 52f, accentPaint.apply { textSize = 30f })
            var y = top + 102f
            rows.forEach { (k, v) ->
                g.drawText(k, 72f, y, labelPaint)
                val cleanV = v.ifBlank { "no detectado" }
                val layout = StaticLayout.Builder.obtain(
                    cleanV, 0, cleanV.length,
                    valuePaint.apply { color = if (v.isBlank()) Color.parseColor("#8A97B5") else Color.parseColor("#FFD21F") },
                    w - 410
                ).setMaxLines(2).build()
                g.save()
                g.translate(340f, y - 26f)
                layout.draw(g)
                g.restore()
                y += (layout.height.coerceAtLeast(36) + 18)
            }
        }

        drawSection(340f, 520f, "INFORMACIÓN DEL TRÁMITE", listOf(
            "Trámite:" to d.tramite,
            "Provincia:" to d.provincia
        ))
        drawSection(545f, 710f, "JUSTIFICANTE DE CITA", listOf(
            "Número:" to d.justificante,
            "Confirmación:" to d.fechaConfirmacion.ifBlank { madridNow() }
        ))
        drawSection(735f, 1050f, "DATOS COMPLETOS DEL TITULAR", listOf(
            "Nombre:" to d.nombre,
            "NIE / Doc:" to d.nie,
            "Teléfono:" to d.telefono,
            "Email:" to d.email
        ))
        drawSection(1075f, 1320f, "DATOS DE LA OFICINA", listOf(
            "Provincia:" to d.provincia,
            "Mesa:" to d.mesa,
            "Dirección:" to d.direccion
        ))
        drawSection(1345f, 1525f, "FECHA Y HORA DE LA CITA", listOf(
            "Día de la Cita:" to d.fecha,
            "Hora:" to d.hora
        ))

        return bmp
    }

    suspend fun sendCita(
        details: CitaDetails,
        isTest: Boolean = false,
        relayFallbackUrl: String? = null
    ): Result<String> = withContext(Dispatchers.IO) {
        val gs = repo.globalSettingsFlow.first()
        if (!gs.tgEnabled && !isTest) {
            return@withContext Result.success("Telegram apagado (solo captura local)")
        }
        val (token, chat) = resolveCreds(gs.tgToken, gs.tgChatId)

        val card = buildCardBitmap(details, isTest)
        if (card != null) {
            val bytes = ByteArrayOutputStream().use { bos ->
                card.compress(Bitmap.CompressFormat.PNG, 95, bos)
                bos.toByteArray()
            }
            val caption = if (isTest) "🧪 Prueba — CITA JUSTIFICATION"
            else "✅ CITA CONFIRMADA\n🔖 ${details.justificante.ifBlank { "-" }}\n👤 ${details.nombre.ifBlank { "-" }}"

            val photoRes = sendPhotoDirect(token, chat, bytes, caption)
            if (photoRes.isSuccess) {
                return@withContext Result.success("Tarjeta enviada a Telegram")
            }
        }

        // Fallback to formatted HTML text (direct then relay /tg)
        val html = buildCitaHtml(details, isTest)
        val textRes = sendMessageDirect(token, chat, html, "HTML")
        if (textRes.isSuccess) {
            return@withContext Result.success("Resumen HTML enviado a Telegram")
        }

        if (!relayFallbackUrl.isNullOrBlank()) {
            val relayRes = sendViaRelay(relayFallbackUrl, token, chat, html, "HTML")
            if (relayRes.isSuccess) {
                return@withContext Result.success("Enviado por Relay /tg")
            }
        }

        if (!isTest) {
            val queue = repo.pendingTelegramFlow.first().toMutableList()
            queue.add(PendingTelegramPhoto(id = System.currentTimeMillis().toString(), details = details, createdAt = System.currentTimeMillis()))
            repo.savePendingTelegram(queue.takeLast(20))
        }

        Result.failure(textRes.exceptionOrNull() ?: Exception("No se pudo enviar a Telegram"))
    }

    private fun sendPhotoDirect(token: String, chat: String, pngBytes: ByteArray, caption: String): Result<Unit> = runCatching {
        val body = MultipartBody.Builder()
            .setType(MultipartBody.FORM)
            .addFormDataPart("chat_id", chat)
            .addFormDataPart("caption", caption)
            .addFormDataPart("photo", "cita_card.png", pngBytes.toRequestBody("image/png".toMediaType()))
            .build()
        val req = Request.Builder()
            .url("https://api.telegram.org/bot$token/sendPhoto")
            .post(body)
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val ok = runCatching { JSONObject(raw).optBoolean("ok", false) }.getOrDefault(false)
            if (!resp.isSuccessful || !ok) {
                error("HTTP ${resp.code}: $raw")
            }
        }
    }

    private fun sendMessageDirect(token: String, chat: String, text: String, parseMode: String): Result<Unit> = runCatching {
        val json = JSONObject().apply {
            put("chat_id", chat)
            put("text", text)
            if (parseMode.isNotBlank()) put("parse_mode", parseMode)
        }.toString()
        val req = Request.Builder()
            .url("https://api.telegram.org/bot$token/sendMessage")
            .post(json.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val ok = runCatching { JSONObject(raw).optBoolean("ok", false) }.getOrDefault(false)
            if (!resp.isSuccessful || !ok) error("HTTP ${resp.code}: $raw")
        }
    }

    private fun sendViaRelay(baseUrl: String, token: String, chat: String, text: String, parseMode: String): Result<Unit> = runCatching {
        val cleanBase = baseUrl.trim().trimEnd('/')
        val json = JSONObject().apply {
            put("token", token)
            put("chat_id", chat)
            put("text", text)
            if (parseMode.isNotBlank()) put("parse_mode", parseMode)
        }.toString()
        val req = Request.Builder()
            .url("$cleanBase/tg")
            .post(json.toRequestBody("application/json; charset=utf-8".toMediaType()))
            .build()
        client.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val ok = runCatching { JSONObject(raw).optBoolean("ok", false) }.getOrDefault(false)
            if (!resp.isSuccessful || !ok) error("Relay HTTP ${resp.code}: $raw")
        }
    }

    suspend fun flushPending(relayFallbackUrl: String? = null) {
        val pending = repo.pendingTelegramFlow.first()
        if (pending.isEmpty()) return
        val gs = repo.globalSettingsFlow.first()
        if (!gs.tgEnabled) {
            repo.savePendingTelegram(emptyList())
            return
        }
        val remaining = mutableListOf<PendingTelegramPhoto>()
        for (item in pending) {
            val res = sendCita(item.details, isTest = false, relayFallbackUrl = relayFallbackUrl)
            if (res.isFailure) remaining.add(item)
        }
        repo.savePendingTelegram(remaining)
    }
}

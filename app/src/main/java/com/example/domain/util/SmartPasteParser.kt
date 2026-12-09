package com.example.domain.util

import java.util.Locale

data class SmartPasteResult(
    val doc: String?,
    val name: String?
)

object SmartPasteParser {

    private const val NIE_END = "TRWAGMYFPDXBNJZSQVHLCKE"

    private val SKIP_WORDS = setOf(
        // 52 provinces
        "alava", "albacete", "alicante", "almeria", "asturias", "avila", "badajoz",
        "barcelona", "bizkaia", "burgos", "caceres", "cadiz", "cantabria", "castellon",
        "ceuta", "ciudad", "cordoba", "cuenca", "gipuzkoa", "girona", "granada",
        "guadalajara", "huelva", "huesca", "jaen", "leon", "lleida", "lugo",
        "madrid", "malaga", "melilla", "murcia", "navarra", "ourense", "palencia",
        "palmas", "pontevedra", "rioja", "salamanca", "segovia", "sevilla", "soria",
        "tarragona", "tenerife", "teruel", "toledo", "valencia", "valladolid",
        "zamora", "zaragoza", "palma", "bilbao", "illes", "balears", "santa",
        // Tramite / appointment / instruction keywords
        "huella", "huellas", "cualquier", "cualquiera", "any", "office", "siguiente",
        "oficina", "cita", "nie", "dni", "pasaporte", "passport", "fecha", "start",
        "proximo", "proxima", "next", "week", "first", "primera", "auto", "tramite",
        "extranjeria", "policia", "renovacion", "asignacion", "certificado",
        "permiso", "residencia", "trabajo", "comunitario", "prorroga", "tarjeta",
        "date", "expedicion", "inicial", "toma", "tomas", "barce", "close", "open",
        "last", "end", "from", "to", "all", "the", "and", "for", "with", "not", "but",
        // Urdu/Hindi filler words
        "ki", "koi", "ho", "kar", "tak", "main", "se", "ka", "ke", "ko", "or", "aur",
        "skip", "paste", "add", "fill", "bot", "new", "old", "yes", "no", "ok",
        // Single letters
        "b", "c", "d", "e", "f", "g", "h", "j", "k", "l", "m", "n", "p", "q", "r", "s",
        "t", "u", "v", "w", "x", "y", "z",
        // Spanish fillers
        "para", "por", "con", "sin", "una", "uno", "los", "las", "del", "que", "hay",
        "como", "cuando", "donde", "este", "esta", "esto", "pero", "porque", "sobre",
        "tipo", "solo", "bien", "mal", "muy", "mas", "menos", "aqui", "alla",
        "provincia", "de", "la", "en", "al", "le", "les", "du", "des", "von", "van"
    )

    private val NIE_REGEX = Regex("([XYZ][0-9]{7}[A-Z])")
    private val DNI_REGEX = Regex("([0-9]{8}[A-Z])")
    private val PASSPORT_REGEX = Regex("(?:^|\\s)([A-Z]{1,2}[0-9]{5,8})(?:\\s|$)")
    private val DOC_LINE_REGEX = Regex("\\b([XYZ][0-9]{7}[A-Z]|[0-9]{8}[A-Z]|[A-Z]{1,2}[0-9]{5,8})\\b", RegexOption.IGNORE_CASE)

    fun parse(raw: String): SmartPasteResult {
        return SmartPasteResult(
            doc = extractDoc(raw),
            name = extractName(raw)
        )
    }

    fun extractDoc(text: String): String? {
        val u = text.uppercase(Locale.ROOT)
            .replace(Regex("[^A-Z0-9 \\n\\r]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

        for (m in NIE_REGEX.findAll(u)) {
            val c = m.groupValues[1]
            if (c.length >= 9 && NIE_END.contains(c[8])) return c
        }
        for (m in DNI_REGEX.findAll(u)) {
            val c = m.groupValues[1]
            if (c.length >= 9 && NIE_END.contains(c[8])) return c
        }
        val pas = PASSPORT_REGEX.find(u)
        if (pas != null) return pas.groupValues[1].trim()
        return null
    }

    fun extractName(text: String): String? {
        val lines = text.split(Regex("[\\n\\r]+")).map { it.trim() }.filter { it.isNotEmpty() }
        for (line in lines) {
            val m = DOC_LINE_REGEX.find(line) ?: continue
            val docIdx = m.range.first
            val before = line.substring(0, docIdx).trim()
            if (before.isNotEmpty()) {
                val words = before.split(Regex("\\s+")).filter { it.isNotEmpty() }
                val nameWords = mutableListOf<String>()
                for (w in words) {
                    val wl = w.lowercase(Locale.ROOT).replace(Regex("[^a-záéíóúüñ]"), "")
                    if (wl.length < 2) continue
                    if (wl in SKIP_WORDS) continue
                    if (w.any { it.isDigit() }) continue
                    nameWords.add(w.uppercase(Locale.ROOT))
                    if (nameWords.size == 4) break
                }
                if (nameWords.isNotEmpty()) return nameWords.joinToString(" ")
            }
            val after = line.substring(m.range.last + 1).trim()
            if (after.isNotEmpty()) {
                val words = after.split(Regex("\\s+")).filter { it.isNotEmpty() }
                val nameWords = mutableListOf<String>()
                for (w in words) {
                    val wl = w.lowercase(Locale.ROOT).replace(Regex("[^a-záéíóúüñ]"), "")
                    if (wl.length < 2) break
                    if (wl in SKIP_WORDS) break
                    if (w.any { it.isDigit() }) break
                    nameWords.add(w.uppercase(Locale.ROOT))
                    if (nameWords.size == 4) break
                }
                if (nameWords.isNotEmpty()) return nameWords.joinToString(" ")
            }
        }

        val docLineIdx = lines.indexOfFirst { DOC_LINE_REGEX.containsMatchIn(it) }
        if (docLineIdx >= 0) {
            if (docLineIdx - 1 >= 0) {
                val prevLine = lines[docLineIdx - 1]
                if (prevLine.none { it.isDigit() }) {
                    cleanNameLine(prevLine)?.let { return it }
                }
            }
            if (docLineIdx + 1 < lines.size) {
                val nextLine = lines[docLineIdx + 1]
                if (nextLine.none { it.isDigit() }) {
                    cleanNameLine(nextLine)?.let { return it }
                }
            }
        }

        for (line in lines) {
            if (line.any { it.isDigit() }) continue
            cleanNameLine(line)?.let { return it }
        }
        return null
    }

    private fun cleanNameLine(line: String): String? {
        if (DOC_LINE_REGEX.containsMatchIn(line)) return null
        if (line.any { it.isDigit() }) return null
        val words = line.trim().split(Regex("\\s+")).filter { it.isNotEmpty() }
        val valid = words.filter { w ->
            val wl = w.lowercase(Locale.ROOT).replace(Regex("[^a-záéíóúüñ]"), "")
            wl.length >= 2 && wl !in SKIP_WORDS
        }
        if (valid.isEmpty() || valid.size > 4) return null
        if (valid.size != words.size) return null
        return valid.joinToString(" ").uppercase(Locale.ROOT)
    }

    fun normalizeEmptyOficina(raw: String): String {
        val lv = raw.trim().lowercase(Locale.ROOT)
        return if (lv in setOf("empty", "vacío", "vacio", "vacía", "vacia", "ninguna", "ninguno", "none", "n/a", "null")) {
            ""
        } else {
            raw.trim()
        }
    }
}

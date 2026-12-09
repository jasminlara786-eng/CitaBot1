package com.example.engine

import com.example.data.AppPreferencesRepository
import com.example.domain.catalog.SpainCatalog
import com.example.domain.model.CitaProfile
import com.example.domain.model.DataManagerState
import com.example.domain.model.DataProfileSummary
import kotlinx.coroutines.flow.first
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

class DataManager(
    private val repo: AppPreferencesRepository,
    private val notifier: NotificationVoiceManager
) {
    companion object {
        const val DK_LIMIT = 5
        const val DK_STRIKES = 2
        const val DK_STRIKES_PROOF = 3
    }

    fun currentDayKey(): String {
        val cal = Calendar.getInstance()
        cal.add(Calendar.HOUR_OF_DAY, -4)
        return SimpleDateFormat("yyyy-MM-dd", Locale.US).format(cal.time)
    }

    fun next4AmMillis(): Long {
        val now = Calendar.getInstance()
        val target = Calendar.getInstance().apply {
            set(Calendar.HOUR_OF_DAY, 4)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (now.timeInMillis >= target.timeInMillis) {
            target.add(Calendar.DAY_OF_YEAR, 1)
        }
        return target.timeInMillis
    }

    fun signatureOf(p: CitaProfile?): String {
        if (p == null) return ""
        fun f(s: String) = s.trim().uppercase(Locale.ROOT).replace(Regex("\\s+"), " ")
        val nie = f(p.nie)
        val nom = f(p.nombre)
        if (nie.isEmpty() && nom.isEmpty()) return ""
        return listOf(nie, nom, f(p.ap1), f(p.ap2), f(p.fnac), f(p.pais), f(p.provinciaText), f(p.tramiteText))
            .joinToString("|")
    }

    suspend fun checkAndResetIfNewDay(): DataManagerState {
        val today = currentDayKey()
        var st = repo.dataStateFlow.first()
        if (st.dayKey != today) {
            st = DataManagerState(
                dayKey = today,
                lastCountInfo = "04:00 AM reset — contadores diarios reiniciados"
            )
            repo.saveDataState(st)
        }
        return sweepChangedSignatures(st)
    }

    private suspend fun sweepChangedSignatures(initial: DataManagerState): DataManagerState {
        val profiles = repo.profilesFlow.first()
        val uses = initial.uses.toMutableMap()
        val park = initial.park.toMutableMap()
        val sig = initial.sig.toMutableMap()
        val strike = initial.strike.toMutableMap()
        val okMarks = initial.okMarks.toMutableMap()
        var dirty = false

        val allKeys = (uses.keys + park.keys + sig.keys + strike.keys + okMarks.keys).toSet()
        for (k in allKeys) {
            val idx = k.toIntOrNull() ?: continue
            val curSig = signatureOf(profiles.getOrNull(idx))
            val prevSig = sig[k]
            if (prevSig == null) {
                if (curSig.isNotEmpty() && (uses.containsKey(k) || park.containsKey(k) || strike.containsKey(k) || okMarks.containsKey(k))) {
                    sig[k] = curSig
                    dirty = true
                }
            } else if (prevSig != curSig) {
                uses.remove(k)
                park.remove(k)
                strike.remove(k)
                okMarks.remove(k)
                sig.remove(k)
                dirty = true
            }
        }
        if (!dirty) return initial
        val updated = initial.copy(uses = uses, park = park, sig = sig, strike = strike, okMarks = okMarks)
        repo.saveDataState(updated)
        return updated
    }

    suspend fun recordDataTry(globalIdx: Int): Pair<Int, Boolean> {
        val st = checkAndResetIfNewDay()
        val key = globalIdx.toString()
        val newCount = (st.uses[key] ?: 0) + 1
        val uses = st.uses.toMutableMap().apply { put(key, newCount) }
        val profiles = repo.profilesFlow.first()
        val sg = signatureOf(profiles.getOrNull(globalIdx))
        val sig = st.sig.toMutableMap().apply { if (sg.isNotEmpty()) put(key, sg) }
        repo.saveDataState(st.copy(uses = uses, sig = sig, lastCountInfo = "Salir — intento $newCount/$DK_LIMIT"))
        return newCount to (newCount >= DK_LIMIT)
    }

    suspend fun recordDataOk(globalIdx: Int) {
        val st = checkAndResetIfNewDay()
        val key = globalIdx.toString()
        val profiles = repo.profilesFlow.first()
        val sg = signatureOf(profiles.getOrNull(globalIdx)) ?: return
        val strike = st.strike.toMutableMap().apply { remove(key) }
        val park = st.park.toMutableMap().apply { remove(key) }
        val okMarks = st.okMarks.toMutableMap().apply { put(key, System.currentTimeMillis()) }
        val sig = st.sig.toMutableMap().apply { if (sg.isNotEmpty()) put(key, sg) }
        repo.saveDataState(st.copy(strike = strike, park = park, okMarks = okMarks, sig = sig))
    }

    suspend fun recordDataErrorStrike(globalIdx: Int, reason: String): Boolean {
        val st = checkAndResetIfNewDay()
        val key = globalIdx.toString()
        val limit = if (st.okMarks.containsKey(key)) DK_STRIKES_PROOF else DK_STRIKES
        val newStrike = (st.strike[key] ?: 0) + 1
        val strike = st.strike.toMutableMap().apply { put(key, newStrike) }
        val park = st.park.toMutableMap()
        val badNies = st.badNies.toMutableList()
        var parked = false
        if (newStrike >= limit) {
            parked = true
            park[key] = next4AmMillis()
            val nie = repo.profilesFlow.first().getOrNull(globalIdx)?.nie?.uppercase(Locale.ROOT)?.trim()
            if (!nie.isNullOrEmpty() && nie !in badNies) badNies.add(nie)
        }
        repo.saveDataState(
            st.copy(
                strike = strike,
                park = park,
                badNies = badNies,
                lastCountInfo = if (parked) "DATA ERROR confirmado ($reason) — hasta 04:00 AM" else "Aviso DATA ERROR $newStrike/$limit ($reason)"
            )
        )
        return parked
    }

    suspend fun markNieDone(nie: String) {
        val n = nie.uppercase(Locale.ROOT).trim()
        if (n.isEmpty()) return
        val st = checkAndResetIfNewDay()
        if (n !in st.doneNies) {
            repo.saveDataState(st.copy(doneNies = st.doneNies + n))
        }
    }

    suspend fun resetDoneAndBadNies() {
        val st = checkAndResetIfNewDay()
        repo.saveDataState(st.copy(doneNies = emptyList(), badNies = emptyList(), lastCountInfo = "Lista de NIEs reiniciada"))
    }

    suspend fun switchToNextProfile(
        currentIdx: Int,
        reason: String,
        role: String = "",
        peerNie: String = ""
    ): Int? {
        val st = checkAndResetIfNewDay()
        val all = repo.profilesFlow.first()
        val cur = all.getOrNull(currentIdx) ?: return null
        val curNie = cur.nie.uppercase(Locale.ROOT).trim()
        val now = System.currentTimeMillis()
        val peer = peerNie.uppercase(Locale.ROOT).trim()
        val strictPeer = role == "M"
        val anyProv = role != "M"

        val sameA = mutableListOf<Int>()
        val sameB = mutableListOf<Int>()
        val otherA = mutableListOf<Int>()
        val otherB = mutableListOf<Int>()

        for (step in 1 until all.size) {
            val j = (currentIdx + step) % all.size
            val d = all[j]
            val n = d.nie.uppercase(Locale.ROOT).trim()
            if (n.isEmpty() || n == curNie || n in st.doneNies || n in st.badNies) continue
            val parkedUntil = st.park[j.toString()]
            if (parkedUntil != null && parkedUntil > now) continue
            val uses = st.uses[j.toString()] ?: 0
            if (uses >= DK_LIMIT) continue

            val isPeer = peer.isNotEmpty() && n == peer
            if (isPeer && strictPeer) continue

            val same = d.provinciaText.trim().equals(cur.provinciaText.trim(), ignoreCase = true) &&
                d.tramiteText.trim().equals(cur.tramiteText.trim(), ignoreCase = true)
            if (!same && (!anyProv || d.provinciaText.isBlank() || d.tramiteText.isBlank())) continue

            val target = when {
                same && !isPeer -> sameA
                same && isPeer -> sameB
                !same && !isPeer -> otherA
                else -> otherB
            }
            target.add(j)
        }

        val picked = sameA.firstOrNull() ?: sameB.firstOrNull() ?: otherA.firstOrNull() ?: otherB.firstOrNull()
        if (picked != null) {
            val nextProfile = all[picked]
            repo.setActiveGlobalIdx(picked)
            repo.setActivePerson(picked / SpainCatalog.SUB_PROFILES_PER_PERSON)
            notifier.notify(
                "switch",
                "🔁 Cambio de Perfil",
                "${cur.name.ifBlank { "P${currentIdx + 1}" }} → ${nextProfile.name.ifBlank { "P${picked + 1}" }} ($reason)",
                highPriority = true
            )
        } else {
            repo.setBotEnabled(false)
            notifier.notify(
                "no_more",
                "✅ Perfiles Completados",
                "No quedan más perfiles elegibles ($reason)",
                highPriority = true
            )
        }
        return picked
    }

    suspend fun buildHudSummaries(activeIdx: Int): List<DataProfileSummary> {
        val st = checkAndResetIfNewDay()
        val profiles = repo.profilesFlow.first()
        val now = System.currentTimeMillis()
        return profiles.mapNotNull { p ->
            if (p.nie.isBlank()) return@mapNotNull null
            val key = p.globalIndex.toString()
            val parked = st.park[key]?.takeIf { it > now }
            val uses = if (parked != null) DK_LIMIT else (st.uses[key] ?: 0)
            DataProfileSummary(
                globalIdx = p.globalIndex,
                name = p.name.ifBlank { "P${p.globalIndex + 1}" },
                nie = p.nie,
                uses = uses,
                pendingUntil = parked ?: if (uses >= DK_LIMIT) next4AmMillis() else null,
                active = p.globalIndex == activeIdx,
                prov = p.provinciaText,
                tram = p.tramiteText.take(28)
            )
        }
    }
}

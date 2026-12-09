package com.example.engine

import com.example.data.AppPreferencesRepository
import com.example.domain.model.RelayMarkLogEntry
import com.example.domain.model.RelayMarksState
import kotlinx.coroutines.flow.first
import kotlin.math.abs
import kotlin.math.min

class RelayMarksManager(private val repo: AppPreferencesRepository) {

    companion object {
        val RM_DEFAULT = listOf(1, 3, 6, 9, 12, 17, 19, 23, 28, 34, 38, 42, 46, 51, 55)
        const val RM_NEAR = 2
        const val RM_LOG_MAX = 40
    }

    private fun dist(a: Int, b: Int): Int {
        val d = abs(a - b) % 60
        return min(d, 60 - d)
    }

    suspend fun noteOpenSecond(sec: Int): RelayMarksState {
        val s = sec.coerceIn(0, 59)
        val cur = repo.relayMarksFlow.first()
        val had = s in cur.marks
        val kept = cur.marks.filter { it != s && dist(it, s) > RM_NEAR }.toMutableList()
        kept.add(s)
        val sorted = kept.distinct().sorted()
        val newLog = (cur.log + RelayMarkLogEntry(System.currentTimeMillis(), s, !had)).takeLast(RM_LOG_MAX)
        val updated = RelayMarksState(marks = sorted, log = newLog)
        repo.saveRelayMarks(updated)
        return updated
    }

    suspend fun resetToDefault(): RelayMarksState {
        val def = RelayMarksState(marks = RM_DEFAULT, log = emptyList())
        repo.saveRelayMarks(def)
        return def
    }
}

package ai.glimpse.companion.services

import android.content.Context
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

/**
 * Android does not say which voices are male, so you pick one in Settings.
 * The pitch is lowered a little to sound calmer and deeper.
 */
class TextToSpeechService(context: Context) : Speaker {
    private val main = Handler(Looper.getMainLooper())
    private var ready = false
    private var voiceName = ""
    private var rate = 1.0f
    private var onDone: (() -> Unit)? = null
    private var waiting: String? = null
    private lateinit var tts: TextToSpeech

    init {
        tts = TextToSpeech(context.applicationContext) { status ->
            ready = status == TextToSpeech.SUCCESS
            if (ready) {
                tts.setLanguage(Locale.US)
                tts.setPitch(0.85f)
                apply()
                waiting?.let { say(it) }
            } else {
                finish()
            }
            waiting = null
        }
        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(utteranceId: String?) {}
            override fun onDone(utteranceId: String?) { main.post { finish() } }
            @Deprecated("Required by Android")
            override fun onError(utteranceId: String?) { main.post { finish() } }
        })
    }

    private fun finish() {
        val callback = onDone
        onDone = null
        callback?.invoke()
    }

    private fun apply() {
        if (!ready) return
        tts.setSpeechRate(rate)
        tts.voices?.firstOrNull { it.name == voiceName }?.let { tts.setVoice(it) }
    }

    private fun say(text: String) {
        tts.speak(text.take(TextToSpeech.getMaxSpeechInputLength() - 1), TextToSpeech.QUEUE_FLUSH, null, "glimpse")
    }

    override fun speak(text: String, onDone: () -> Unit) {
        this.onDone = onDone
        if (ready) say(text) else waiting = text
    }

    override fun stop() {
        onDone = null
        waiting = null
        tts.stop()
    }

    override fun voices(): List<String> =
        if (!ready) emptyList()
        else tts.voices.orEmpty().filter { it.locale.language == "en" }.map { it.name }.sorted()

    override fun configure(voiceName: String, rate: Float) {
        this.voiceName = voiceName
        this.rate = rate.coerceIn(0.5f, 1.5f)
        apply()
    }

    override fun release() {
        stop()
        tts.shutdown()
    }
}

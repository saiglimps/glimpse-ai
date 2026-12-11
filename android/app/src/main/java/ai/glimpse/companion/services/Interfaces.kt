package ai.glimpse.companion.services

import ai.glimpse.companion.actions.ActionResult

/** Each module sits behind an interface so it can be replaced on its own. */

interface VoiceRecognizer {
    fun listen(onText: (String) -> Unit, onProblem: (String) -> Unit)
    fun stop()
    fun release()
}

interface Speaker {
    fun speak(text: String, onDone: () -> Unit)
    fun stop()
    fun voices(): List<String>
    fun configure(voiceName: String, rate: Float)
    fun release()
}

interface AppLauncher {
    fun open(name: String): ActionResult
}

interface BrowserIntegration {
    fun open(url: String): ActionResult
    fun search(query: String): ActionResult
}

interface ScreenController {
    fun capture(done: (ActionResult) -> Unit)
    fun stop(): ActionResult
    fun forget(): ActionResult
}

interface WakeWordDetector {
    val available: Boolean
    fun start()
    fun stop()
}

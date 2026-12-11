package ai.glimpse.companion.services

/**
 * Placeholder. Saying "Glimpse" does NOT wake the app yet.
 * The next milestone needs a small on-device model trained for the word, running in a
 * microphone foreground service that you switch on while the app is open.
 */
class WakeWordService : WakeWordDetector {
    override val available = false
    override fun start() {}
    override fun stop() {}
}

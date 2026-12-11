package ai.glimpse.companion.actions

import java.net.URI

/** The only things Glimpse can ask the phone to do. No free-form code is ever executed. */
sealed class GlimpseAction {
    data class OpenApp(val name: String) : GlimpseAction()
    data class OpenUrl(val url: String) : GlimpseAction()
    data class SearchWeb(val query: String) : GlimpseAction()
    data class StartResearch(val topic: String) : GlimpseAction()
    object CaptureScreen : GlimpseAction()
    object StopScreen : GlimpseAction()
    object ForgetScreen : GlimpseAction()
}

/** USER = you typed or said it. MODEL = an AI suggested it. */
enum class ActionSource { USER, MODEL }

object ActionValidator {

    /** Returns null for anything unknown or malformed. */
    fun parse(type: String, argument: String): GlimpseAction? {
        val text = argument.trim()
        return when (type) {
            "OPEN_APP" -> if (text.length in 1..60) GlimpseAction.OpenApp(text) else null
            "OPEN_URL" -> normalizeUrl(text)?.let { GlimpseAction.OpenUrl(it) }
            "SEARCH_WEB" -> if (text.length in 1..300) GlimpseAction.SearchWeb(text) else null
            "START_RESEARCH" -> if (text.length in 1..300) GlimpseAction.StartResearch(text) else null
            "CAPTURE_SCREEN" -> GlimpseAction.CaptureScreen
            "STOP_SCREEN" -> GlimpseAction.StopScreen
            "FORGET_SCREEN" -> GlimpseAction.ForgetScreen
            else -> null
        }
    }

    /** Only ordinary web addresses. No file:, javascript:, intent: or hidden logins. */
    fun normalizeUrl(raw: String): String? {
        if (raw.isBlank() || raw.length > 2000 || raw.any { it.isWhitespace() }) return null
        val withScheme = if (Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:").containsMatchIn(raw)) raw else "https://$raw"
        val uri = try { URI(withScheme) } catch (e: Exception) { return null }
        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "https" && scheme != "http") return null
        val host = uri.host ?: return null
        if (!host.contains('.') || uri.userInfo != null) return null
        return withScheme
    }

    /** Anything an AI suggests needs your tap first, because web pages and screenshots can try to trick it. */
    fun needsConfirmation(action: GlimpseAction, source: ActionSource): Boolean =
        source == ActionSource.MODEL &&
            action !is GlimpseAction.StopScreen && action !is GlimpseAction.ForgetScreen

    /** A Core address must be encrypted unless it is on this phone. */
    fun isSafeCoreUrl(raw: String): Boolean {
        val uri = try { URI(raw.trim()) } catch (e: Exception) { return false }
        val host = uri.host ?: return false
        if (uri.userInfo != null) return false
        return uri.scheme == "https" || (uri.scheme == "http" && (host == "127.0.0.1" || host == "localhost"))
    }
}

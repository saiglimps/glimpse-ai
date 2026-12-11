package ai.glimpse.companion

import ai.glimpse.companion.actions.ActionSource
import ai.glimpse.companion.actions.ActionValidator
import ai.glimpse.companion.actions.GlimpseActionRouter
import ai.glimpse.companion.core.CoreClient
import ai.glimpse.companion.services.AndroidPermissionManager
import ai.glimpse.companion.services.ScreenSession
import ai.glimpse.companion.services.Speaker
import ai.glimpse.companion.services.VoiceRecognizer
import android.Manifest
import android.content.Context
import android.net.Uri
import android.util.Base64
import android.webkit.WebView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject

class WebBridge(
    context: Context,
    private val router: GlimpseActionRouter,
    private val core: CoreClient,
    private val voice: VoiceRecognizer,
    private val speaker: Speaker,
    private val permissions: AndroidPermissionManager,
    private val confirm: (String, (Boolean) -> Unit) -> Unit,
) : WebViewCompat.WebMessageListener {

    private val prefs = context.getSharedPreferences("glimpse", Context.MODE_PRIVATE)
    private var page: JavaScriptReplyProxy? = null

    init {
        speaker.configure(prefs.getString("voice", "") ?: "", prefs.getFloat("rate", 1f))
    }

    override fun onPostMessage(
        view: WebView, message: WebMessageCompat, sourceOrigin: Uri,
        isMainFrame: Boolean, replyProxy: JavaScriptReplyProxy,
    ) {
        if (!isMainFrame) return
        page = replyProxy
        val m = try { JSONObject(message.data ?: return) } catch (e: Exception) { return }
        val id = m.optInt("id")
        when (m.optString("kind")) {
            "hello" -> {
                answer(id, settings())
                deliverShot()
            }
            "action" -> runAction(id, m)
            "listen" -> permissions.ensure(Manifest.permission.RECORD_AUDIO) { granted ->
                if (!granted) {
                    answer(id, result(false, "I need microphone permission to hear you."))
                } else {
                    speaker.stop() // lets you interrupt a reply
                    voice.listen(
                        onText = { answer(id, result(true, it)) },
                        onProblem = { answer(id, result(false, it)) },
                    )
                }
            }
            "speak" -> speaker.speak(m.optString("text")) { answer(id, result(true, "")) }
            "silence" -> {
                voice.stop()
                speaker.stop()
                answer(id, result(true, ""))
            }
            "settings.get" -> answer(id, settings())
            "settings.set" -> {
                val rate = m.optDouble("rate", 1.0).toFloat()
                val name = m.optString("voice")
                prefs.edit().putString("voice", name).putFloat("rate", rate).apply()
                speaker.configure(name, rate)
                val okUrl = core.configure(m.optString("coreUrl"), m.optString("coreToken"))
                answer(id, settings().put("ok", okUrl))
            }
            "core.test" -> core.health { json, problem ->
                answer(id, json?.put("ok", true) ?: result(false, problem))
            }
            "chat" -> chat(id, m)
        }
    }

    private fun runAction(id: Int, m: JSONObject) {
        val action = ActionValidator.parse(m.optString("type"), m.optString("argument"))
            ?: return answer(id, result(false, "That isn't an action I'm allowed to run."))
        val source = if (m.optString("source") == "user") ActionSource.USER else ActionSource.MODEL
        router.execute(action, source) { answer(id, result(it.ok, it.message)) }
    }

    private fun chat(id: Int, m: JSONObject) {
        val body = JSONObject()
            .put("text", m.optString("text"))
            .put("name", m.optString("name"))
            .put("history", m.optJSONArray("history") ?: JSONArray())
            .put("memories", m.optJSONArray("memories") ?: JSONArray())

        fun send() = core.chat(body) { json, problem ->
            answer(id, json?.put("ok", true) ?: result(false, problem))
        }

        val shot = ScreenSession.current()
        if (!m.optBoolean("useScreen")) return send()
        if (shot == null) return answer(id, result(false, "I no longer have that screenshot. Say \"see this\" again."))

        fun attach() {
            body.put("screen_text", shot.text)
            body.put("image", Base64.encodeToString(shot.jpeg, Base64.NO_WRAP))
            send()
        }
        if (shot.approvedForCore) return attach()
        confirm("Send this screenshot to your Core (${core.url}) and the AI model it uses?") { yes ->
            if (yes) {
                shot.approvedForCore = true
                attach()
            } else {
                answer(id, result(false, "Understood. The screenshot stayed on your phone."))
            }
        }
    }

    /** Hands a new screenshot's readable text to the chat screen. */
    fun deliverShot() {
        val shot = ScreenSession.current() ?: return
        if (shot.delivered) return
        val proxy = page ?: return
        shot.delivered = true
        proxy.postMessage(JSONObject().put("event", "screen").put("text", shot.text).toString())
    }

    private fun settings() = JSONObject()
        .put("ok", true)
        .put("coreUrl", core.url)
        .put("hasToken", core.hasToken)
        .put("voice", prefs.getString("voice", ""))
        .put("rate", prefs.getFloat("rate", 1f).toDouble())
        .put("voices", JSONArray(speaker.voices()))

    private fun result(ok: Boolean, text: String) = JSONObject().put("ok", ok).put("text", text)

    private fun answer(id: Int, json: JSONObject) {
        page?.postMessage(json.put("id", id).toString())
    }
}

package ai.glimpse.companion.core

import ai.glimpse.companion.actions.ActionValidator
import android.content.Context
import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Talks to Glimpse AI Core. The token stays in the app's private storage, never in the web screens. */
class CoreClient(context: Context) {
    private val prefs = context.getSharedPreferences("glimpse", Context.MODE_PRIVATE)
    private val worker = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())

    val url: String get() = prefs.getString("coreUrl", "") ?: ""
    val hasToken: Boolean get() = !prefs.getString("coreToken", "").isNullOrEmpty()
    val configured: Boolean get() = url.isNotEmpty() && hasToken

    /** A blank token keeps the saved one, unless the address changed. */
    fun configure(newUrl: String, token: String): Boolean {
        val clean = newUrl.trim().trimEnd('/')
        if (clean.isNotEmpty() && !ActionValidator.isSafeCoreUrl(clean)) return false
        val edit = prefs.edit()
        if (token.isNotBlank()) edit.putString("coreToken", token.trim())
        else if (clean != url) edit.remove("coreToken")
        edit.putString("coreUrl", clean).apply()
        return true
    }

    fun health(done: (JSONObject?, String) -> Unit) = request("/health", null, done)

    fun chat(body: JSONObject, done: (JSONObject?, String) -> Unit) = request("/chat", body, done)

    private fun request(path: String, body: JSONObject?, done: (JSONObject?, String) -> Unit) {
        if (!configured) return done(null, "No Core is set up. Add its address and token in Settings.")
        val address = url + path
        val token = prefs.getString("coreToken", "") ?: ""
        worker.execute {
            var result: JSONObject? = null
            var problem = ""
            try {
                val c = URL(address).openConnection() as HttpURLConnection
                try {
                    c.instanceFollowRedirects = false
                    c.connectTimeout = 8000
                    c.readTimeout = 90000
                    c.setRequestProperty("Authorization", "Bearer $token")
                    if (body != null) {
                        c.requestMethod = "POST"
                        c.doOutput = true
                        c.setRequestProperty("Content-Type", "application/json")
                        c.outputStream.use { it.write(body.toString().toByteArray()) }
                    }
                    when (val code = c.responseCode) {
                        200 -> result = JSONObject(c.inputStream.bufferedReader().use { it.readText() })
                        401 -> problem = "The Core rejected the token."
                        429 -> problem = "Too many requests. Wait a minute."
                        else -> problem = "The Core answered with error $code."
                    }
                } finally {
                    c.disconnect()
                }
            } catch (e: Exception) {
                problem = "I can't reach the Core. Check that it is running and your connection is on."
            }
            main.post { done(result, problem) }
        }
    }
}

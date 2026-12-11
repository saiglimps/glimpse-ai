package ai.glimpse.companion

import ai.glimpse.companion.actions.ActionResult
import ai.glimpse.companion.actions.GlimpseActionRouter
import ai.glimpse.companion.core.CoreClient
import ai.glimpse.companion.services.*
import android.Manifest
import android.annotation.SuppressLint
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature

private class Question(val text: String, val answer: (Boolean) -> Unit)

class MainActivity : ComponentActivity(), ScreenController {
    private val permissions = AndroidPermissionManager(this)
    private var question by mutableStateOf<Question?>(null)
    private var sharing by mutableStateOf(false)
    private var captureDone: ((ActionResult) -> Unit)? = null

    private lateinit var web: WebView
    private lateinit var voice: VoiceRecognizer
    private lateinit var speaker: Speaker
    private lateinit var bridge: WebBridge

    private val consent = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val done = captureDone
        captureDone = null
        if (result.resultCode == RESULT_OK && data != null) {
            ScreenCaptureService.start(this, result.resultCode, data)
            done?.invoke(ActionResult(true, "Screen sharing is on. Switch to what you want me to see. I'll look in 5 seconds."))
        } else {
            done?.invoke(ActionResult(false, "Screen sharing was not allowed, so I haven't seen anything."))
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        voice = VoiceRecognitionService(this)
        speaker = TextToSpeechService(this)
        val ask: (String, (Boolean) -> Unit) -> Unit = { text, answer ->
            question?.answer?.invoke(false)
            question = Question(text, answer)
        }
        val router = GlimpseActionRouter(AppLauncherService(this), BrowserIntegrationService(this), this, ask)
        bridge = WebBridge(this, router, CoreClient(this), voice, speaker, permissions, ask)
        web = buildWebView()
        enableEdgeToEdge(SystemBarStyle.dark(0), SystemBarStyle.dark(0))

        ScreenSession.onChange = { sharing = ScreenSession.sharing }
        ScreenSession.onShot = { bridge.deliverShot() }
        sharing = ScreenSession.sharing

        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = Color(0xFFA45CFF), surface = Color(0xFF140A26))) {
                Column(Modifier.fillMaxSize().background(Color(0xFF07030F)).safeDrawingPadding()) {
                    if (sharing) {
                        Row(
                            Modifier.fillMaxWidth().background(Color(0xFF5A0F2E)).padding(horizontal = 16.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text("Screen sharing is on", Modifier.weight(1f), color = Color.White)
                            TextButton(onClick = { stop() }) { Text("Stop sharing", color = Color.White) }
                        }
                    }
                    AndroidView(factory = { web }, modifier = Modifier.fillMaxWidth().weight(1f))
                }
                question?.let { q ->
                    fun reply(yes: Boolean) {
                        question = null
                        q.answer(yes)
                    }
                    AlertDialog(
                        onDismissRequest = { reply(false) },
                        title = { Text("Your approval") },
                        text = { Text(q.text) },
                        confirmButton = { TextButton(onClick = { reply(true) }) { Text("Allow") } },
                        dismissButton = { TextButton(onClick = { reply(false) }) { Text("Don't allow") } },
                    )
                }
                BackHandler { if (web.canGoBack()) web.goBack() else moveTaskToBack(true) }
            }
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun buildWebView(): WebView {
        val view = WebView(this)
        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()
        view.settings.javaScriptEnabled = true
        view.settings.domStorageEnabled = true
        view.settings.allowFileAccess = false
        view.settings.allowContentAccess = false
        view.setBackgroundColor(0xFF07030F.toInt())
        view.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(v: WebView, request: WebResourceRequest): WebResourceResponse? =
                assets.shouldInterceptRequest(request.url)

            // The app window shows only Glimpse's own screens. Other links open in your browser.
            override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                BrowserIntegrationService(this@MainActivity).open(request.url.toString())
                return true
            }
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(view, "GlimpseNative", setOf("https://$HOST"), bridge)
        }
        view.loadUrl("https://$HOST/assets/web/index.html")
        return view
    }

    override fun capture(done: (ActionResult) -> Unit) {
        if (ScreenSession.sharing) {
            ScreenCaptureService.captureAfter(this, 5000)
            done(ActionResult(true, "Switch to what you want me to see. I'll look in 5 seconds."))
            return
        }
        val askForSharing = {
            captureDone = done
            consent.launch(getSystemService(MediaProjectionManager::class.java).createScreenCaptureIntent())
        }
        // The notification holds the "Look now" and "Stop sharing" buttons.
        if (Build.VERSION.SDK_INT >= 33) permissions.ensure(Manifest.permission.POST_NOTIFICATIONS) { askForSharing() }
        else askForSharing()
    }

    override fun stop(): ActionResult {
        ScreenCaptureService.stop(this)
        return ActionResult(true, "Screen sharing is off.")
    }

    override fun forget(): ActionResult {
        ScreenSession.clear()
        return ActionResult(true, "I've forgotten the screenshot.")
    }

    override fun onStop() {
        voice.stop() // no listening while you are elsewhere
        super.onStop()
    }

    override fun onDestroy() {
        ScreenSession.onChange = null
        ScreenSession.onShot = null
        voice.release()
        speaker.release()
        web.destroy()
        super.onDestroy()
    }

    private companion object {
        const val HOST = "appassets.androidplatform.net"
    }
}

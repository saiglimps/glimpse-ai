package ai.glimpse.companion.services

import android.app.Activity
import android.os.Bundle

/** Opening this closes the notification shade, so the picture shows the app underneath. */
class CaptureNowActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (ScreenSession.sharing) ScreenCaptureService.captureAfter(this, 1200)
        finish()
    }
}

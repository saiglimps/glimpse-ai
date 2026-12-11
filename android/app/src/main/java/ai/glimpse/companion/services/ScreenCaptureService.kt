package ai.glimpse.companion.services

import android.app.NotificationManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Runs only after you accept Android's screen-sharing dialog, and shows a notification the
 * whole time. Stops on its own after two idle minutes.
 */
class ScreenCaptureService : Service() {
    private val handler = Handler(Looper.getMainLooper())
    private var projection: MediaProjection? = null
    private var display: VirtualDisplay? = null
    private var reader: ImageReader? = null
    private var latest: Image? = null
    private val idleStop = Runnable { stopSelf() }
    private val takePicture = Runnable { picture() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> begin(intent)
            ACTION_CAPTURE -> if (projection != null) schedule(intent.getLongExtra(EXTRA_DELAY, 0)) else stopSelf()
            else -> stopSelf()
        }
        return START_NOT_STICKY
    }

    private fun begin(intent: Intent) {
        if (projection != null) return schedule(FIRST_DELAY)
        try {
            val type = if (Build.VERSION.SDK_INT >= 29) ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION else 0
            ServiceCompat.startForeground(
                this, NotificationService.SCREEN_ID,
                NotificationService.screenSharing(this, "Switch to what you want me to see. Looking in 5 seconds."), type
            )

            @Suppress("DEPRECATION")
            val data = intent.getParcelableExtra<Intent>(EXTRA_DATA) ?: return stopSelf()
            val manager = getSystemService(MediaProjectionManager::class.java)
            val p = manager.getMediaProjection(intent.getIntExtra(EXTRA_CODE, 0), data) ?: return stopSelf()
            projection = p
            p.registerCallback(object : MediaProjection.Callback() {
                override fun onStop() { stopSelf() }
            }, handler)

            val metrics = resources.displayMetrics
            val scale = minOf(1f, 1600f / maxOf(metrics.widthPixels, metrics.heightPixels))
            val width = (metrics.widthPixels * scale).toInt()
            val height = (metrics.heightPixels * scale).toInt()
            val r = ImageReader.newInstance(width, height, PixelFormat.RGBA_8888, 3)
            reader = r
            r.setOnImageAvailableListener({ source ->
                val next = source.acquireLatestImage() ?: return@setOnImageAvailableListener
                latest?.close()
                latest = next
            }, handler)
            display = p.createVirtualDisplay(
                "glimpse", width, height, metrics.densityDpi,
                DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, r.surface, null, handler
            )
            ScreenSession.sharing = true
            schedule(FIRST_DELAY)
        } catch (e: Exception) {
            stopSelf()
        }
    }

    private fun schedule(delay: Long) {
        handler.removeCallbacks(takePicture)
        handler.removeCallbacks(idleStop)
        handler.postDelayed(takePicture, delay)
        handler.postDelayed(idleStop, delay + IDLE_LIMIT)
    }

    private fun picture() {
        val image = latest ?: return notify("I couldn't get a picture. Tap Look now to try again.")
        val plane = image.planes[0]
        val rowWidth = plane.rowStride / plane.pixelStride
        plane.buffer.rewind()
        val padded = Bitmap.createBitmap(rowWidth, image.height, Bitmap.Config.ARGB_8888)
        padded.copyPixelsFromBuffer(plane.buffer)
        ScreenSession.accept(Bitmap.createBitmap(padded, 0, 0, image.width, image.height))
        notify("Got it. Return to Glimpse, or tap Look now for another.")
    }

    private fun notify(text: String) {
        getSystemService(NotificationManager::class.java)
            .notify(NotificationService.SCREEN_ID, NotificationService.screenSharing(this, text))
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        display?.release()
        reader?.close()
        latest = null
        val p = projection
        projection = null
        p?.stop()
        ScreenSession.sharing = false
        super.onDestroy()
    }

    companion object {
        const val ACTION_START = "ai.glimpse.screen.START"
        const val ACTION_CAPTURE = "ai.glimpse.screen.CAPTURE"
        const val ACTION_STOP = "ai.glimpse.screen.STOP"
        private const val EXTRA_CODE = "code"
        private const val EXTRA_DATA = "data"
        private const val EXTRA_DELAY = "delay"
        private const val FIRST_DELAY = 5000L
        private const val IDLE_LIMIT = 120_000L

        fun start(context: Context, resultCode: Int, data: Intent) {
            ContextCompat.startForegroundService(
                context,
                Intent(context, ScreenCaptureService::class.java).setAction(ACTION_START)
                    .putExtra(EXTRA_CODE, resultCode).putExtra(EXTRA_DATA, data)
            )
        }

        fun captureAfter(context: Context, delay: Long) {
            context.startService(
                Intent(context, ScreenCaptureService::class.java).setAction(ACTION_CAPTURE).putExtra(EXTRA_DELAY, delay)
            )
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, ScreenCaptureService::class.java))
        }
    }
}

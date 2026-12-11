package ai.glimpse.companion.services

import android.graphics.Bitmap
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import java.io.ByteArrayOutputStream

/** The latest screenshot, held in memory only. Nothing is written to storage. */
object ScreenSession {
    class Shot(val jpeg: ByteArray, val text: String, val takenAt: Long) {
        var approvedForCore = false
        var delivered = false
    }

    private const val KEEP_MS = 10 * 60 * 1000L

    var sharing = false
        set(value) {
            field = value
            onChange?.invoke()
        }
    var onChange: (() -> Unit)? = null
    var onShot: (() -> Unit)? = null
    private var shot: Shot? = null
    private var generation = 0

    fun current(): Shot? {
        if (shot != null && System.currentTimeMillis() - shot!!.takenAt > KEEP_MS) shot = null
        return shot
    }

    fun clear() {
        generation++
        shot = null
    }

    fun accept(bitmap: Bitmap) {
        val mine = ++generation
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.JPEG, 80, out)
        val jpeg = out.toByteArray()
        TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
            .process(InputImage.fromBitmap(bitmap, 0))
            .addOnCompleteListener { task ->
                if (mine != generation) return@addOnCompleteListener // forgotten or replaced meanwhile
                val text = if (task.isSuccessful) task.result.text else ""
                shot = Shot(jpeg, text.take(6000), System.currentTimeMillis())
                onShot?.invoke()
            }
    }
}

package ai.glimpse.companion.services

import android.content.pm.PackageManager
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat

/** Asks for one permission at a time, only when a feature needs it. */
class AndroidPermissionManager(private val activity: ComponentActivity) {
    private var pending: ((Boolean) -> Unit)? = null
    private val launcher =
        activity.registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            val callback = pending
            pending = null
            callback?.invoke(granted)
        }

    fun ensure(permission: String, done: (Boolean) -> Unit) {
        if (ContextCompat.checkSelfPermission(activity, permission) == PackageManager.PERMISSION_GRANTED) {
            done(true)
        } else if (pending != null) {
            done(false)
        } else {
            pending = done
            launcher.launch(permission)
        }
    }
}

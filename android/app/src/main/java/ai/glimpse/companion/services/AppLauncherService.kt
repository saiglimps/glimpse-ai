package ai.glimpse.companion.services

import ai.glimpse.companion.actions.ActionResult
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.provider.Settings

class AppLauncherService(private val context: Context) : AppLauncher {

    override fun open(name: String): ActionResult {
        val wanted = simplify(name)
        if (wanted == "settings") return start(Intent(Settings.ACTION_SETTINGS), "Settings")
        if (wanted == "gallery" || wanted == "photos") {
            val gallery = start(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_GALLERY), "your gallery")
            if (gallery.ok) return gallery
        }

        val pm = context.packageManager
        val query = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val apps = pm.queryIntentActivities(query, 0).map { it.loadLabel(pm).toString() to it.activityInfo.packageName }
        val exact = apps.filter { simplify(it.first) == wanted }
        val close = exact.ifEmpty {
            if (wanted.length < 3) emptyList() else apps.filter { simplify(it.first).contains(wanted) }
        }.distinctBy { it.second }

        if (close.isEmpty()) return ActionResult(false, "I couldn't find an app called \"$name\" on this phone.")
        if (close.size > 1 && exact.isEmpty()) {
            return ActionResult(false, "Which one: " + close.take(5).joinToString(", ") { it.first } + "?")
        }
        val (label, pkg) = close.first()
        val launch = pm.getLaunchIntentForPackage(pkg) ?: return ActionResult(false, "$label can't be opened.")
        return start(launch, label)
    }

    private fun simplify(s: String) = s.lowercase().filter { it.isLetterOrDigit() }

    private fun start(intent: Intent, label: String): ActionResult = try {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        ActionResult(true, "Opened $label.")
    } catch (e: ActivityNotFoundException) {
        ActionResult(false, "This phone has nothing that can open $label.")
    } catch (e: SecurityException) {
        ActionResult(false, "Android didn't allow me to open $label.")
    }
}

package ai.glimpse.companion.services

import ai.glimpse.companion.actions.ActionResult
import ai.glimpse.companion.actions.ActionValidator
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri

class BrowserIntegrationService(private val context: Context) : BrowserIntegration {

    override fun open(url: String): ActionResult {
        val safe = ActionValidator.normalizeUrl(url) ?: return ActionResult(false, "That isn't a web address I can safely open.")
        return try {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(safe)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            ActionResult(true, "Opened $safe")
        } catch (e: ActivityNotFoundException) {
            ActionResult(false, "No browser is available to open that link.")
        }
    }

    override fun search(query: String): ActionResult {
        val result = open("https://www.google.com/search?q=" + Uri.encode(query))
        return if (result.ok) ActionResult(true, "Opened a web search for \"$query\".") else result
    }
}

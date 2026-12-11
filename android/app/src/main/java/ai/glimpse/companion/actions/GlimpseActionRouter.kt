package ai.glimpse.companion.actions

import ai.glimpse.companion.services.AppLauncher
import ai.glimpse.companion.services.BrowserIntegration
import ai.glimpse.companion.services.ScreenController

data class ActionResult(val ok: Boolean, val message: String)

/** Checks an action, asks you when needed, runs it, and reports what really happened. */
class GlimpseActionRouter(
    private val apps: AppLauncher,
    private val browser: BrowserIntegration,
    private val screen: ScreenController,
    private val confirm: (question: String, answer: (Boolean) -> Unit) -> Unit,
) {
    fun execute(action: GlimpseAction, source: ActionSource, done: (ActionResult) -> Unit) {
        if (!ActionValidator.needsConfirmation(action, source)) return run(action, done)
        confirm("Glimpse wants to ${describe(action)}. Allow this?") { yes ->
            if (yes) run(action, done) else done(ActionResult(false, "You said no, so I didn't do it."))
        }
    }

    private fun run(action: GlimpseAction, done: (ActionResult) -> Unit) {
        when (action) {
            is GlimpseAction.OpenApp -> done(apps.open(action.name))
            is GlimpseAction.OpenUrl -> done(browser.open(action.url))
            is GlimpseAction.SearchWeb -> done(browser.search(action.query))
            is GlimpseAction.StartResearch -> done(
                ActionResult(false, "I can't research on my own yet. Say \"search for ${action.topic}\" and I'll open the results.")
            )
            GlimpseAction.CaptureScreen -> screen.capture(done)
            GlimpseAction.StopScreen -> done(screen.stop())
            GlimpseAction.ForgetScreen -> done(screen.forget())
        }
    }

    private fun describe(action: GlimpseAction) = when (action) {
        is GlimpseAction.OpenApp -> "open the app \"${action.name}\""
        is GlimpseAction.OpenUrl -> "open ${action.url}"
        is GlimpseAction.SearchWeb -> "search the web for \"${action.query}\""
        is GlimpseAction.StartResearch -> "research \"${action.topic}\""
        GlimpseAction.CaptureScreen -> "look at your screen"
        GlimpseAction.StopScreen -> "stop screen sharing"
        GlimpseAction.ForgetScreen -> "forget the screenshot"
    }
}

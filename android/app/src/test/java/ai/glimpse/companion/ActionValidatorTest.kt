package ai.glimpse.companion

import ai.glimpse.companion.actions.ActionSource
import ai.glimpse.companion.actions.ActionValidator
import ai.glimpse.companion.actions.GlimpseAction
import org.junit.Assert.*
import org.junit.Test

class ActionValidatorTest {
    @Test fun acceptsOrdinaryAddresses() {
        assertEquals("https://youtube.com", ActionValidator.normalizeUrl("youtube.com"))
        assertEquals("http://example.org/a?b=1", ActionValidator.normalizeUrl("http://example.org/a?b=1"))
    }

    @Test fun rejectsDangerousAddresses() {
        listOf(
            "javascript:alert(1)", "file:///sdcard/x", "intent://scan/#Intent;end", "content://x",
            "https://user:pw@evil.com", "https://nodot", "two words.com", ""
        ).forEach { assertNull(it, ActionValidator.normalizeUrl(it)) }
    }

    @Test fun rejectsUnknownActions() {
        assertNull(ActionValidator.parse("RUN_CODE", "rm -rf"))
        assertNull(ActionValidator.parse("OPEN_APP", ""))
    }

    @Test fun aiSuggestionsNeedApproval() {
        val open = GlimpseAction.OpenApp("YouTube")
        assertTrue(ActionValidator.needsConfirmation(open, ActionSource.MODEL))
        assertFalse(ActionValidator.needsConfirmation(open, ActionSource.USER))
    }

    @Test fun coreMustBeEncryptedUnlessOnThisPhone() {
        assertTrue(ActionValidator.isSafeCoreUrl("http://127.0.0.1:8765"))
        assertTrue(ActionValidator.isSafeCoreUrl("https://core.example.com"))
        assertFalse(ActionValidator.isSafeCoreUrl("http://core.example.com"))
        assertFalse(ActionValidator.isSafeCoreUrl("http://127.0.0.1.evil.com"))
    }
}

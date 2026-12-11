package kw.edu.wijahaos.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class WijahaLiveLogicTest {

    private static WijahaLiveLogic.Run run(int position, int total, boolean arabic) {
        return new WijahaLiveLogic.Run("run_1", position, total, 1L, arabic, "title");
    }

    @Test
    public void theStepIsClampedAndWorded() {
        assertEquals("الموقف 3 من 7", WijahaLiveLogic.step(run(3, 7, true)));
        assertEquals("Situation 7 of 7", WijahaLiveLogic.step(run(99, 7, false)));
        assertEquals("Situation 1 of 1", WijahaLiveLogic.step(run(0, 0, false)));
    }

    @Test
    public void staleOrFinishedNeverLooksLive() {
        assertEquals("محاكاة جارية", WijahaLiveLogic.label(run(1, 2, true), false, false));
        assertEquals("Simulation paused", WijahaLiveLogic.label(run(1, 2, false), false, true));
        assertEquals("Simulation complete", WijahaLiveLogic.label(run(1, 2, false), true, true));
        assertFalse(WijahaLiveLogic.stale(WijahaLiveLogic.STALE_AFTER_MS - 1));
        assertTrue(WijahaLiveLogic.stale(WijahaLiveLogic.STALE_AFTER_MS));
        assertTrue(WijahaLiveLogic.TIMEOUT_AFTER_MS > WijahaLiveLogic.STALE_AFTER_MS);
    }

    @Test
    public void noScoreAppearsAnywhere() {
        assertFalse(WijahaLiveLogic.ready(true).contains("%"));
        assertFalse(WijahaLiveLogic.ready(false).matches(".*\\d.*"));
    }

    @Test
    public void theLinkGoesToTheReportOnlyForASafeId() {
        assertEquals("/practice/report/run_1", WijahaLiveLogic.path(run(1, 2, true), true));
        assertEquals("/practice", WijahaLiveLogic.path(run(1, 2, true), false));
        WijahaLiveLogic.Run bad = new WijahaLiveLogic.Run("../x", 1, 2, 1L, true, "");
        assertEquals("/practice", WijahaLiveLogic.path(bad, true));
        assertFalse(WijahaLiveLogic.safeId(""));
        assertFalse(WijahaLiveLogic.safeId("a/b"));
        assertFalse(WijahaLiveLogic.safeId("a".repeat(65)));
        assertTrue(WijahaLiveLogic.safeId("Run-1_x"));
    }

    @Test
    public void hideCoversOneRunOnly() {
        assertTrue(WijahaLiveLogic.hidden("run_1", "run_1"));
        assertFalse(WijahaLiveLogic.hidden("run_2", "run_1"));
        assertFalse(WijahaLiveLogic.hidden("", ""));
        assertFalse(WijahaLiveLogic.hidden(null, "run_1"));
    }
}

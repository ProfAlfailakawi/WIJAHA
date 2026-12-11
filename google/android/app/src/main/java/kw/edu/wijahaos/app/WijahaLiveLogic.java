package kw.edu.wijahaos.app;

/**
 * Pure decisions for the simulation's ongoing notification (Android's counterpart of the iPhone Live Activity).
 * No Android types, so the unit tests run it. It carries the step, the number of steps and the start time only: never
 * an answer, a score or the overall result («report ready» is all it says at the end).
 */
final class WijahaLiveLogic {

    private WijahaLiveLogic() {}

    /** Same limits as the iPhone card (WijahaLiveRules): a run left alone goes quiet, then goes. */
    static final long STALE_AFTER_MS = 30L * 60 * 1000;
    /** The notification removes itself after this long without a step (the iPhone server ends its card at 45 minutes). */
    static final long TIMEOUT_AFTER_MS = 45L * 60 * 1000;
    static final long FINISHED_STAYS_MS = 10L * 60 * 1000;

    /** One reading of the run, as the page reports it. */
    static final class Run {
        final String runId;
        final int position, total;
        final long startedAtMs;
        final boolean arabic;
        final String title;

        Run(String runId, int position, int total, long startedAtMs, boolean arabic, String title) {
            this.runId = runId == null ? "" : runId;
            this.total = Math.max(1, total);
            this.position = Math.min(Math.max(1, position), this.total);
            this.startedAtMs = startedAtMs;
            this.arabic = arabic;
            this.title = title == null ? "" : title;
        }
    }

    /** A server id: letters, digits, «-» and «_», at most 64 (the page's own ids). Anything else never becomes a link. */
    static boolean safeId(String id) {
        if (id == null || id.isEmpty() || id.length() > 64) return false;
        for (int i = 0; i < id.length(); i++) {
            char c = id.charAt(i);
            boolean ok = (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_';
            if (!ok) return false;
        }
        return true;
    }

    static String label(Run run, boolean finished, boolean stale) {
        if (finished) return run.arabic ? "اكتملت المحاكاة" : "Simulation complete";
        if (stale) return run.arabic ? "المحاكاة متوقفة" : "Simulation paused";
        return run.arabic ? "محاكاة جارية" : "Simulation in progress";
    }

    static String step(Run run) {
        return run.arabic ? "الموقف " + run.position + " من " + run.total : "Situation " + run.position + " of " + run.total;
    }

    static String ready(boolean arabic) { return arabic ? "تقرير الأداء جاهز" : "Your report is ready"; }

    static String hide(boolean arabic) { return arabic ? "إخفاء" : "Hide"; }

    static String open(boolean arabic) { return arabic ? "افتح" : "Open"; }

    static String report(boolean arabic) { return arabic ? "شاهد التقرير" : "View report"; }

    /** Whether a reading that has not changed for `idleMs` is stale. */
    static boolean stale(long idleMs) { return idleMs >= STALE_AFTER_MS; }

    /** The page the notification opens: the practice list while it runs, the run's report once it is over. */
    static String path(Run run, boolean finished) {
        return finished && safeId(run.runId) ? "/practice/report/" + run.runId : "/practice";
    }

    /** «إخفاء» covers one run only: the next run shows again. */
    static boolean hidden(String runId, String hiddenId) {
        return runId != null && !runId.isEmpty() && runId.equals(hiddenId);
    }
}

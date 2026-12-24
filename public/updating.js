/* The words and the waiting of /updating.html. A file of its own: the site's Content-Security-Policy refuses inline scripts. */
(function () {
  var HEALTH = "/api/config"; // a light public answer from the app server itself: the page returns only when it does
  var FIRST = 3000, CEILING = 15000, PATIENT = 30000;
  var KEY = "wijaha-updating-reloads";
  var tries = 0, timer = 0, asking = false;
  var title = document.getElementById("title");
  var lead = document.getElementById("lead");
  var note = document.getElementById("note");

  function recent() {
    try {
      var now = Date.now();
      return JSON.parse(sessionStorage.getItem(KEY) || "[]").filter(function (t) { return now - t < 120000; });
    } catch (e) { return []; }
  }
  function remember() {
    try { var list = recent(); list.push(Date.now()); sessionStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {}
  }
  function stuck() { return recent().length >= 3; }

  function reopen() {
    remember();
    if (location.pathname === "/updating.html") location.replace("/");
    else location.reload();
  }

  function describe() {
    if (navigator.onLine === false) {
      title.textContent = "انقطع الخيط";
      lead.textContent = "لا يصل جهازك إلى الإنترنت الآن. نصل الخيط حين يعود الاتصال، وتجد صفحتك كما تركتها.";
      note.textContent = "لا حاجة إلى إعادة فتح وجاهة.";
    } else if (stuck()) {
      title.textContent = "نصل الخيط من جديد";
      lead.textContent = "يأخذ التحديث وقتاً أطول من المعتاد، وتعود صفحتك وحدها حين يكتمل.";
      note.textContent = "نحاول كل نصف دقيقة، ولك أن تحاول الآن.";
    } else {
      title.textContent = "نصل الخيط من جديد";
      lead.textContent = "نُحدّث وجاهة الآن، ونعود إلى صفحتك بعد لحظات.";
      note.textContent = "تُفتح صفحتك وحدها حين يكتمل الوصل.";
    }
  }

  function wait() {
    if (stuck()) return PATIENT;
    return Math.min(CEILING, Math.round(FIRST * Math.pow(1.3, Math.max(0, tries - 5))));
  }
  function later() { clearTimeout(timer); timer = setTimeout(ask, wait()); }

  function ask() {
    clearTimeout(timer);
    if (asking) return;
    if (navigator.onLine === false) { describe(); later(); return; }
    asking = true;
    tries++;
    var control = typeof AbortController === "function" ? new AbortController() : null;
    var guard = setTimeout(function () { if (control) control.abort(); }, 8000);
    fetch(HEALTH, { cache: "no-store", credentials: "same-origin", signal: control ? control.signal : undefined })
      .then(function (response) { return response.ok; }, function () { return false; })
      .then(function (ok) {
        clearTimeout(guard);
        asking = false;
        if (ok) { reopen(); return; }
        describe();
        later();
      });
  }

  document.getElementById("retry").addEventListener("click", function () {
    if (location.pathname === "/updating.html") location.replace("/");
    else location.reload();
  });
  window.addEventListener("online", function () { describe(); ask(); });
  window.addEventListener("offline", describe);
  document.addEventListener("visibilitychange", function () { if (!document.hidden) ask(); });

  describe();
  later();
})();

/*
 * Light/dark theme. Loaded in <head> on its own, before the app, so:
 *  - the theme is set before first paint (no white flash), and
 *  - the switch keeps working even if app.js fails in an older browser.
 * Plain ES5 on purpose.
 */
(function () {
  var KEY = "om-theme";
  var root = document.documentElement;

  function saved() { try { return localStorage.getItem(KEY); } catch (e) { return null; } }
  function save(v) { try { localStorage.setItem(KEY, v); } catch (e) { /* private mode: still switches, just not remembered */ } }
  function systemDark() { return !!(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches); }

  function apply(theme) {
    root.setAttribute("data-theme", theme);
    var dark = theme === "dark";
    var btn = document.getElementById("themeBtn");
    if (btn) { btn.setAttribute("aria-pressed", dark ? "true" : "false"); btn.title = dark ? "Light mode" : "Dark mode"; }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", dark ? "#273220" : "#3d4a2e");
  }

  var s = saved();
  apply(s === "dark" || s === "light" ? s : (systemDark() ? "dark" : "light"));

  // The button doesn't exist yet while <head> runs: sync it once the page is parsed.
  document.addEventListener("DOMContentLoaded", function () { apply(root.getAttribute("data-theme")); });

  // One listener on the document, so it works whenever the button is in the page.
  document.addEventListener("click", function (e) {
    var t = e.target;
    while (t && t !== document && t.id !== "themeBtn") t = t.parentNode;
    if (!t || t === document) return;
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    save(next);
    apply(next);
  });

  // Follow the device setting until the visitor picks one themselves.
  if (window.matchMedia) {
    var mq = window.matchMedia("(prefers-color-scheme: dark)");
    var onChange = function (ev) { if (!saved()) apply(ev.matches ? "dark" : "light"); };
    if (mq.addEventListener) mq.addEventListener("change", onChange);
    else if (mq.addListener) mq.addListener(onChange);
  }
})();

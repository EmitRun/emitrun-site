/* EmitRun Theme Switcher (Light / Dark) — self-hosted, zero inline scripts */
(function () {
  "use strict";
  var KEY = "emitrun-theme";
  var root = document.documentElement;

  function savedTheme() {
    try {
      return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
    } catch (e) {
      return "light";
    }
  }

  function applyMeta(theme) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#06060E" : "#FBFBFD");
  }

  function syncButtons(theme) {
    var isDark = theme === "dark";
    var btns = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.setAttribute("aria-pressed", isDark ? "true" : "false");
      b.setAttribute("aria-label", isDark ? "Switch to Light mode" : "Switch to Dark mode");
      b.setAttribute("title", isDark ? "Switch to Light mode" : "Switch to Dark mode");
      var icon = b.querySelector(".theme-icon");
      var label = b.querySelector(".theme-label");
      if (icon) icon.textContent = isDark ? "☀" : "☾";
      if (label) label.textContent = isDark ? "Light" : "Dark";
    }
  }

  function setTheme(theme, persist) {
    var t = theme === "dark" ? "dark" : "light";
    if (t === "dark") {
      root.setAttribute("data-theme", "dark");
    } else {
      root.removeAttribute("data-theme");
    }
    if (persist) {
      try { localStorage.setItem(KEY, t); } catch (e) {}
    }
    applyMeta(t);
    syncButtons(t);
    try {
      window.dispatchEvent(new CustomEvent("emitrun:themechange", { detail: { theme: t } }));
    } catch (e) {}
    return t;
  }

  /* Apply immediately before first paint to prevent flash */
  var initial = savedTheme();
  if (initial === "dark") root.setAttribute("data-theme", "dark");
  applyMeta(initial);

  function bind() {
    var current = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
    applyMeta(current);
    syncButtons(current);
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
        setTheme(next, true);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }

  window.EmitRunTheme = {
    get: function () { return root.getAttribute("data-theme") === "dark" ? "dark" : "light"; },
    set: function (t) { return setTheme(t, true); },
    toggle: function () { return setTheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark", true); }
  };
})();

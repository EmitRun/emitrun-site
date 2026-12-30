/* EmitRun Theme Switcher — dark by default; self-hosted, zero inline scripts */
(function () {
  "use strict";
  var KEY = "emitrun-theme";
  var root = document.documentElement;

  function savedTheme() {
    try {
      return localStorage.getItem(KEY) === "light" ? "light" : "dark";
    } catch (e) {
      return "dark";
    }
  }

  function currentTheme() {
    return root.getAttribute("data-theme") === "light" ? "light" : "dark";
  }

  function applyMeta(theme) {
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "light" ? "#FBFBFD" : "#06060E");
  }

  function syncButtons(theme) {
    var isDark = theme === "dark";
    var labelText = isDark ? "Switch to light mode" : "Switch to dark mode";
    var btns = document.querySelectorAll("[data-theme-toggle]");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i];
      b.setAttribute("aria-label", labelText);
      b.setAttribute("title", labelText);
      var icon = b.querySelector(".theme-icon");
      var label = b.querySelector(".theme-label");
      if (icon) icon.textContent = isDark ? "☀" : "☾";
      if (label) label.textContent = isDark ? "Light" : "Dark";
    }
  }

  function setTheme(theme, persist) {
    var t = theme === "light" ? "light" : "dark";
    root.setAttribute("data-theme", t);
    if (persist) {
      try { localStorage.setItem(KEY, t); } catch (e) {}
    }
    applyMeta(t);
    syncButtons(t);
    window.dispatchEvent(new CustomEvent("emitrun:themechange", { detail: { theme: t } }));
    return t;
  }

  /* Apply immediately before first paint to prevent flash */
  var initial = savedTheme();
  root.setAttribute("data-theme", initial);
  applyMeta(initial);

  function bind() {
    var current = currentTheme();
    applyMeta(current);
    syncButtons(current);
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        setTheme(currentTheme() === "dark" ? "light" : "dark", true);
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bind);
  } else {
    bind();
  }

  window.EmitRunTheme = {
    get: currentTheme,
    set: function (t) { return setTheme(t, true); },
    toggle: function () { return setTheme(currentTheme() === "dark" ? "light" : "dark", true); }
  };
})();

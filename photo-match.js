/* Homepage photo banner: snap or pick a photo, shrink it, send it, show matching parts. */
(function () {
  var box = document.getElementById("photoMatch");
  if (!box) return;
  var input = document.getElementById("photoMatchInput");
  var status = document.getElementById("photoMatchStatus");
  var results = document.getElementById("photoMatchResults");
  var email = document.getElementById("photoMatchEmail");
  var tsBox = document.getElementById("photoMatchTurnstile");
  var siteKey = null;

  function say(text) { status.textContent = text; }

  function fallback(msg) {
    results.innerHTML = "";
    say(msg || "Photo matching is not available right now.");
    var p = document.createElement("p");
    var a = document.createElement("a");
    a.className = "btn-primary";
    a.href = "/parts/search";
    a.textContent = "Type what's broken";
    p.appendChild(a);
    results.appendChild(p);
  }

  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        try {
        var max = 1024;
        var scale = Math.min(1, max / Math.max(img.width, img.height));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error("resize")); }, "image/jpeg", 0.82);
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("image")); };
      img.src = url;
    });
  }

  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    return new Promise(function (resolve, reject) {
      var s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = function () { window.turnstile ? resolve(window.turnstile) : reject(new Error("ts")); };
      s.onerror = function () { reject(new Error("ts")); };
      document.head.appendChild(s);
    });
  }

  function token() {
    var cfg = siteKey !== null ? Promise.resolve(siteKey) : fetch("/api/photo-match", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (c) { siteKey = (c && c.siteKey) || ""; return siteKey; });
    return cfg.then(function (key) {
      if (!key) return "";
      return loadTurnstile().then(function (ts) {
        return new Promise(function (resolve) {
          var id = null, done = false;
          function finish(t) {
            if (done) return;
            done = true;
            clearTimeout(timer);
            if (id !== null) { try { ts.remove(id); } catch (e) {} }
            resolve(t || "");
          }
          var timer = setTimeout(function () { finish(""); }, 30000);
          try {
            id = ts.render(tsBox, {
              sitekey: key, action: "photo_match", appearance: "interaction-only",
              size: window.innerWidth < 400 ? "compact" : "flexible",
              callback: function (t) { finish(t); },
              "error-callback": function () { finish(""); return true; },
              "expired-callback": function () { finish(""); }
            });
          } catch (e) { finish(""); }
        });
      });
    }).catch(function () { return ""; });
  }

  function show(data) {
    results.innerHTML = "";
    say("We think this is: " + data.description);
    var ul = document.createElement("ul");
    ul.className = "photo-match-list";
    (data.matches || []).forEach(function (m) {
      var li = document.createElement("li");
      var a = document.createElement("a");
      a.href = m.url;
      a.textContent = m.title;
      li.appendChild(a);
      ul.appendChild(li);
    });
    if (!(data.matches || []).length) {
      var li0 = document.createElement("li");
      li0.textContent = "No close match in our parts list yet.";
      ul.appendChild(li0);
    }
    results.appendChild(ul);
    var p = document.createElement("p");
    var req = document.createElement("a");
    req.className = "btn-primary";
    req.href = data.request_url;
    req.textContent = "Request this part";
    p.appendChild(req);
    results.appendChild(p);
    if (data.emailed) {
      var e = document.createElement("p");
      e.className = "photo-match-note";
      e.textContent = "We also emailed these matches to you.";
      results.appendChild(e);
    }
  }

  input.addEventListener("change", function () {
    var file = input.files && input.files[0];
    if (!file) return;
    results.innerHTML = "";
    say("Checking your photo…");
    shrink(file).then(function (blob) {
      return token().then(function (t) {
        var fd = new FormData();
        fd.append("photo", blob, "photo.jpg");
        fd.append("cf-turnstile-response", t);
        if (email && email.value.trim()) fd.append("email", email.value.trim());
        return fetch("/api/photo-match", { method: "POST", body: fd });
      });
    }, function () {
      fallback("We couldn't prepare this photo, so it was not sent. Please try another photo or type what's broken.");
      return null;
    }).then(function (r) {
      if (!r) return;
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (data && data.ok) show(data);
        else if (data && data.error && r.status < 500 && r.status !== 429) { say(data.error); }
        else fallback(data && data.message);
      });
    }).catch(function () { fallback(); }).then(function () { input.value = ""; });
  });

  /* Prefill the request form when arriving from "Request this part". */
  try {
    var part = new URLSearchParams(location.search).get("part");
    var field = document.getElementById("buyerProject");
    if (part && field && !field.value) field.value = part.slice(0, 160);
  } catch (e) {}
})();

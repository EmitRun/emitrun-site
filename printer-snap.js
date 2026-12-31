(function () {
  var section = document.getElementById("makerSnap");
  var input = document.getElementById("makerSnapInput");
  if (!section || !input) return;
  var status = document.getElementById("makerSnapStatus");
  var results = document.getElementById("makerSnapResults");
  var siteKey = null;

  function say(t) { status.textContent = t || ""; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () {
        var img = new Image();
        img.onload = function () {
          try {
            var max = 1024;
            var scale = Math.min(1, max / Math.max(img.width, img.height));
            var c = document.createElement("canvas");
            c.width = Math.max(1, Math.round(img.width * scale));
            c.height = Math.max(1, Math.round(img.height * scale));
            c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
            c.toBlob(function (b) { b ? resolve(b) : reject(new Error("resize")); }, "image/jpeg", 0.82);
          } catch (e) { reject(e); }
        };
        img.onerror = function () { reject(new Error("image")); };
        img.src = String(fr.result);
      };
      fr.onerror = function () { reject(new Error("read")); };
      fr.readAsDataURL(file);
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
    return fetch("/api/printer-identify", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (cfg) {
        siteKey = cfg && cfg.siteKey;
        if (!siteKey) return "";
        return loadTurnstile().then(function (ts) {
          return new Promise(function (resolve) {
            var box = document.getElementById("makerSnapTurnstile");
            var id = ts.render(box, {
              sitekey: siteKey, action: "photo_match", appearance: "interaction-only",
              callback: function (t) { resolve(t || ""); },
              "error-callback": function () { resolve(""); return true; }
            });
            setTimeout(function () { resolve(""); }, 20000);
          });
        });
      }).catch(function () { return ""; });
  }
  function specs(p) {
    var bits = [];
    if (p.build) bits.push("Build volume " + p.build.join(" × ") + " mm");
    if (p.kind) bits.push(p.kind === "resin" ? "Resin" : "FDM");
    if (p.materials && p.materials.length) bits.push(p.materials.join(", "));
    if (p.enclosed) bits.push("Enclosed");
    if (p.multicolor) bits.push("Multi-colour: " + p.multicolor);
    if (p.verified === false) bits.push("Specs not yet confirmed");
    return bits.join(" · ");
  }
  function openMaker(printer) {
    var tab = document.getElementById("tabMaker");
    if (tab) tab.click();
    if (printer) {
      var box = document.querySelector('input[name="printers"][value="' + printer.id + '"]');
      if (box) {
        box.checked = true;
        box.dispatchEvent(new Event("change", { bubbles: true }));
      }
      var models = document.getElementById("makerModels");
      if (models && !box) models.value = printer.label || "";
      var mats = document.getElementById("makerMaterials");
      if (mats && printer.materials && !mats.value) mats.value = printer.materials.join(", ");
      var cat = document.querySelector('input[name="categories"][value^="Home 3D Printer"]');
      if (cat) cat.checked = true;
    }
    var form = document.getElementById("formMaker");
    if (form) form.scrollIntoView({ block: "start" });
    var region = document.getElementById("makerRegion");
    if (region) region.focus();
  }
  function button(label, cls, fn) {
    var b = el("button", cls, label);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  function show(data) {
    results.innerHTML = "";
    if (!data || !data.ok) {
      say((data && (data.message || data.error)) || "Printer photo check is not available right now. Pick your printer from the list instead.");
      return;
    }
    if (data.status === "not_printer") {
      say("This doesn't look like a 3D printer. You can pick your printer from the list instead.");
      results.appendChild(button("Pick it from a list", "btn-primary", function () { openMaker(null); }));
      return;
    }
    if (data.status === "match" && data.match) {
      var card = el("div", "pm-card");
      card.appendChild(el("p", "pm-final-title", "Looks like " + data.match.label));
      card.appendChild(el("p", "pm-card-model", specs(data.match)));
      card.appendChild(el("p", "pm-card-model", "Check this, then add your postal code and email."));
      card.appendChild(button("Use this printer", "btn-primary", function () { openMaker(data.match); }));
      card.appendChild(button("Pick it myself", "btn-ghost", function () { openMaker(null); }));
      results.appendChild(card);
      say("Please confirm the printer.");
      return;
    }
    var box = el("div", "pm-card");
    box.appendChild(el("p", "pm-final-title", "Which printer is it?"));
    (data.choices || []).slice(0, 3).forEach(function (p) {
      var b = button(p.label, "btn-ghost", function () { openMaker(p); });
      box.appendChild(b);
      box.appendChild(el("p", "pm-card-model", specs(p)));
    });
    box.appendChild(button("Pick it myself", "btn-primary", function () { openMaker(null); }));
    results.appendChild(box);
    say("We weren't sure. Pick the closest model.");
  }
  input.addEventListener("change", function () {
    var file = input.files && input.files[0];
    input.value = "";
    if (!file) return;
    results.innerHTML = "";
    say("Checking your printer photo…");
    shrink(file).then(function (blob) {
      return token().then(function (t) {
        var fd = new FormData();
        fd.append("photo", blob, "printer.jpg");
        if (t) fd.append("cf-turnstile-response", t);
        return fetch("/api/printer-identify", { method: "POST", body: fd });
      });
    }).then(function (r) { return r.json(); }).then(show).catch(function () {
      say("We couldn't read that photo. Pick your printer from the list instead.");
    });
  });
})();

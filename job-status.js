/* Live status screen for a buyer's request. Polls lightly: every 8 s, stops after 10 minutes. */
(function () {
  "use strict";
  var POLL_MS = 8000, MAX_MS = 10 * 60 * 1000;
  var ICON = '<svg class="jl-printer" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true" focusable="false">' +
    '<rect x="10" y="6" width="44" height="6" rx="2"/><rect x="14" y="12" width="5" height="26"/><rect x="45" y="12" width="5" height="26"/>' +
    '<rect x="25" y="14" width="14" height="12" rx="2" class="jl-head"/><rect x="29" y="26" width="6" height="5"/>' +
    '<rect x="8" y="38" width="48" height="6" rx="2"/><rect x="22" y="33" width="20" height="5" rx="1" class="jl-part"/>' +
    '<rect x="12" y="44" width="40" height="12" rx="2"/><circle cx="46" cy="50" r="2" class="jl-led"/></svg>';

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  function mount(host) {
    if (!host || host.dataset.mounted) return;
    host.dataset.mounted = "1";
    var ref = host.dataset.ref, token = host.dataset.token;
    if (!ref || !token) return;
    var link = "/status?r=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token);
    host.classList.add("job-live");
    host.innerHTML =
      '<ol class="job-steps" aria-label="Request progress"><li class="is-now"></li><li></li><li></li><li></li></ol>' +
      '<div class="jl-radar" aria-hidden="true"><span class="jl-ring"></span><span class="jl-ring jl-ring2"></span><span class="jl-ring jl-ring3"></span><span class="jl-sweep"></span><span class="jl-dot"></span><span class="jl-printer-wrap" hidden>' + ICON + '</span></div>' +
      '<h3 class="jl-title" role="status" aria-live="polite">Searching nearby makers&hellip;</h3>' +
      '<p class="jl-sub">We are asking signed-up makers in your postal area. You can leave this page; we also email you.</p>' +
      '<p class="jl-est" hidden></p>' +
      '<p class="jl-ref">Reference: <strong>' + esc(ref) + '</strong> &middot; <a class="jl-link" href="' + esc(link) + '">Link to this status page</a></p>' +
      '<button type="button" class="btn-ghost jl-sound" aria-pressed="false">Sound: off</button>';
    var title = host.querySelector(".jl-title"), sub = host.querySelector(".jl-sub"), est = host.querySelector(".jl-est");
    var soundBtn = host.querySelector(".jl-sound"), soundOn = false, started = Date.now(), timer = null, done = false;

    soundBtn.addEventListener("click", function () {
      soundOn = !soundOn;
      soundBtn.setAttribute("aria-pressed", soundOn ? "true" : "false");
      soundBtn.textContent = soundOn ? "Sound: on" : "Sound: off";
      if (soundOn) chime(440);
    });
    function chime(freq) {
      if (!soundOn) return;
      try {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        var ctx = new Ctx(), o = ctx.createOscillator(), g = ctx.createGain();
        o.frequency.value = freq; o.type = "sine";
        g.gain.setValueAtTime(0.0001, ctx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6);
        o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.65);
      } catch (e) {}
    }
    function showEstimate(e) {
      if (!e || !e.text) return;
      est.hidden = false;
      est.innerHTML = '<strong>' + esc(e.text) + '</strong> <span class="jl-est-label">' + esc(e.label) + '</span>';
    }
    var following = false, tracker = null, latestPrint = null, followStarted = Date.now(), loadingPrint = false;

    function showPrint(p) {
      latestPrint = p || null;
      if (!p) return;
      if (tracker) { tracker.update(p); return; }
      function createTracker() {
        if (tracker) { tracker.update(latestPrint); return; }
        tracker = window.EmitRunPrintStatus.create(host, "r=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token), ICON);
        tracker.update(latestPrint);
      }
      if (window.EmitRunPrintStatus) { createTracker(); return; }
      if (loadingPrint) return;
      loadingPrint = true;
      var script = document.createElement("script");
      script.src = "/print-status.js?v=3";
      script.onload = function () { loadingPrint = false; if (latestPrint) createTracker(); };
      script.onerror = function () { loadingPrint = false; script.remove(); };
      document.head.appendChild(script);
    }

    function followPrint() {
      fetch("/api/job-status?r=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token), { headers: { Accept: "application/json" }, cache: "no-store" })
        .then(function (r) { return r.json(); })
        .then(function (b) {
          if (b && !b.ok && b.error && /not valid/.test(b.error)) { following = false; return; }
          if (!b || !b.ok) return;
          if (b.status === "closed") {
            following = false;
            latestPrint = null;
            if (tracker) { tracker.remove(); tracker = null; }
            stop("This request is closed.");
            return;
          }
          showPrint(b.print);
          if (b.print && b.print.done_at) following = false;
        })
        .catch(function () {})
        .then(schedulePrint);
    }

    function schedulePrint() {
      if (!following || Date.now() - followStarted > 24 * 60 * 60 * 1000) return;
      timer = setTimeout(function () {
        if (document.hidden) schedulePrint();
        else followPrint();
      }, 30000);
    }

    function claimed(printer, payment, pickup) {
      done = true;
      host.classList.add("jl-claimed");
      host.querySelector(".jl-printer-wrap").hidden = false;
      title.textContent = printer ? "A maker with a " + printer + " in your area took your part" : "A maker in your area took your part";
      var bits = ["The maker will email you to arrange Pickup or Delivery. You see the full price upfront. EmitRun takes a platform fee and the rest goes to the maker. Early access pilot. Nothing is charged yet."];
      if (pickup) bits.unshift(pickup + ".");
      if (payment && payment.price) {
        bits.push("Final price: " + payment.price + ".");
        if (payment.methods && payment.methods.length) bits.push("Payment methods: " + payment.methods.join(", ") + ".");
        if (payment.handle) bits.push("Payment details: " + payment.handle);
      }
      sub.textContent = bits.join(" ");
      chime(660);
    }
    function stop(msg) {
      done = true;
      if (timer) clearTimeout(timer);
      host.classList.add("jl-stopped");
      if (msg) sub.textContent = msg;
    }
    function poll() {
      if (done) return;
      if (Date.now() - started > MAX_MS) { stop("Still searching. We'll email you as soon as a nearby maker takes your part."); return; }
      fetch("/api/job-status?r=" + encodeURIComponent(ref) + "&t=" + encodeURIComponent(token), { headers: { Accept: "application/json" }, cache: "no-store" })
        .then(function (r) { return r.json().catch(function () { return {}; }); })
        .then(function (b) {
          if (!b || !b.ok) { if (b && b.error && /not valid/.test(b.error)) stop("We'll email you about this request."); return; }
          showEstimate(b.estimate);
          if (b.status === "claimed" || b.status === "maker_matched") {
            claimed(b.printer, b.payment, b.pickup);
            showPrint(b.print);
            if (!(b.print && b.print.done_at)) {
              following = true;
              followStarted = Date.now();
              schedulePrint();
              document.addEventListener("visibilitychange", function () {
                if (!document.hidden && following && Date.now() - followStarted <= 24 * 60 * 60 * 1000) {
                  clearTimeout(timer);
                  followPrint();
                }
              });
            }
            return;
          }
          if (b.status === "closed") { stop("This request is closed."); return; }
          if (b.search_stage === 2) {
            title.textContent = "Widening the search to your region\u2026";
            sub.textContent = "Checking more online makers in your wider area. You can leave this page; we also email you.";
          } else if (b.search_stage >= 3) {
            title.textContent = "Widening the search across your country\u2026";
            sub.textContent = "Alerting makers across your country by pop-up and email. We'll email you as soon as someone takes it.";
          }
        })
        .catch(function () {})
        .then(function () { if (!done) timer = setTimeout(poll, POLL_MS); });
    }
    poll();
  }

  window.EmitRunLiveStatus = { mount: mount };
  var page = document.getElementById("jobLive");
  if (page) mount(page);
})();

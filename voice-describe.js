(function () {
  var box = document.getElementById("voiceDescribe");
  if (!box) return;
  var starts = document.querySelectorAll("[data-voice-start]");
  var stream = null, recorder = null, chunks = [], timer = null, tick = null;
  var generation = 0, cancelled = false;
  var url = "/api/transcribe";

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function button(text, secondary, fn) {
    var b = el("button", "photo-match-btn" + (secondary ? " hero-secondary" : ""), text);
    b.type = "button";
    b.addEventListener("click", fn);
    return b;
  }
  var panel = el("div", "voice-panel");
  var status = el("p", "voice-status");
  status.setAttribute("role", "status");
  status.setAttribute("aria-live", "polite");
  var controls = el("div", "hero-panel-actions");
  var challenge = el("div");
  var output = el("div", "voice-output");
  panel.appendChild(status);
  panel.appendChild(controls);
  panel.appendChild(challenge);
  panel.appendChild(el("p", "hero-input-note", "Your recording is sent to Cloudflare Workers AI to turn it into text and is not stored. Please don't include personal details."));
  panel.appendChild(output);
  box.appendChild(panel);

  function release() {
    clearTimeout(timer);
    clearInterval(tick);
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
  }
  function close() {
    generation++;
    cancelled = true;
    if (recorder && recorder.state !== "inactive") {
      try { recorder.stop(); } catch (e) {}
    }
    recorder = null;
    chunks = [];
    release();
    box.hidden = true;
    output.innerHTML = "";
    controls.innerHTML = "";
    challenge.innerHTML = "";
  }
  function idleControls() {
    controls.innerHTML = "";
    controls.appendChild(button("🎤 Record again", false, begin));
    controls.appendChild(button("Close", true, close));
  }
  function fail(message) {
    release();
    status.textContent = message;
    idleControls();
  }
  var fallback = "The microphone is blocked or voice recording isn't supported in this browser. Allow the microphone and try again, or type what's broken.";

  function turnstile() {
    return fetch("/api/photo-match", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("config"); return r.json(); })
      .then(function (cfg) {
        if (!cfg || !cfg.siteKey) return "";
        return new Promise(function (resolve, reject) {
          function ready(ok) {
            if (!ok || !window.turnstile) { reject(new Error("turnstile")); return; }
            var ts = window.turnstile, id = null, done = false;
            function finish(t) {
              if (done) return;
              done = true;
              clearTimeout(timeout);
              if (id !== null) { try { ts.remove(id); } catch (e) {} }
              resolve(t || "");
            }
            var timeout = setTimeout(function () { finish(""); }, 30000);
            try {
              id = ts.render(challenge, {
                sitekey: cfg.siteKey, action: "photo_match", appearance: "interaction-only",
                size: window.innerWidth < 400 ? "compact" : "flexible",
                callback: function (t) { finish(t); },
                "error-callback": function () { finish(""); return true; },
                "expired-callback": function () { finish(""); }
              });
            } catch (e) { finish(""); }
          }
          if (window.turnstile) { ready(true); return; }
          var existing = document.querySelector('script[src*="challenges.cloudflare.com/turnstile/"]');
          if (existing) {
            existing.addEventListener("load", function () { ready(true); }, { once: true });
            existing.addEventListener("error", function () { ready(false); }, { once: true });
            setTimeout(function () { if (window.turnstile) ready(true); }, 1500);
            setTimeout(function () { ready(!!window.turnstile); }, 8000);
            return;
          }
          var s = document.createElement("script");
          s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
          s.async = true;
          s.onload = function () { ready(true); };
          s.onerror = function () { ready(false); };
          document.head.appendChild(s);
        });
      });
  }

  // Convert any browser recording (WebM, MP4, Ogg) into mono 16 kHz WAV, at most 30 seconds.
  function toWav(blob) {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return Promise.reject(new Error("audio"));
    var ctx = new AC();
    return blob.arrayBuffer().then(function (data) {
      return new Promise(function (resolve, reject) {
        var p = ctx.decodeAudioData(data, resolve, reject);
        if (p && p.catch) p.catch(reject);
      });
    }).then(function (decoded) {
      var rate = 16000;
      var length = Math.max(1, Math.min(rate * 30, Math.ceil(decoded.duration * rate)));
      var Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!Offline) throw new Error("audio");
      var offline = new Offline(1, length, rate);
      var source = offline.createBufferSource();
      source.buffer = decoded;
      source.connect(offline.destination);
      source.start(0);
      return offline.startRendering();
    }).then(function (rendered) {
      var samples = rendered.getChannelData(0);
      var buffer = new ArrayBuffer(44 + samples.length * 2);
      var v = new DataView(buffer);
      function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
      str(0, "RIFF"); v.setUint32(4, buffer.byteLength - 8, true); str(8, "WAVE");
      str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
      v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
      str(36, "data"); v.setUint32(40, samples.length * 2, true);
      for (var i = 0; i < samples.length; i++) {
        var x = Math.max(-1, Math.min(1, samples[i]));
        v.setInt16(44 + i * 2, x < 0 ? x * 32768 : x * 32767, true);
      }
      return new Blob([buffer], { type: "audio/wav" });
    }).finally(function () {
      try { ctx.close(); } catch (e) {}
    });
  }

  function begin() {
    generation++;
    var mine = generation;
    cancelled = false;
    box.hidden = false;
    output.innerHTML = "";
    controls.innerHTML = "";
    document.dispatchEvent(new Event("emitrun:voice-open"));
    if (window.EmitRunPhoto) window.EmitRunPhoto.voiceStart();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
      status.textContent = fallback;
      controls.appendChild(button("Close", true, close));
      return;
    }
    status.textContent = "Waiting for microphone access…";
    controls.appendChild(button("Cancel", true, close));
    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (s) {
      if (mine !== generation) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s;
      chunks = [];
      try {
        recorder = new MediaRecorder(s);
      } catch (e) { fail(fallback); return; }
      var rec = recorder;
      rec.addEventListener("dataavailable", function (e) {
        if (mine === generation && e.data && e.data.size) chunks.push(e.data);
      });
      rec.addEventListener("error", function () {
        if (mine === generation) fail("Recording stopped unexpectedly. Please try again or type what's broken.");
      });
      rec.addEventListener("stop", function () {
        if (mine !== generation || cancelled) { release(); return; }
        release();
        var blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        chunks = [];
        recorder = null;
        if (!blob.size) { fail("We didn't capture any audio. Please try again."); return; }
        controls.innerHTML = "";
        controls.appendChild(button("Cancel", true, close));
        status.textContent = "Turning your recording into text…";
        var prepared = toWav(blob);
        blob = null;
        Promise.all([prepared, turnstile()]).then(function (pair) {
          if (mine !== generation) return null;
          var fd = new FormData();
          fd.append("audio", pair[0], "voice.wav");
          fd.append("cf-turnstile-response", pair[1]);
          return fetch(url, { method: "POST", body: fd });
        }).then(function (r) {
          if (!r || mine !== generation) return;
          return r.json().catch(function () { return {}; }).then(function (data) {
            if (mine !== generation) return;
            if (data && data.ok) { showResult(data, true); return; }
            if (data && data.unsafe) { unsafeResult(data.unsafe); return; }
            fail((data && data.error) || "Voice description is not available right now. Please type what's broken instead.");
          });
        }).catch(function () {
          if (mine === generation) fail("We couldn't process this recording. Please try again or type what's broken.");
        });
      });
      try { rec.start(); } catch (e) { fail(fallback); return; }
      var started = Date.now();
      function stop() {
        if (rec.state !== "inactive") rec.stop();
      }
      controls.innerHTML = "";
      controls.appendChild(button("■ Stop and find parts", false, stop));
      controls.appendChild(button("Cancel", true, close));
      status.textContent = "Listening… 30 seconds left.";
      tick = setInterval(function () {
        var left = Math.max(0, 30 - Math.floor((Date.now() - started) / 1000));
        status.textContent = "Listening… " + left + " seconds left.";
      }, 1000);
      timer = setTimeout(stop, 29500);
    }).catch(function () {
      if (mine === generation) fail(fallback);
    });
  }

  function clearHome() {
    if (window.EmitRunPhoto) {
      var r = document.getElementById("photoMatchResults");
      var s = document.getElementById("photoMatchStatus");
      if (r) r.innerHTML = "";
      if (s) s.textContent = "";
    }
  }

  function unsafeResult(u) {
    clearHome();
    output.innerHTML = "";
    status.textContent = "";
    var card = el("div", "voice-unsafe");
    card.appendChild(el("p", "", u.title || "We can't make this one safely"));
    if (u.reason) card.appendChild(el("p", "", u.reason));
    if (u.suggestion) card.appendChild(el("p", "", u.suggestion));
    output.appendChild(card);
    idleControls();
  }

  function showResult(data, first) {
    output.innerHTML = "";
    status.textContent = "";
    var form = el("form", "voice-edit");
    var label = el("label", "", "Here's what we heard — edit it if needed:");
    var area = el("textarea");
    area.id = "voiceTranscript";
    area.rows = 3;
    area.maxLength = 600;
    area.value = data.transcript || "";
    label.htmlFor = area.id;
    form.appendChild(label);
    form.appendChild(area);
    var search = el("button", "photo-match-btn hero-secondary", "Search again");
    search.type = "submit";
    form.appendChild(search);
    output.appendChild(form);

    if (window.EmitRunPhoto) {
      window.EmitRunPhoto.voice(data);
    } else {
      if (data.not_a_part) {
        output.appendChild(el("p", "", data.not_a_part.message || "This doesn't look like a broken household part. Please describe the broken part instead."));
        idleControls();
        return;
      }
      var matches = data.matches || [];
      output.appendChild(el("p", "", matches.length ? "Matching parts:" : "No matching part page yet. Try editing the description."));
      var list = el("ul");
      matches.forEach(function (m) {
        var li = el("li");
        var a = el("a", "", m.title);
        a.href = "/parts/" + encodeURIComponent(m.slug);
        li.appendChild(a);
        list.appendChild(li);
      });
      output.appendChild(list);
      var request = el("a", "voice-request", "Request this part");
      request.href = "/?part=" + encodeURIComponent((data.transcript || "").slice(0, 150)) + "#intake?tab=buyer";
      output.appendChild(request);
    }
    idleControls();

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var text = area.value.trim();
      if (!text) { status.textContent = "Please enter a description."; return; }
      var mine = generation;
      search.disabled = true;
      var fd = new FormData();
      fd.append("text", text);
      fetch(url, { method: "POST", body: fd }).then(function (r) {
        return r.json().then(function (d) { return d; });
      }).then(function (d) {
        if (mine !== generation) return;
        if (d && d.ok) showResult(d, false);
        else if (d && d.unsafe) unsafeResult(d.unsafe);
        else status.textContent = (d && d.error) || "Search is not available right now.";
      }).catch(function () {
        if (mine === generation) status.textContent = "Search is not available right now.";
      }).finally(function () { search.disabled = false; });
    });
  }

  Array.prototype.forEach.call(starts, function (b) {
    b.addEventListener("click", function () {
      if (recorder && recorder.state === "recording") return;
      begin();
    });
  });
  // A new photo replaces any previous voice panel.
  ["photoMatchInput", "photoMatchUpload"].forEach(function (id) {
    var input = document.getElementById(id);
    if (input) input.addEventListener("change", function () { if (input.files && input.files.length && !box.hidden) close(); }, true);
  });
  window.addEventListener("pagehide", close);

  var micButtons = document.querySelectorAll("[data-mic]");
  Array.prototype.forEach.call(micButtons, function (mic) {
    var field = document.getElementById(mic.getAttribute("data-mic"));
    var note = document.querySelector("[data-mic-status]");
    var micRecorder = null, micStream = null, micChunks = [], micTimer = null, micGen = 0;
    function sayMic(text) { if (note) note.textContent = text || ""; }
    function stopMicStream() {
      if (micStream) micStream.getTracks().forEach(function (t) { t.stop(); });
      micStream = null;
    }
    function finishTranscript(text) {
      text = String(text || "").replace(/\s+/g, " ").trim();
      if (!text) { sayMic("We couldn't hear a description. Please try again or type what's broken."); return; }
      if (field) field.value = text.slice(0, field.maxLength > 0 ? field.maxLength : 200);
      if (field && field.name === "q" && field.form) {
        sayMic("");
        field.form.submit();
        return;
      }
      if (field && field.id === "heroDescribeInput" && window.EmitRunPhoto && window.EmitRunPhoto.searching) {
        sayMic("");
        searchHeroDescription(text, note);
        return;
      }
      sayMic("Looking for matching parts…");
      var fd = new FormData();
      fd.append("text", text.slice(0, 600));
      fetch(url, { method: "POST", body: fd }).then(function (r) { return r.json(); }).then(function (d) {
        sayMic("");
        if (d && d.unsafe) { unsafeResult(d.unsafe); box.hidden = false; return; }
        if (d && d.ok && window.EmitRunPhoto) { window.EmitRunPhoto.voice(d); return; }
        if (d && d.ok) { box.hidden = false; showResult(d, true); return; }
        sayMic((d && d.error) || "Search is not available right now.");
      }).catch(function () { sayMic("Search is not available right now."); });
    }
    function sendAudio(blob) {
      sayMic("Turning your recording into text…");
      Promise.all([toWav(blob), turnstile()]).then(function (pair) {
        var fd = new FormData();
        fd.append("audio", pair[0], "voice.wav");
        fd.append("cf-turnstile-response", pair[1]);
        return fetch(url, { method: "POST", body: fd });
      }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (data) {
        if (data && data.unsafe) {
          sayMic("");
          unsafeResult(data.unsafe);
          box.hidden = false;
          return;
        }
        if (!data || !data.ok) {
          sayMic((data && data.error) || "Voice description is not available right now. Please type what's broken instead.");
          return;
        }
        finishTranscript(data.transcript || data.description || "");
      }).catch(function () {
        sayMic("We couldn't process this recording. Please try again or type what's broken.");
      });
    }
    if (field && field.id === "heroDescribeInput") document.addEventListener("emitrun:describe-close", function () {
      micGen++;
      clearTimeout(micTimer);
      if (micRecorder) {
        micRecorder.cancelledByClose = true;
        if (micRecorder.state !== "inactive") { try { micRecorder.stop(); } catch (e) {} }
        micRecorder = null;
      }
      stopMicStream();
      mic.setAttribute("aria-pressed", "false");
      sayMic("");
    });
    mic.addEventListener("click", function () {
      if (micRecorder && micRecorder.state === "recording") {
        micRecorder.stop();
        return;
      }
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || !window.MediaRecorder) {
        sayMic(fallback);
        return;
      }
      var mine = ++micGen;
      mic.setAttribute("aria-pressed", "true");
      sayMic("Waiting for microphone access…");
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        if (mine !== micGen) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
        micStream = stream;
        micChunks = [];
        try { micRecorder = new MediaRecorder(stream); } catch (e) { stopMicStream(); mic.setAttribute("aria-pressed", "false"); sayMic(fallback); return; }
        var rec = micRecorder;
        rec.addEventListener("dataavailable", function (e) { if (e.data && e.data.size) micChunks.push(e.data); });
        rec.addEventListener("stop", function () {
          mic.setAttribute("aria-pressed", "false");
          clearTimeout(micTimer);
          stopMicStream();
          var blob = new Blob(micChunks, { type: rec.mimeType || "audio/webm" });
          micChunks = [];
          micRecorder = null;
          if (rec.cancelledByClose) return;
          if (!blob.size) { sayMic("We didn't capture any audio. Please try again."); return; }
          sendAudio(blob);
        });
        rec.start();
        sayMic("Listening… tap the microphone again when you're done.");
        micTimer = setTimeout(function () { if (rec.state !== "inactive") rec.stop(); }, 29500);
      }).catch(function () {
        mic.setAttribute("aria-pressed", "false");
        sayMic(fallback);
      });
    });
  });

  var describeForm = document.getElementById("heroDescribeBox");
  var describeSeq = 0;
  function searchHeroDescription(text, note) {
    var seq = ++describeSeq;
    if (note) note.textContent = "";
    var began = window.EmitRunPhoto.searching(text);
    var fd = new FormData();
    fd.append("text", text.slice(0, 600));
    fetch(url, { method: "POST", body: fd }).then(function (r) { return r.json(); }).then(function (d) {
      var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      var wait = reduced ? 0 : Math.max(0, 600 - (Date.now() - began));
      setTimeout(function () {
        if (seq !== describeSeq) return;
        window.EmitRunPhoto.searchDone();
        if (d && (d.unsafe || d.ok) && window.EmitRunPhoto) { window.EmitRunPhoto.voice(d); return; }
        window.EmitRunPhoto.searchFail((d && d.error) || "Search is not available right now.");
      }, wait);
    }).catch(function () {
      if (seq === describeSeq) window.EmitRunPhoto.searchFail("Search is not available right now.");
    });
  }
  if (describeForm) describeForm.addEventListener("submit", function (e) {
    e.preventDefault();
    var field = document.getElementById("heroDescribeInput");
    var text = field && field.value.trim();
    var note = document.querySelector("[data-mic-status]");
    if (!text) {
      if (window.EmitRunPhoto && window.EmitRunPhoto.searchFail) window.EmitRunPhoto.searchFail("Please describe the broken part.");
      else if (note) note.textContent = "Please describe the broken part.";
      return;
    }
    if (window.EmitRunPhoto && window.EmitRunPhoto.searching) { searchHeroDescription(text, note); return; }
  });

  window.EmitRunVoice = { close: close };
})();

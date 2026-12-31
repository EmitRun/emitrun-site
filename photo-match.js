/* Homepage photo banner: snap or pick a photo, shrink it, show matching parts, then request a nearby maker in one step. */
(function () {
  var box = document.getElementById("photoMatch");
  if (!box) return;
  var input = document.getElementById("photoMatchInput");
  var status = document.getElementById("photoMatchStatus");
  var results = document.getElementById("photoMatchResults");
  var email = document.getElementById("photoMatchEmail");
  var tsBox = document.getElementById("photoMatchTurnstile");
  var siteKey = null;
  var photoBlob = null, photoUrl = null, lastData = null, geoArea = "", geoLoaded = false;
  function loadGeo() {
    if (geoLoaded) return Promise.resolve(geoArea);
    geoLoaded = true;
    return fetch("/api/geo", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (d) { if (d && d.area) geoArea = d.area; return geoArea; })
      .catch(function () { return ""; });
  }

  function say(text) { status.textContent = text; }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function fallback(msg) {
    results.innerHTML = "";
    say(msg || "Photo matching is not available right now.");
    var p = el("p");
    var a = el("a", "btn-primary", "Type what's broken");
    a.href = "/parts/search";
    p.appendChild(a);
    results.appendChild(p);
  }

  // data: URLs are used instead of blob: URLs because the site security policy (img-src) allows data: but not blob:.
  function dataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result)); };
      fr.onerror = function () { reject(new Error("read")); };
      fr.readAsDataURL(blob);
    });
  }

  function shrink(file) {
    return dataUrl(file).then(function (url) {
      return new Promise(function (resolve, reject) {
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
        img.src = url;
      });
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

  // Renders an interaction-only Turnstile widget in the given box and resolves with a token (or "").
  function widgetToken(key, action, target) {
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
          id = ts.render(target, {
            sitekey: key, action: action, appearance: "interaction-only",
            size: window.innerWidth < 400 ? "compact" : "flexible",
            callback: function (t) { finish(t); },
            "error-callback": function () { finish(""); return true; },
            "expired-callback": function () { finish(""); }
          });
        } catch (e) { finish(""); }
      });
    });
  }

  function token() {
    var cfg = siteKey !== null ? Promise.resolve(siteKey) : fetch("/api/photo-match", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (c) { siteKey = (c && c.siteKey) || ""; return siteKey; });
    return cfg.then(function (key) {
      if (!key) return "";
      return widgetToken(key, "photo_match", tsBox);
    }).catch(function () { return ""; });
  }

  function uploadToken() {
    return fetch("/api/intake-upload-check", { headers: { Accept: "application/json" }, cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (cfg) {
        if (!cfg || !cfg.required || !cfg.siteKey) return "";
        var target = document.getElementById("pmReqTurnstile") || tsBox;
        return widgetToken(cfg.siteKey, "intake_upload", target);
      }).catch(function () { return ""; });
  }

  /* Step 1: scanning feedback */
  function scanning() {
    results.innerHTML = "";
    say("");
    var wrap = el("div", "pm-scan");
    var frame = el("div", "pm-scan-frame");
    var img = el("img", "pm-thumb");
    img.src = photoUrl;
    img.alt = "Your photo";
    frame.appendChild(img);
    frame.appendChild(el("div", "pm-scan-line"));
    wrap.appendChild(frame);
    var steps = el("ol", "pm-steps");
    ["Looking at your part\u2026", "Searching the catalog\u2026"].forEach(function (t, i) {
      var li = el("li", i === 0 ? "is-active" : "", t);
      steps.appendChild(li);
    });
    wrap.appendChild(steps);
    results.appendChild(wrap);
    return setTimeout(function () {
      var lis = steps.querySelectorAll("li");
      if (lis.length === 2) { lis[0].className = "is-done"; lis[1].className = "is-active"; }
    }, 1400);
  }

  /* Step 2: results with match cards */
  function showUnsafe(u) {
    results.innerHTML = "";
    say("");
    var card = el("div", "pm-card");
    card.setAttribute("role", "status");
    card.appendChild(el("p", "pm-final-title", u.title || "We can't make this one safely"));
    if (u.reason) card.appendChild(el("p", "pm-card-model", u.reason));
    if (u.suggestion) card.appendChild(el("p", "pm-card-model", u.suggestion));
    results.appendChild(card);
  }

  function printYourselfLink(u) {
    var a = el("a", "btn-primary pm-make", "Print it yourself");
    a.href = u.print_yourself_url;
    a.target = "_blank";
    a.rel = "noopener";
    a.style.background = "#F6821F";
    a.style.color = "#06060E";
    return a;
  }

  function showPrintYourself(u) {
    results.innerHTML = "";
    say("");
    var card = el("div", "pm-card");
    card.setAttribute("role", "status");
    card.appendChild(el("p", "pm-card-model", u.message || u.error || ""));
    card.appendChild(printYourselfLink(u));
    results.appendChild(card);
  }

  function show(data) {
    lastData = data;
    results.innerHTML = "";
    if (data.unsafe) { showUnsafe(data.unsafe); return; }
    if (data.licence === "home-print-only") { showPrintYourself(data); return; }
    if (data.not_a_part) {
      var np = el("div", "pm-card");
      np.setAttribute("role", "status");
      np.appendChild(el("p", "pm-final-title", data.not_a_part.title || "This doesn't look like a broken part"));
      np.appendChild(el("p", "pm-card-model", data.not_a_part.message || ""));
      var desc = el("a", "btn-primary", "Describe the part instead");
      desc.href = "/parts/search";
      np.appendChild(desc);
      results.appendChild(np);
      say("This doesn't look like a broken household part.");
      return;
    }
    var matches = data.matches || [];
    var closest = !matches.length && Array.isArray(data.closest) ? data.closest : [];
    var list = matches.length ? matches : closest;
    say(matches.length ? "Found " + matches.length + (matches.length === 1 ? " match" : " matches") : "No exact match yet \u2014 here is the closest we have");
    var head = el("div", "pm-result-head");
    if (photoUrl) {
      var img = el("img", "pm-thumb pm-thumb-sm");
      img.src = photoUrl;
      img.alt = "Your photo";
      head.appendChild(img);
    }
    head.appendChild(el("p", "pm-guess", (data.voice ? "You described: " : "Looks like: ") + data.description));
    results.appendChild(head);
    if (data.note) results.appendChild(el("p", "photo-match-note", data.note));

    if (!matches.length && closest.length) {
      results.appendChild(el("p", "pm-guess", "Closest we have"));
    }

    var geoBox = el("div", "pm-geo");
    var geoLab = el("label", null, "Your postal / ZIP code (optional — starts searching makers as soon as you pick)");
    geoLab.htmlFor = "pmGeoPostal";
    var geoInp = el("input");
    geoInp.id = "pmGeoPostal"; geoInp.type = "text"; geoInp.maxLength = 30;
    geoInp.autocomplete = "postal-code"; geoInp.placeholder = "e.g. 10115 DE or 78701 US";
    if (geoArea) geoInp.value = geoArea;
    geoInp.addEventListener("input", function () { geoArea = geoInp.value.trim(); });
    geoBox.appendChild(geoLab); geoBox.appendChild(geoInp);
    results.appendChild(geoBox);
    loadGeo().then(function (a) { if (a && !geoInp.value) { geoInp.value = a; geoArea = a; } });

    var cards = el("div", "pm-cards");
    list.forEach(function (m, i) {
      var card = el("div", "pm-card");
      var a = el("a", "pm-card-title", m.title);
      a.href = m.url;
      card.appendChild(a);
      if (m.licence === "home-print-only") {
        card.appendChild(el("p", "pm-card-model", m.message));
        card.appendChild(printYourselfLink(m));
        cards.appendChild(card);
        return;
      }
      if (m.model) card.appendChild(el("p", "pm-card-model", "Model: " + m.model.title + " by " + m.model.designer));
      var b = el("button", matches.length ? "btn-primary pm-make" : "btn-ghost pm-make", "Make this part");
      b.type = "button";
      b.addEventListener("click", function () { finalStep(m, i); });
      card.appendChild(b);
      if (window.EmitRunEstimate) { var ep = el("div", null, ""); ep.innerHTML = window.EmitRunEstimate.html(m.slug); card.appendChild(ep.firstChild); }
      cards.appendChild(card);
    });
    if (list.length) results.appendChild(cards);
    if (data.clarify && data.clarify.options && data.clarify.options.length > 1 && !data._clarified) {
      var box = el("div", "pm-card pm-clarify");
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", "One quick question");
      box.appendChild(el("p", "pm-final-title", data.clarify.question));
      var source = data.voice ? "voice" : "photo";
      function report(kind, label) {
        try {
          var fd = new FormData();
          fd.append("kind", kind);
          fd.append("source", source);
          fd.append("label", String(label || "").slice(0, 80));
          fetch("/api/match-outcome", { method: "POST", body: fd });
        } catch (e) {}
      }
      data.clarify.options.forEach(function (o) {
        var b = el("button", "btn-ghost", o.label);
        b.type = "button";
        b.addEventListener("click", function () {
          report("clarify_chosen", o.label || o.slug);
          var copy = {};
          for (var k in data) copy[k] = data[k];
          var pool = (data.matches && data.matches.length ? data.matches : data.closest) || [];
          var chosen = pool.filter(function (m) { return m.slug === o.slug; });
          var rest = pool.filter(function (m) { return m.slug !== o.slug; });
          copy.matches = chosen.concat(rest);
          copy.closest = [];
          copy._clarified = true;
          copy.clarify = null;
          show(copy);
        });
        box.appendChild(b);
      });
      var noneBtn = el("button", "btn-ghost", data.clarify.none || "None of these");
      noneBtn.type = "button";
      noneBtn.addEventListener("click", function () {
        report("clarify_none", data.description || "");
        box.remove();
      });
      box.appendChild(noneBtn);
      results.insertBefore(box, cards);
    }

    var none = el("button", matches.length ? "btn-ghost pm-none" : "btn-primary pm-none", data.voice ? "None of these \u2014 request this part" : "None of these \u2014 request with my photo");
    none.type = "button";
    none.addEventListener("click", function () { finalStep(null, -1); });
    results.appendChild(none);
    if (!matches.length) {
      results.appendChild(el("p", "photo-match-note", data.voice ? "A local maker can model this from your description." : "A local maker can model this from your photo."));
    }
    if (data.emailed) results.appendChild(el("p", "photo-match-note", "We also emailed these matches to you."));
  }

  /* Steps 3-5: inline final step */
  function finalStep(match, idx) {
    if (match && match.licence === "home-print-only") { showPrintYourself(match); return; }
    results.innerHTML = "";
    say("");
    var panel = el("div", "pm-final");
    var back = el("button", "pm-back", "\u2190 Back to matches");
    back.type = "button";
    back.addEventListener("click", function () { if (lastData) show(lastData); });
    panel.appendChild(back);

    var stage = el("div", "pm-stage");
    var view = el("div", "pm-preview");
    // Real 3D spin only when the server offers a hosted STL for a free-to-use model (m.stl). Otherwise a gentle tilt preview.
    var tilt = el("div", "pm-tilt");
    var pic = el("img");
    if (photoUrl) {
      pic.src = photoUrl;
      pic.alt = "Your photo of the broken part";
      tilt.appendChild(pic);
    } else {
      view.hidden = true;
    }
    view.appendChild(tilt);
    stage.appendChild(view);
    var info = el("div", "pm-final-info");
    if (match) {
      info.appendChild(el("p", "pm-final-title", match.title));
      if (match.model) {
        var credit = el("p", "pm-credit");
        var link = el("a", null, match.model.title);
        link.href = match.model.url;
        link.target = "_blank";
        link.rel = "nofollow noopener";
        credit.appendChild(document.createTextNode("Model: "));
        credit.appendChild(link);
        credit.appendChild(document.createTextNode(" by " + match.model.designer + " \u00b7 " + match.model.license + (match.model.commercial_ok ? "" : " (personal use only)")));
        info.appendChild(credit);
      }
    } else {
      info.appendChild(el("p", "pm-final-title", photoUrl ? "Your part, from your photo" : "Your part, from your description"));
      info.appendChild(el("p", "pm-credit", "We think this is: " + (lastData ? lastData.description : "")));
    }
    info.appendChild(el("p", "pm-attached", photoUrl ? "\u2713 Your photo and description are attached. Nothing to retype." : "\u2713 Your description is attached. Nothing to retype."));
    stage.appendChild(info);
    panel.appendChild(stage);

    var form = el("form", "pm-form");
    form.noValidate = true;
    var when = el("fieldset", "pm-when");
    when.appendChild(el("legend", null, "When do you need it?"));
    [["asap", "As soon as possible"], ["this_week", "This week"], ["no_rush", "No rush"]].forEach(function (o, i) {
      var id = "pmWhen" + i;
      var lab = el("label", "pm-pill");
      var r = el("input");
      r.type = "radio"; r.name = "pm_when"; r.value = o[0]; r.id = id;
      if (i === 0) r.checked = true;
      lab.appendChild(r);
      lab.appendChild(el("span", null, o[1]));
      when.appendChild(lab);
    });
    form.appendChild(when);
    form.appendChild(el("p", "pm-hint", "Same day where available. This is an unpaid early-access request, not an order."));

    function field(id, label, type, attrs) {
      var w = el("div", "pm-field");
      var l = el("label", null, label);
      l.htmlFor = id;
      var inp = el("input");
      inp.id = id; inp.type = type;
      for (var k in attrs) inp.setAttribute(k, attrs[k]);
      w.appendChild(l); w.appendChild(inp);
      form.appendChild(w);
      return inp;
    }
    var postal = field("pmPostal", "Postal / ZIP code", "text", { maxlength: "30", required: "required", autocomplete: "postal-code" });
    if (geoArea) postal.value = geoArea;
    var earlyNote = el("p", "pm-early-pill");
    earlyNote.hidden = true;
    form.insertBefore(earlyNote, form.firstChild);
    var draftState = { id: null, token: null };
    if (postal.value.trim()) {
      var desc0 = (lastData && lastData.description) || "Photo request";
      fetch("/api/early-search", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          project: (match ? match.title : desc0).slice(0, 160),
          chosen_part: match && match.slug ? match.slug : undefined,
          region: postal.value.trim().slice(0, 120),
          model_url: match && match.model && match.model.url ? match.model.url : undefined,
          file_details: "Early photo request: " + desc0
        })
      }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (d) {
        if (d && d.code === "home_print_only") { showPrintYourself(d); return; }
        if (d && d.ok && d.draft_id && d.draft_token) {
          draftState.id = d.draft_id;
          draftState.token = d.draft_token;
          earlyNote.textContent = "Searching nearby online makers while you finish\u2026";
          earlyNote.hidden = false;
        }
      }).catch(function () {});
    }
    var mail = field("pmEmail", "Email", "email", { maxlength: "254", required: "required", autocomplete: "email" });
    if (email && email.value.trim()) mail.value = email.value.trim();
    var noteW = el("div", "pm-field");
    var noteL = el("label", null, "Note (optional)");
    noteL.htmlFor = "pmNote";
    var note = el("textarea");
    note.id = "pmNote"; note.rows = 2; note.maxLength = 500;
    noteW.appendChild(noteL); noteW.appendChild(note);
    form.appendChild(noteW);

    var termsW = el("label", "pm-terms");
    var terms = el("input");
    terms.type = "checkbox"; terms.id = "pmTerms";
    termsW.appendChild(terms);
    var ts = el("span");
    ts.appendChild(document.createTextNode("I accept the "));
    var tl = el("a", null, "early-access pilot terms");
    tl.href = "/terms"; tl.target = "_blank"; tl.rel = "noopener";
    ts.appendChild(tl);
    ts.appendChild(document.createTextNode("."));
    termsW.appendChild(ts);
    form.appendChild(termsW);

    var tsDiv = el("div");
    tsDiv.id = "pmReqTurnstile";
    form.appendChild(tsDiv);
    if (window.EmitRunEstimate) { var estBox = el("div", null, ""); estBox.innerHTML = window.EmitRunEstimate.html(match && match.slug); form.appendChild(estBox.firstChild); }
    var submit = el("button", "btn-primary pm-submit", "Request a nearby maker");
    submit.type = "submit";
    form.appendChild(submit);
    var msg = el("p", "pm-msg");
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    form.appendChild(msg);
    panel.appendChild(form);
    results.appendChild(panel);
    panel.scrollIntoView({ block: "nearest", behavior: "smooth" });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var pc = postal.value.trim(), em = mail.value.trim();
      if (!pc) { msg.textContent = "Please enter your postal / ZIP code."; postal.focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg.textContent = "Please enter a valid email address."; mail.focus(); return; }
      if (!terms.checked) { msg.textContent = "Please accept the early-access pilot terms."; terms.focus(); return; }
      var chosen = form.querySelector('input[name="pm_when"]:checked');
      var desc = (lastData && lastData.description) || "Photo request";
      var details = [photoUrl ? "Photo request from the homepage." : "Voice description from the homepage.", (photoUrl ? "AI description: " : "Description: ") + desc];
      if (match) {
        details.push("Chosen part: " + match.title + " (" + match.url + ")");
        if (match.model) details.push("Model: " + match.model.title + " by " + match.model.designer + ", " + match.model.license + " (" + match.model.url + ")");
      } else details.push("Chosen part: none of the suggestions.");
      if (note.value.trim()) details.push("Note: " + note.value.trim());
      var payload = {
        role: "buyer", contact: em, website_url: "", pilot_terms_accepted: true,
        data: {
          project: (match ? match.title : desc).slice(0, 160),
          needed_within: chosen ? chosen.value : "asap",
          region: pc.slice(0, 120),
          file_details: details.join("\n").slice(0, 1000)
        }
      };
      // Confirmed match: send the photo's fingerprint (not the photo) so the matcher learns this part.
      if (match && match.slug && lastData && typeof lastData.learn_vec === "string") {
        payload.data.chosen_part = match.slug;
        payload.data.learn_vec = lastData.learn_vec;
      }
      if (draftState.id && draftState.token) {
        payload.data.draft_id = draftState.id;
        payload.data.draft_token = draftState.token;
      }
      submit.disabled = true;
      msg.textContent = "Sending your request\u2026";
      uploadToken().then(function (t) {
        var fd = new FormData();
        fd.append("payload", JSON.stringify(payload));
        if (photoBlob) fd.append("photo", photoBlob, "photo.jpg");
        if (t) fd.append("cf-turnstile-response", t);
        return fetch("/api/intake", { method: "POST", headers: { Accept: "application/json" }, body: fd });
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) { return { status: r.status, body: j }; });
      }).then(function (res) {
        var b = res.body || {};
        var saved = (res.status === 201 && b.ok && b.id) || (res.status === 503 && b.saved === true && b.id);
        if (!saved) {
          if (b.code === "unsafe_part" && b.unsafe) { showUnsafe(b.unsafe); return; }
          if (b.code === "home_print_only") { showPrintYourself(b); return; }
          submit.disabled = false;
          msg.textContent = b.error || "Could not send your request. Please try again.";
          return;
        }
        results.innerHTML = "";
        say("");
        var done = el("div", "pm-done");
        done.appendChild(el("div", "pm-done-check", "\u2713"));
        done.appendChild(el("h3", null, "Your request is in!"));
        done.appendChild(el("p", "pm-done-ref", "Reference: " + b.id));
        done.appendChild(el("p", null, "We've emailed you a confirmation."));
        if (b.saved === true && b.file && b.file.stored === false) done.appendChild(el("p", "pm-hint", "Your request was saved, but the photo could not be stored this time."));
        done.appendChild(el("p", "pm-hint", "Unpaid early-access pilot: nothing is ordered and nothing is charged."));
        if (b.status_url && window.EmitRunLiveStatus) {
          try {
            var su = new URL(b.status_url, location.origin);
            var live = el("div", null, "");
            live.dataset.ref = su.searchParams.get("r") || "";
            live.dataset.token = su.searchParams.get("t") || "";
            done.appendChild(live);
            window.EmitRunLiveStatus.mount(live);
          } catch (e) {}
        }
        results.appendChild(done);
        done.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }).catch(function () {
        submit.disabled = false;
        msg.textContent = "Could not send your request. Please check your connection and try again.";
      });
    });
  }

  var uploadInput = document.getElementById("photoMatchUpload");
  var photoSeq = 0;
  function handlePhoto(file) {
    if (!file) return;
    var seq = ++photoSeq;
    photoBlob = null;
    photoUrl = null;
    lastData = null;
    results.innerHTML = "";
    say("Preparing your photo\u2026");
    shrink(file).then(function (blob) {
      photoBlob = blob;
      return dataUrl(blob).then(function (u) {
      photoUrl = u;
      var timer = scanning();
      return token().then(function (t) {
        var fd = new FormData();
        fd.append("photo", blob, "photo.jpg");
        fd.append("cf-turnstile-response", t);
        if (email && email.value.trim()) fd.append("email", email.value.trim());
        return fetch("/api/photo-match", { method: "POST", body: fd });
      }).then(function (r) {
        clearTimeout(timer);
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (seq !== photoSeq) return;
          if (data && data.ok) show(data);
          else if (data && data.error && r.status < 500 && r.status !== 429) { results.innerHTML = ""; say(data.error); }
          else fallback(data && data.message);
        });
      });
      });
    }, function () {
      fallback("We couldn't prepare this photo, so it was not sent. Please try another photo or type what's broken.");
      return null;
    }).catch(function () { fallback(); }).then(function () { input.value = ""; if (uploadInput) uploadInput.value = ""; });
  }
  input.addEventListener("change", function () { handlePhoto(input.files && input.files[0]); });
  if (uploadInput) uploadInput.addEventListener("change", function () { handlePhoto(uploadInput.files && uploadInput.files[0]); });
  window.EmitRunPhoto = {
    photo: handlePhoto,
    voiceStart: function () { ++photoSeq; },
    voice: function (data) {
      ++photoSeq;
      photoBlob = null;
      photoUrl = null;
      show(data);
    }
  };

  /* Prefill the request form when arriving from "Request this part". */
  try {
    var part = new URLSearchParams(location.search).get("part");
    var field = document.getElementById("buyerProject");
    if (part && field && !field.value) field.value = part.slice(0, 160);
  } catch (e) {}
})();

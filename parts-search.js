// Instant client-side parts search on /parts/. Without JS the form goes to /parts/search?q=.
// A search with no match is counted once, anonymously, by requesting /parts/search in the background.
(function () {
  var form = document.querySelector("form.parts-search");
  var input = document.getElementById("parts-q");
  var out = document.getElementById("parts-results");
  if (!form || !input || !out || !window.fetch) return;
  var lists = document.querySelectorAll("[data-parts-list]");
  var parts = null;
  var logged = {};
  var timer = null;
  var STOP = " the and for with can get made make where how who you your near nearby local small plastic part parts broken broke break missing replacement replace repair fix printed print printing need want find buy new one that this from have has was are not any ";

  function load() {
    if (parts) return Promise.resolve(parts);
    return fetch("/data/parts.json", { credentials: "omit" }).then(function (r) { return r.json(); }).then(function (d) {
      parts = (d && d.parts) || [];
      return parts;
    });
  }

  function search(q) {
    q = String(q || "").toLowerCase().replace(/[^a-z0-9\s-]/g, " ").trim();
    if (!q) return null;
    var words = q.split(/\s+/).filter(function (w) { return w.length > 2 && STOP.indexOf(" " + w + " ") < 0; });
    if (!words.length) return parts.slice();
    var scored = [];
    parts.forEach(function (p) {
      var kws = p.keywords || [];
      var hay = [p.name, p.summary].concat(kws).join(" ").toLowerCase();
      var score = 0;
      kws.forEach(function (k) { if (q.indexOf(k) >= 0) score += 3; });
      words.forEach(function (w) { if (hay.indexOf(w) >= 0) score += 1; });
      if (score > 0) scored.push({ p: p, score: score });
    });
    scored.sort(function (a, b) { return b.score - a.score; });
    return scored.map(function (x) { return x.p; });
  }

  function show(q, matches) {
    out.textContent = "";
    var hide = matches === null;
    out.hidden = hide;
    for (var i = 0; i < lists.length; i++) {
      var h = lists[i].previousElementSibling;
      lists[i].hidden = !hide;
      if (h && /^H2$/.test(h.tagName) && /parts/i.test(h.textContent)) h.hidden = !hide;
    }
    if (hide) return;
    if (matches.length) {
      var p = document.createElement("p");
      p.textContent = matches.length + (matches.length === 1 ? " part page" : " part pages") + " for \u201c" + q + "\u201d:";
      var ul = document.createElement("ul");
      matches.forEach(function (m) {
        var li = document.createElement("li");
        var a = document.createElement("a");
        a.href = "/parts/" + encodeURIComponent(m.slug);
        a.textContent = m.name.charAt(0).toUpperCase() + m.name.slice(1);
        li.appendChild(a);
        li.appendChild(document.createTextNode(": " + m.summary));
        ul.appendChild(li);
      });
      out.appendChild(p);
      out.appendChild(ul);
    } else {
      var box = document.createElement("div");
      box.className = "legal-banner";
      box.setAttribute("role", "note");
      var strong = document.createElement("strong");
      strong.textContent = "We don't have this part page yet \u2014 tell us what you need.";
      box.appendChild(strong);
      box.appendChild(document.createTextNode(" A photo and the model number are enough, no 3D file needed."));
      var link = document.createElement("p");
      var cta = document.createElement("a");
      cta.className = "btn-primary";
      cta.href = "/#intake?tab=buyer";
      cta.textContent = "Tell us what you need";
      link.appendChild(cta);
      out.appendChild(box);
      out.appendChild(link);
      var key = q.toLowerCase().trim();
      if (key.length >= 3 && !logged[key]) {
        logged[key] = true;
        fetch("/parts/search?q=" + encodeURIComponent(q.slice(0, 80)), { credentials: "omit" }).catch(function () {});
      }
    }
  }

  function run() {
    var q = input.value;
    if (!q.trim()) { show(q, null); return; }
    load().then(function () { show(q.trim(), search(q)); }).catch(function () {});
  }

  input.addEventListener("input", function () {
    clearTimeout(timer);
    timer = setTimeout(run, 250);
  });
  form.addEventListener("submit", function (e) {
    if (!parts && input.value.trim()) return; // fall back to the no-JS results page
    e.preventDefault();
    clearTimeout(timer);
    run();
  });
  load().catch(function () {});
})();

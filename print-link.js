// Progressive enhancement for /print: submits with fetch and shows the reference without leaving the page.
(function () {
  var form = document.querySelector("[data-print-form]");
  var out = document.querySelector("[data-print-result]");
  if (!form || !out || !window.fetch) return;
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var fd = new FormData(form);
    var body = { channel: "print_link" };
    ["part_description", "area", "contact", "model_url", "measurements_mm", "quantity"].forEach(function (k) {
      var v = (fd.get(k) || "").toString().trim();
      if (v) body[k] = v;
    });
    var btn = form.querySelector("button[type=submit]");
    if (btn) btn.disabled = true;
    fetch("/api/agent/request", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
      .then(function (res) {
        out.hidden = false;
        out.textContent = "";
        if (!res.ok || !res.j.reference) {
          var p = document.createElement("p");
          p.textContent = res.j.error || "Could not save the request right now.";
          out.appendChild(p);
          return;
        }
        var h = document.createElement("p");
        h.textContent = "Request received. Your reference: " + res.j.reference;
        out.appendChild(h);
        var a = document.createElement("a");
        a.href = "/api/agent/request/" + encodeURIComponent(res.j.reference);
        a.textContent = "Check the status of this request";
        out.appendChild(a);
        if (res.j.model_license_note) {
          var n = document.createElement("p");
          n.textContent = res.j.model_license_note;
          out.appendChild(n);
        }
        form.hidden = true;
      })
      .catch(function () { HTMLFormElement.prototype.submit.call(form); })
      .then(function () { if (btn) btn.disabled = false; });
  });
})();

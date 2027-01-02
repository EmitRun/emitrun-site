(function () {
  var btn = document.getElementById("aiDesignBtn");
  if (!btn) return;
  var msg = document.getElementById("aiDesignMsg");
  btn.addEventListener("click", function () {
    btn.disabled = true;
    if (msg) msg.textContent = "Designing from the buyer photo…";
    fetch("/api/ai-design?action=retry-claim&t=" + encodeURIComponent(btn.getAttribute("data-claim") || ""), { method: "POST" })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (d) {
        if (d && d.ok && d.mesh_url) {
          if (msg) msg.innerHTML = 'AI design draft is ready. <a href="' + d.mesh_url + '">Download the draft</a>';
        } else if (msg) msg.textContent = (d && d.error) || "Could not design this part.";
        btn.disabled = false;
      })
      .catch(function () { if (msg) msg.textContent = "Could not design this part."; btn.disabled = false; });
  });
})();

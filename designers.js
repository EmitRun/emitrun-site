// /designers: copy buttons and the Print nearby link generator. No tracking.
(function () {
  var ALLOWED = [/^https:\/\/(www\.)?printables\.com\/model\/[A-Za-z0-9][A-Za-z0-9._-]*\/?$/, /^https:\/\/(www\.)?thingiverse\.com\/thing:\d+\/?$/];
  function copy(text, status) {
    function done(ok) { if (status) status.textContent = ok ? "Copied." : "Select the text and copy it."; }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(false); });
    else done(false);
  }
  document.querySelectorAll("[data-copy]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var box = document.querySelector('[data-box="' + btn.getAttribute("data-copy") + '"]');
      if (box) copy(box.value, btn.nextElementSibling);
    });
  });
  var form = document.querySelector("[data-link-generator]");
  if (!form) return;
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    var url = (form.elements.model.value || "").trim();
    var err = document.querySelector("[data-link-error]");
    var out = document.querySelector("[data-link-output]");
    if (!ALLOWED.some(function (re) { return re.test(url); })) {
      out.hidden = true;
      err.textContent = "Please paste a public model page link from printables.com/model/... or thingiverse.com/thing:...";
      return;
    }
    err.textContent = "";
    document.querySelector("[data-generated]").value = "Print this nearby: https://emitrun.com/print?model=" + url;
    out.hidden = false;
  });
  var cg = document.querySelector("[data-copy-generated]");
  if (cg) cg.addEventListener("click", function () { copy(document.querySelector("[data-generated]").value, cg.nextElementSibling); });
})();

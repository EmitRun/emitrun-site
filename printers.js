(function () {
  var q = document.getElementById("printer-q");
  var process = document.getElementById("printer-process");
  var cards = Array.prototype.slice.call(document.querySelectorAll("[data-printer]"));
  var count = document.getElementById("printer-count");
  var empty = document.getElementById("printer-empty");
  var bar = document.getElementById("printer-selection");
  function filter() {
    var terms = q.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    var shown = 0;
    cards.forEach(function (card) {
      var text = card.getAttribute("data-search");
      var visible = (!process.value || card.getAttribute("data-process") === process.value) &&
        terms.every(function (t) { return text.indexOf(t) >= 0; });
      card.hidden = !visible;
      if (visible) shown++;
    });
    count.textContent = shown + (shown === 1 ? " printer" : " printers");
    empty.hidden = shown !== 0;
  }
  q.addEventListener("input", filter);
  process.addEventListener("change", filter);
  var params = new URLSearchParams(location.search);
  if (params.get("q")) q.value = params.get("q");
  document.querySelectorAll("[data-select-printer]").forEach(function (box) {
    box.addEventListener("change", function () {
      var ids = Array.prototype.slice.call(document.querySelectorAll("[data-select-printer]:checked")).map(function (x) { return x.value; });
      if (ids.length > 18) {
        box.checked = false;
        ids = ids.filter(function (id) { return id !== box.value; });
      }
      bar.hidden = ids.length === 0;
      document.getElementById("printer-selection-text").textContent = ids.length + " selected";
      var p = new URLSearchParams();
      ids.forEach(function (id) { p.append("printer", id); });
      document.getElementById("printer-selection-go").href = "/?" + p.toString() + "#intake?tab=maker";
    });
  });
  filter();
})();

(function () {
  var card = document.querySelector(".job-card");
  if (!card) return;
  var photo = card.querySelector(".job-photo");
  var fileBox = card.querySelector(".job-file-preview");
  card.querySelectorAll("[data-show]").forEach(function (btn) {
    btn.addEventListener("click", function () {
      var showFile = btn.getAttribute("data-show") === "file";
      if (photo) photo.hidden = showFile;
      if (fileBox) fileBox.hidden = !showFile;
    });
  });
})();

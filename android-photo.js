(function () {
  if (!/Android/i.test(navigator.userAgent || "")) return;

  var active = null;
  function close() {
    if (!active) return;
    var previous = active;
    active = null;
    previous.overlay.hidden = true;
    var trigger = previous.trigger;
    if (trigger.id === "heroSnap") {
      try { trigger.focus({ preventScroll: true }); } catch (e) {}
    } else {
      trigger.focus({ preventScroll: true });
    }
  }

  [["heroSnap", "photoMatchInput"], ["makerSnapBtn", "makerSnapInput"]].forEach(function (pair) {
    var trigger = document.getElementById(pair[0]);
    var original = document.getElementById(pair[1]);
    if (!trigger || !original) return;

    var overlay = document.createElement("div");
    overlay.className = "android-photo-overlay";
    overlay.hidden = true;
    var sheet = document.createElement("div");
    sheet.className = "android-photo-sheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    sheet.setAttribute("aria-label", pair[0] === "heroSnap" ? "Add a photo" : "Add a printer photo");
    overlay.appendChild(sheet);

    var title = document.createElement("p");
    title.className = "android-photo-title";
    title.textContent = sheet.getAttribute("aria-label");
    sheet.appendChild(title);

    [[" Camera", "📷 Take photo", true], [" Gallery", "🖼 Choose from gallery", false]].forEach(function (option, i) {
      var input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.hidden = true;
      input.id = pair[1] + (option[2] ? "AndroidCamera" : "AndroidGallery");
      if (option[2]) input.setAttribute("capture", "environment");
      document.body.appendChild(input);

      var label = document.createElement("label");
      label.className = "android-photo-option";
      label.htmlFor = input.id;
      label.textContent = option[1];
      label.tabIndex = 0;
      label.setAttribute("role", "button");
      label.addEventListener("keydown", function (e) {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          input.click();
          hide();
        }
      });
      label.addEventListener("click", function () {
        // Keep the label in place until the browser activates its file input.
        setTimeout(hide, 0);
      });
      sheet.appendChild(label);
      input.addEventListener("change", function () {
        var file = input.files && input.files[0];
        if (!file) return;
        hide();
        if (pair[0] === "heroSnap" && window.EmitRunPhoto) {
          window.EmitRunPhoto.photo(file);
        } else {
          var dt = new DataTransfer();
          dt.items.add(file);
          original.files = dt.files;
          original.dispatchEvent(new Event("change", { bubbles: true }));
        }
        input.value = "";
      });
    });

    var cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "android-photo-option android-photo-cancel";
    cancel.textContent = "Cancel";
    cancel.addEventListener("click", close);
    sheet.appendChild(cancel);
    document.body.appendChild(overlay);

    function hide() {
      overlay.hidden = true;
      if (active && active.overlay === overlay) active = null;
    }
    function open(e) {
      e.preventDefault();
      e.stopPropagation();
      hideOthers();
      overlay.hidden = false;
      active = { overlay: overlay, trigger: trigger };
      sheet.querySelector(".android-photo-option").focus({ preventScroll: true });
    }
    trigger.addEventListener("click", open);
    // Retry buttons elsewhere in the printer flow open the original input.
    original.addEventListener("click", function (e) {
      if (e.isTrusted && e.target !== original) return;
      open(e);
    });
    overlay.addEventListener("click", function (e) {
      if (e.target === overlay) close();
    });
  });

  function hideOthers() {
    if (active) active.overlay.hidden = true;
    active = null;
  }
  document.addEventListener("keydown", function (e) {
    if (!active) return;
    if (e.key === "Escape" || e.key === "Esc") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      var items = Array.prototype.slice.call(active.overlay.querySelectorAll(".android-photo-option"));
      var first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });
})();

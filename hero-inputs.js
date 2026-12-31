(function () {
  var hero = document.getElementById("photoMatch");
  if (!hero || !window.EmitRunPhoto) return;
  var $ = function (id) { return document.getElementById(id); };
  var phone = $("heroPhone");
  var phonePanel = $("heroPhonePanel");
  var dragDepth = 0;
  var ua = navigator.userAgent || "";
  var handheld = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var desktop = !handheld || Boolean(window.matchMedia && window.matchMedia("(any-hover: hover) and (any-pointer: fine)").matches);
  var fromPhoneLink = false;
  try { fromPhoneLink = new URLSearchParams(location.search).get("snap") === "1"; } catch (e) {}

  function announce(text) { $("photoMatchStatus").textContent = text; }
  function useFile(file) {
    if (!file) return;
    if (phonePanel) phonePanel.hidden = true;
    if (phone) phone.setAttribute("aria-expanded", "false");
    var voice = $("voiceDescribe");
    if (voice && window.EmitRunVoice) window.EmitRunVoice.close();
    window.EmitRunPhoto.photo(file);
  }

  if (desktop && phone) phone.hidden = false;
  var describeToggle = $("heroDescribeToggle");
  var describeBox = $("heroDescribeBox");
  var phoneClose = $("heroPhoneClose");

  function setPhone(open, returnFocus) {
    if (!phonePanel || !phone) return;
    if (open) {
      var qr = $("heroPhoneQr");
      if (!qr.getAttribute("src")) qr.src = "/phone-snap-qr.svg";
    }
    phonePanel.hidden = !open;
    phone.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open && returnFocus) phone.focus();
  }
  function setDescribe(open, returnFocus) {
    if (!describeBox || !describeToggle) return;
    describeBox.hidden = !open;
    describeToggle.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      var field = $("heroDescribeInput");
      if (field) field.focus({ preventScroll: true });
    } else {
      document.dispatchEvent(new Event("emitrun:describe-close"));
      if (window.EmitRunVoice) window.EmitRunVoice.close();
      if (returnFocus) describeToggle.focus();
    }
  }
  if (describeToggle && describeBox) describeToggle.addEventListener("click", function () {
    var open = describeBox.hidden;
    if (open) setPhone(false, false);
    setDescribe(open, !open);
  });
  if (phone) phone.addEventListener("click", function () {
    var open = phonePanel.hidden;
    if (open && describeBox && !describeBox.hidden) setDescribe(false, false);
    setPhone(open, false);
  });
  if (phoneClose) phoneClose.addEventListener("click", function () { setPhone(false, true); });
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape" && e.key !== "Esc") return;
    if (phonePanel && !phonePanel.hidden) setPhone(false, true);
    if (describeBox && !describeBox.hidden) setDescribe(false, true);
  });

  function hasFiles(e) {
    var types = e.dataTransfer && e.dataTransfer.types;
    return types && Array.prototype.indexOf.call(types, "Files") !== -1;
  }
  hero.addEventListener("dragenter", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    hero.classList.add("is-dropping");
  });
  hero.addEventListener("dragover", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  hero.addEventListener("dragleave", function () {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) hero.classList.remove("is-dropping");
  });
  hero.addEventListener("drop", function (e) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    hero.classList.remove("is-dropping");
    var files = e.dataTransfer.files;
    var file = files && files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) { announce("Please drop a photo, such as a JPEG, PNG or WebP image."); return; }
    useFile(file);
  });
  document.addEventListener("paste", function (e) {
    var items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (var i = 0; i < items.length; i++) {
      if (items[i].kind === "file" && /^image\//.test(items[i].type)) {
        var file = items[i].getAsFile();
        if (file) { e.preventDefault(); useFile(file); return; }
      }
    }
  });

  if (fromPhoneLink) {
    var prompt = $("heroSnapPrompt");
    if (prompt) prompt.hidden = false;
    hero.scrollIntoView({ block: "start" });
    var target = $("heroSnap");
    if (target) { try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); } }
  }
})();

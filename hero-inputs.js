(function () {
  var hero = document.getElementById("photoMatch");
  if (!hero || !window.EmitRunPhoto) return;
  var $ = function (id) { return document.getElementById(id); };
  var cameraInput = $("photoMatchInput"), uploadInput = $("photoMatchUpload");
  var webcam = $("heroWebcam"), phone = $("heroPhone");
  var panel = $("heroCameraPanel"), video = $("heroCameraVideo"), shot = $("heroCameraShot");
  var camStatus = $("heroCameraStatus"), snap = $("heroCameraSnap"), use = $("heroCameraUse"), retake = $("heroCameraRetake");
  var phonePanel = $("heroPhonePanel");
  var stream = null, captured = null, generation = 0, dragDepth = 0;
  var media = navigator.mediaDevices;
  var ua = navigator.userAgent || "";
  var handheld = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  var desktop = !handheld || Boolean(window.matchMedia && window.matchMedia("(any-hover: hover) and (any-pointer: fine)").matches);
  var fromPhoneLink = false;
  try { fromPhoneLink = new URLSearchParams(location.search).get("snap") === "1"; } catch (e) {}

  function announce(text) { $("photoMatchStatus").textContent = text; }
  function useFile(file) {
    if (!file) return;
    closeCamera();
    phonePanel.hidden = true;
    phone.setAttribute("aria-expanded", "false");
    var voice = $("voiceDescribe");
    if (voice && window.EmitRunVoice) window.EmitRunVoice.close();
    window.EmitRunPhoto.photo(file);
  }

  $("heroTakePhoto").addEventListener("click", function () {
    if (desktop && media && media.getUserMedia && !webcam.hidden) { openCamera(); return; }
    cameraInput.click();
  });
  $("heroUploadPhoto").addEventListener("click", function () { uploadInput.click(); });

  function stopStream() {
    if (stream) stream.getTracks().forEach(function (t) { t.stop(); });
    stream = null;
    video.srcObject = null;
  }
  function closeCamera() {
    generation++;
    stopStream();
    panel.hidden = true;
    captured = null;
    shot.removeAttribute("src");
    shot.hidden = true;
    video.hidden = false;
    snap.disabled = true;
  }
  function resetCameraControls() {
    captured = null;
    shot.removeAttribute("src");
    shot.hidden = true;
    video.hidden = false;
    snap.hidden = false;
    snap.disabled = true;
    use.hidden = true;
    retake.hidden = true;
  }
  function openCamera() {
    closeCamera();
    var mine = generation;
    panel.hidden = false;
    phonePanel.hidden = true;
    phone.setAttribute("aria-expanded", "false");
    resetCameraControls();
    camStatus.textContent = "Starting your camera…";
    media.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).then(function (s) {
      if (mine !== generation) { s.getTracks().forEach(function (t) { t.stop(); }); return; }
      stream = s;
      video.srcObject = s;
      var p = video.play();
      if (p && p.catch) p.catch(function () {});
      snap.disabled = false;
      camStatus.textContent = "Point the camera at the part, then press Snap.";
    }).catch(function (err) {
      if (mine !== generation) return;
      if (err && (err.name === "NotFoundError" || err.name === "OverconstrainedError")) webcam.hidden = true;
      camStatus.textContent = "The camera is blocked or unavailable. Allow camera access in your browser, or use Upload a photo.";
    });
  }
  webcam.addEventListener("click", openCamera);
  $("heroCameraClose").addEventListener("click", closeCamera);
  snap.addEventListener("click", function () {
    if (!stream || !video.videoWidth || !video.videoHeight) {
      camStatus.textContent = "The camera is still starting. Try again in a moment.";
      return;
    }
    var scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight));
    var c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(video.videoWidth * scale));
    c.height = Math.max(1, Math.round(video.videoHeight * scale));
    c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);
    var mine = generation;
    snap.disabled = true;
    c.toBlob(function (blob) {
      if (mine !== generation) return;
      if (!blob) { snap.disabled = false; camStatus.textContent = "Could not take the photo. Please try again."; return; }
      captured = new File([blob], "photo.jpg", { type: "image/jpeg" });
      shot.src = c.toDataURL("image/jpeg", 0.82);
      shot.hidden = false;
      video.hidden = true;
      snap.hidden = true;
      use.hidden = false;
      retake.hidden = false;
      stopStream();
      camStatus.textContent = "Use this photo or take another one.";
    }, "image/jpeg", 0.88);
  });
  retake.addEventListener("click", openCamera);
  use.addEventListener("click", function () { if (captured) useFile(captured); });

  function detectCamera() {
    if (!desktop || !media || !media.getUserMedia || !media.enumerateDevices) {
      webcam.hidden = true;
      return;
    }
    media.enumerateDevices().then(function (devices) {
      webcam.hidden = !devices.some(function (d) { return d.kind === "videoinput"; });
      $("heroTakePhoto").hidden = true;
    }).catch(function () {
      webcam.hidden = true;
      $("heroTakePhoto").hidden = true;
    });
  }

  if (desktop) {
    phone.hidden = false;
    $("heroDropHint").hidden = false;
    $("heroTakePhoto").hidden = true;
    detectCamera();
    if (media && media.addEventListener) media.addEventListener("devicechange", detectCamera);
  }

  phone.addEventListener("click", function () {
    var open = phonePanel.hidden;
    if (open) {
      closeCamera();
      var qr = $("heroPhoneQr");
      if (!qr.getAttribute("src")) qr.src = "/phone-snap-qr.svg";
    }
    phonePanel.hidden = !open;
    phone.setAttribute("aria-expanded", open ? "true" : "false");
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

  document.addEventListener("emitrun:voice-open", function () { closeCamera(); });
  window.addEventListener("pagehide", closeCamera);
  document.addEventListener("visibilitychange", function () {
    if (document.hidden && stream) closeCamera();
  });

  if (fromPhoneLink) {
    $("heroSnapPrompt").hidden = false;
    hero.scrollIntoView({ block: "start" });
    var target = $("heroTakePhoto").hidden ? uploadButton() : $("heroTakePhoto");
    try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
  }
  function uploadButton() { return $("heroUploadPhoto"); }
})();

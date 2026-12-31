/* Maker page controller: online switch + Web Push subscription + Home Screen link memory. */
(function () {
  "use strict";
  var STORE_KEY = "emitrun-maker-url";
  var redir = document.getElementById("makerRedirect");
  if (redir) {
    try {
      var saved = localStorage.getItem(STORE_KEY);
      if (saved && saved.indexOf("/maker?t=") === 0) { location.replace(saved); return; }
    } catch (e) {}
    return;
  }

  var app = document.getElementById("makerApp");
  if (!app) return;
  var token = app.dataset.token || "";
  var vapid = app.dataset.vapid || "";
  try { if (token) localStorage.setItem(STORE_KEY, "/maker?t=" + encodeURIComponent(token)); } catch (e) {}

  var onlineBtn = document.getElementById("mkOnlineBtn");
  var onlineText = document.getElementById("mkOnlineText");
  var pushBtn = document.getElementById("mkPushBtn");
  var pushText = document.getElementById("mkPushText");
  var msg = document.getElementById("mkMsg");

  var isOnline = app.dataset.online === "1";
  var onlineUntil = app.dataset.until || "";
  var pushEnabled = app.dataset.push === "1";

  function say(text) { if (msg) msg.textContent = text || ""; }

  function renderOnline() {
    if (isOnline) {
      var untilTxt = "";
      try { if (onlineUntil) untilTxt = " (until " + new Date(onlineUntil).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) + ")"; } catch (e) {}
      onlineText.textContent = "You are ONLINE" + untilTxt + ". Nearby jobs will ping you first.";
      onlineBtn.textContent = "Go offline";
      onlineBtn.className = "btn-ghost";
    } else {
      onlineText.textContent = "You are OFFLINE. Switch on when your printer is free.";
      onlineBtn.textContent = "I'm online (8 hours)";
      onlineBtn.className = "btn-primary";
    }
  }

  function renderPush() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      pushBtn.disabled = true;
      pushBtn.textContent = "Pop-ups need Home Screen app";
      pushText.textContent = "On iPhone, first tap Share -> Add to Home Screen in Safari, then open EmitRun from your Home Screen.";
      return;
    }
    if (pushEnabled) {
      pushText.textContent = "Phone pop-ups are ON for this device. You get alerts while you are online.";
      pushBtn.textContent = "Turn off phone pop-ups";
      pushBtn.className = "btn-ghost";
    } else {
      pushText.textContent = "Turn on notifications so nearby jobs pop up on your phone with sound.";
      pushBtn.textContent = "Turn on phone pop-ups";
      pushBtn.className = "btn-primary";
    }
  }

  function urlBase64ToUint8Array(base64String) {
    var padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    var raw = atob(base64);
    var out = new Uint8Array(raw.length);
    for (var i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  }

  function postState(body) {
    body.t = token;
    return fetch("/api/maker-state", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  onlineBtn.addEventListener("click", function () {
    onlineBtn.disabled = true;
    say("");
    postState({ action: "online", online: !isOnline }).then(function (res) {
      if (res && res.ok) {
        isOnline = !!res.online;
        onlineUntil = res.online_until || "";
        renderOnline();
      } else {
        say((res && res.error) || "Could not update online status.");
      }
    }).catch(function () {
      say("Could not reach the server.");
    }).then(function () { onlineBtn.disabled = false; });
  });

  pushBtn.addEventListener("click", function () {
    if (!vapid) { say("Push alerts are not configured yet."); return; }
    pushBtn.disabled = true;
    say("");
    navigator.serviceWorker.register("/sw.js").then(function (reg) {
      return navigator.serviceWorker.ready.then(function () { return reg; });
    }).then(function (reg) {
      if (pushEnabled) {
        return reg.pushManager.getSubscription().then(function (sub) {
          var ep = sub ? sub.endpoint : "";
          var p = sub ? sub.unsubscribe().catch(function () {}) : Promise.resolve();
          return p.then(function () { return postState({ action: "unsubscribe", endpoint: ep }); });
        }).then(function (res) {
          if (res && res.ok) { pushEnabled = false; renderPush(); say("Phone pop-ups turned off."); }
          else say((res && res.error) || "Could not turn off pop-ups.");
        });
      }
      return Notification.requestPermission().then(function (perm) {
        if (perm !== "granted") { say("Notifications were blocked. Allow them in your browser or phone settings."); return; }
        return reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapid) }).then(function (sub) {
          return postState({ action: "subscribe", subscription: sub.toJSON() });
        }).then(function (res) {
          if (res && res.ok) { pushEnabled = true; renderPush(); say("Phone pop-ups are on!"); }
          else say((res && res.error) || "Could not save notification subscription.");
        });
      });
    }).catch(function () {
      say("Could not turn on pop-ups on this browser. On iPhone, add EmitRun to your Home Screen first.");
    }).then(function () { pushBtn.disabled = false; });
  });

  renderOnline();
  renderPush();
})();

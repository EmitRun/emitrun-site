/* EmitRun service worker: handles Web Push job alerts for makers. */
self.addEventListener("install", function () {
  self.skipWaiting();
});

self.addEventListener("activate", function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "New job near you on EmitRun." };
  }
  var title = data.title || "New job near you";
  var options = {
    body: data.body || "Tap to view and accept this part request.",
    icon: "/icon-192.png",
    badge: "/favicon-32.png",
    tag: data.tag || "emitrun-job",
    renotify: true,
    silent: false,
    data: { url: data.url || "/maker" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  var target = (event.notification.data && event.notification.data.url) || "/maker";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (list) {
      for (var i = 0; i < list.length; i++) {
        var c = list[i];
        if (c.url === target && "focus" in c) return c.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow(target);
    })
  );
});

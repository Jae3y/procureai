// ProcureAI Service Worker: installable PWA lifecycle + Web Push delivery.
// Deliberately never caches authenticated pages or financial API responses on shared devices.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let data = { title: "ProcureAI", body: "You have an update on ProcureAI.", url: "/" };
  try {
    const parsed = event.data.json();
    data = {
      title: typeof parsed.title === "string" && parsed.title ? parsed.title : data.title,
      body: typeof parsed.body === "string" && parsed.body ? parsed.body : data.body,
      url: typeof parsed.url === "string" && parsed.url ? parsed.url : typeof parsed.href === "string" && parsed.href ? parsed.href : "/",
    };
  } catch {
    data.body = event.data.text() || data.body;
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icon-192",
      badge: "/icon-192",
      data: { url: data.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client && client.url.includes(self.location.origin)) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    }),
  );
});

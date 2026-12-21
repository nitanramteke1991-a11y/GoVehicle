/* GoVehicle Admin Web Push worker. Public Firebase web config only; never put service-account credentials here. */
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js");

firebase.initializeApp({
  apiKey: "AIzaSyC2anPZuFPXbpBwxG4x8VesS_wEHfnnGcw",
  authDomain: "govehicle-911c0.firebaseapp.com",
  projectId: "govehicle-911c0",
  storageBucket: "govehicle-911c0.firebasestorage.app",
  messagingSenderId: "88374430246",
  appId: "1:88374430246:web:75365946694cc367e174e7"
});

const messaging = firebase.messaging();
messaging.onBackgroundMessage(payload => {
  const data = payload && payload.data ? payload.data : {};
  const title = data.title || "GoVehicle · नवीन सूचना";
  const options = {
    body: data.body || "GoVehicle Admin मध्ये नवीन अपडेट आहे.",
    icon: "./icons/govehicle-icon.svg",
    badge: "./icons/govehicle-icon.svg",
    tag: data.tag || "govehicle-admin-update",
    data: { url: data.url || "./admin.html" },
    renotify: false
  };
  return self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data && event.notification.data.url || "./admin.html", self.location.origin).href;
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        client.navigate(target);
        return client.focus();
      }
    }
    return clients.openWindow(target);
  }));
});

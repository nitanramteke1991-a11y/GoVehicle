"use strict";
const CACHE_NAME = "govehicle-shell-v4";
const APP_SHELL = [
  "./",
  "./index.html",
  "./customer.html",
  "./driver.html",
  "./admin.html",
  "./style.css",
  "./app.js",
  "./booking-model.js",
  "./goods-vehicle-model.js",
  "./goods-customer.js",
  "./driver-application.js",
  "./fare-pricing.js",
  "./place-geocoding.js",
  "./live-tracking.js",
  "./admin-booking-details.js",
  "./share-ride.js",
  "./share-ride-app.js",
  "./return-ride.js",
  "./return-ride-app.js",
  "./firebase-config.js",
  "./test-firebase-config.js",
  "./manifest.webmanifest",
  "./manifest-customer.webmanifest",
  "./manifest-driver.webmanifest",
  "./manifest-admin.webmanifest",
  "./ui-translations.js?v=7",
  "./language.js?v=10",
  "./pwa-register.js",
  "./icons/govehicle-icon.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith("govehicle-") && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(fetch(request).then(response => {
      if (response && response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
      }
      return response;
    }).catch(async () => (await caches.match(request)) || caches.match("./index.html")));
    return;
  }

  const cachedPromise = caches.match(request, {ignoreSearch:true});
  const networkPromise = fetch(request).then(response => {
    if (response && response.ok && response.type === "basic") {
      const copy = response.clone();
      caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
    }
    return response;
  });
  event.waitUntil(networkPromise.catch(() => {}));
  event.respondWith(cachedPromise.then(cached => cached || networkPromise).catch(() => networkPromise));
});
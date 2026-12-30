
"use strict";

/* =========================================
   NEXUS AI
   SERVICE WORKER — VERSION 3.4.0
========================================= */

const CACHE_PREFIX = "nexus-ai-";
const CACHE_NAME = "nexus-ai-v3-7";

const APP_FILES = [
  "/",
  "/index.html",
  "/style.css",
  "/app.js",
  "/live-voice.js",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png"
];

/* INSTALL */

self.addEventListener("install", event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      // Do not activate an incomplete offline shell.
      await cache.addAll(APP_FILES);

      await self.skipWaiting();
    })()
  );
});

/* ACTIVATE */

self.addEventListener("activate", event => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();

      await Promise.all(
        keys
          .filter(key =>
            key.startsWith(CACHE_PREFIX) &&
            key !== CACHE_NAME
          )
          .map(key => caches.delete(key))
      );

      await self.clients.claim();
    })()
  );
});

/* FETCH */

self.addEventListener("fetch", event => {
  const request = event.request;

  if (request.method !== "GET") return;

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) return;

  // Never cache API requests.
  if (url.pathname.startsWith("/api/")) return;

  // HTML navigation: network first.
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        try {
          const response = await fetch(request);

          if (response.ok) {
            const cache = await caches.open(CACHE_NAME);
            await cache.put("/index.html", response.clone());
          }

          return response;
        } catch (error) {
          return (
            await caches.match("/index.html") ||
            Response.error()
          );
        }
      })()
    );

    return;
  }

  // Static assets: cache first.
  event.respondWith(
    (async () => {
      const cached = await caches.match(request);

      if (cached) return cached;

      try {
        const response = await fetch(request);

        if (response.ok && response.type === "basic") {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(request, response.clone());
        }

        return response;
      } catch (error) {
        return Response.error();
      }
    })()
  );
});

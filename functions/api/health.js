
"use strict";

/* =========================================
   NEXUS AI
   HEALTH API — VERSION 3.0
========================================= */

export async function onRequestGet() {
  return new Response(
    JSON.stringify({
      app: "NEXUS AI",
      version: "3.1.0",
      status: "online",
      api: "ready",
      provider: "hybrid",
      features: {
        chat: true,
        conversationHistory: true,
        personalMemory: true,
        imageUnderstanding: true,
        documentAttachments: true,
        mathRendering: true,
        voiceInput: true,
        pwa: true,
        offlineCache: true
      }
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff"
      }
    }
  );
}

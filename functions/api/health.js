
"use strict";

/* =========================================
   NEXUS AI
   HEALTH API — VERSION 4.0
   Compatible with SMART BALANCED ENGINE V8.0
========================================= */

const APP_VERSION = "4.0.0";
const ENGINE_VERSION = "8.0.0";
const ENGINE = "SMART_BALANCED";

export async function onRequestGet() {
  const health = {
    app: "NEXUS AI",
    version: APP_VERSION,
    status: "online",
    api: "ready",

    engine: {
      name: ENGINE,
      version: ENGINE_VERSION,
      status: "ready"
    },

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
      offlineCache: true,
      hybridFallback: true,
      providerRetry: true,
      providerDiagnostics: true,
      taskPlanning: true,
      selfEvaluation: true,
      researchGrounding: true
    },

    diagnostics: {
      healthApi: "operational",
      chatEngine: "V8.0.0",
      engineMode: ENGINE,
      timestamp: new Date().toISOString()
    }
  };

  return new Response(JSON.stringify(health), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

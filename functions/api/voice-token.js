
"use strict";

/* ==========================================
   NEXUS AI — LIVE VOICE TOKEN API
   Gemini 4 Live | Free-tier legacy API
========================================== */

const VERSION = "1.1.0";
const MODEL = "models/gemini-4-live";

const GOOGLE_TOKEN_URL =
  "https://generativelanguage.googleapis.com/v1beta/auth_tokens";

const SYSTEM_INSTRUCTION =
  "You are NEXUS AI, a natural Hindi-first personal voice assistant. " +
  "Speak naturally in Hindi, English, or Hinglish according to the user's language. " +
  "Use a warm, friendly, feminine-sounding voice. " +
  "Keep replies conversational and concise. " +
  "Understand interruptions and allow natural turn-taking. " +
  "Do not claim to access the user's app memory or chat history unless provided.";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store, no-cache, must-revalidate",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

function safeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

  if (a.length !== b.length) return false;

  let result = 0;

  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }

  return result === 0;
}

function getAccessCode(request) {
  return (
    request.headers.get("X-Nexus-Access") ||
    request.headers.get("X-Samantha-Access") ||
    ""
  );
}

export async function onRequestPost({ request, env }) {
  try {
    const origin = request.headers.get("Origin");

    if (origin && origin !== new URL(request.url).origin) {
      return json({
        success: false,
        error: "Origin not allowed."
      }, 403);
    }

    const apiKey = env.GEMINI_API_KEY;
    const serverAccessCode = env.SAMANTHA_ACCESS_CODE;

    if (!apiKey || !serverAccessCode) {
      return json({
        success: false,
        error: "Cloudflare Live Voice configuration missing."
      }, 503);
    }

    if (!safeEqual(getAccessCode(request), serverAccessCode)) {
      return json({
        success: false,
        error: "Access denied."
      }, 401);
    }

    const contentType = request.headers.get("Content-Type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return json({
        success: false,
        error: "JSON request required."
      }, 415);
    }

    const now = Date.now();

    const tokenPayload = {
      uses: 1,
      expireTime: new Date(
        now + 30 * 60 * 1000
      ).toISOString(),

      newSessionExpireTime: new Date(
        now + 60 * 1000
      ).toISOString(),

      bidiGenerateContentSetup: {
        model: MODEL,

        systemInstruction: {
          parts: [{
            text: SYSTEM_INSTRUCTION
          }]
        },

        generationConfig: {
          responseModalities: ["AUDIO"],

          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: "Aoede"
              }
            }
          }
        }
      }
    };

    const googleResponse = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey
      },

      body: JSON.stringify(tokenPayload)
    });

    const googleData = await googleResponse.json().catch(() => ({}));

    if (!googleResponse.ok) {
      return json({
        success: false,
        error: "Google Live token generation failed.",
        status: googleResponse.status,
        details: googleData?.error?.message ||
          "Google API rejected the request."
      }, 502);
    }

    if (!googleData.name) {
      return json({
        success: false,
        error: "Invalid Google Live token response."
      }, 502);
    }

    return json({
      success: true,
      version: VERSION,
      provider: "Google Gemini Live",
      model: MODEL,
      token: googleData.name,
      expiresAt: tokenPayload.expireTime,
      voice: "Aoede"
    });

  } catch (error) {
    console.error("NEXUS Live Token Error:", error);

    return json({
      success: false,
      error: "Live Voice service temporarily unavailable."
    }, 500);
  }
}

export async function onRequest({ request, env }) {
  if (request.method === "POST") {
    return onRequestPost({ request, env });
  }

  return json({
    success: false,
    error: "Method not allowed."
  }, 405);
}

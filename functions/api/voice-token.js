
"use strict";

/* ==========================================
   NEXUS AI — LIVE VOICE TOKEN API
   Gemini Live 1 | Ephemeral token API
========================================== */

const VERSION = "1.1.0";
const MODEL = "models/gemini-live-1";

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
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  const size = Math.max(left.length, right.length);
  for (let i = 0; i < size; i++) {
    diff |= (left[i] || 0) ^ (right[i] || 0);
  }
  return diff === 0;
}

async function readBodyLimited(request, maxBytes) {
  const declared = Number(request.headers.get("Content-Length") || 0);
  if (Number.isFinite(declared) && declared > maxBytes) {
    const error = new Error("REQUEST_TOO_LARGE");
    error.code = "REQUEST_TOO_LARGE";
    throw error;
  }
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        const error = new Error("REQUEST_TOO_LARGE");
        error.code = "REQUEST_TOO_LARGE";
        throw error;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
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

    const apiKey = typeof env.GEMINI_API_KEY === "string"
      ? env.GEMINI_API_KEY.trim()
      : "";
    const serverAccessCode = typeof env.SAMANTHA_ACCESS_CODE === "string"
      ? env.SAMANTHA_ACCESS_CODE.trim()
      : "";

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

    let requestBody;
    try {
      requestBody = JSON.parse(await readBodyLimited(request, 4096));
    } catch (error) {
      return json({
        success: false,
        error: error?.code === "REQUEST_TOO_LARGE"
          ? "REQUEST_TOO_LARGE"
          : "INVALID_JSON"
      }, error?.code === "REQUEST_TOO_LARGE" ? 413 : 400);
    }

    if (
      !requestBody ||
      typeof requestBody !== "object" ||
      Array.isArray(requestBody) ||
      requestBody.purpose !== "live-voice"
    ) {
      return json({
        success: false,
        error: "INVALID_TOKEN_PURPOSE"
      }, 400);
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

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let googleResponse;
    try {
      googleResponse = await fetch(GOOGLE_TOKEN_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(tokenPayload),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }

    const googleData = await googleResponse.json().catch(() => ({}));

    if (!googleResponse.ok) {
      return json({
        success: false,
        error: "Google Live token generation failed.",
        status: googleResponse.status,
        details: "Google API rejected the token request. Check server-side provider configuration and logs."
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
    console.error("NEXUS Live Token Error:", error?.name || "UnknownError");

    return json({
      success: false,
      error: error?.name === "AbortError"
        ? "LIVE_TOKEN_TIMEOUT"
        : "Live Voice service temporarily unavailable."
    }, error?.name === "AbortError" ? 504 : 500);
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

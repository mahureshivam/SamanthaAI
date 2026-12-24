
"use strict";

/* =====================================================
   NEXUS AI — LIVE VOICE TOKEN API
   Version: 1.0.0
   Provider: Google Gemini Live
   Target: gemini-4-live
   Secure ephemeral token generation
   Cloudflare Pages Functions
===================================================== */

const VERSION = "1.0.0";
const MODEL = "models/gemini-4-live";

const GOOGLE_TOKEN_URL =
  "https://generativelanguage.googleapis.com/v1beta/auth_tokens";

const SYSTEM_INSTRUCTION = `
You are NEXUS AI, a natural and intelligent Hindi-first
personal voice assistant.

Speak naturally and conversationally.
Understand Hindi, English and Hinglish.
Prefer clear, concise Hindi unless the user chooses another language.
Be warm, respectful and helpful.
Do not sound robotic.
Allow natural conversational turn-taking.
`;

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

  if (a.length !== b.length) {
    return false;
  }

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
    /* 1. HTTPS / SAME-ORIGIN CHECK */

    const origin = request.headers.get("Origin");

    if (origin) {
      const requestOrigin = new URL(request.url).origin;

      if (origin !== requestOrigin) {
        return json({
          success: false,
          error: "Origin not allowed."
        }, 403);
      }
    }

    /* 2. REQUIRED CLOUDflare SECRETS */

    const apiKey = env.GEMINI_API_KEY;
    const serverAccessCode = env.SAMANTHA_ACCESS_CODE;

    if (!apiKey) {
      return json({
        success: false,
        error: "Gemini API key is not configured on Cloudflare."
      }, 503);
    }

    if (!serverAccessCode) {
      return json({
        success: false,
        error: "Live Voice access security is not configured."
      }, 503);
    }

    /* 3. ACCESS AUTHENTICATION */

    const suppliedCode = getAccessCode(request);

    if (!safeEqual(suppliedCode, serverAccessCode)) {
      return json({
        success: false,
        error: "Access denied."
      }, 401);
    }

    /* 4. REQUEST VALIDATION */

    const contentType = request.headers.get("Content-Type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return json({
        success: false,
        error: "JSON request required."
      }, 415);
    }

    /* 5. CREATE SHORT-LIVED GEMINI TOKEN */

    const now = Date.now();

    const expireTime = new Date(
      now + 30 * 60 * 1000
    ).toISOString();

    const newSessionExpireTime = new Date(
      now + 60 * 1000
    ).toISOString();

    const tokenPayload = {
      uses: 1,
      expireTime,
      newSessionExpireTime,

      bidiGenerateContentSetup: {
        model: MODEL,

        systemInstruction: {
          parts: [
            {
              text: SYSTEM_INSTRUCTION
            }
          ]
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
        details:
          googleData?.error?.message ||
          "Google API rejected the request."
      }, 502);
    }

    /* 6. VERIFY TOKEN RESPONSE */

    if (!googleData.name) {
      return json({
        success: false,
        error: "Google returned an invalid Live token response."
      }, 502);
    }

    /* 7. RETURN TEMPORARY TOKEN ONLY */

    return json({
      success: true,
      version: VERSION,
      provider: "Google Gemini Live",
      model: MODEL,
      token: googleData.name,
      expiresAt: expireTime,
      voice: "Aoede"
    });

  } catch (error) {
    return json({
      success: false,
      error: "Live Voice service temporarily unavailable."
    }, 500);
  }
}

/* Reject unsupported HTTP methods */

export async function onRequest({ request, env }) {
  if (request.method === "POST") {
    return onRequestPost({ request, env });
  }

  return json({
    success: false,
    error: "Method not allowed."
  }, 405);
}

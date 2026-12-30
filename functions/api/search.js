
"use strict";

/* =========================================
   NEXUS AI — WEB SEARCH ENGINE V2.0
   Google Search Grounding
   Cloudflare Pages Functions
========================================= */

const VERSION = "2.0.0";
const TIMEOUT_MS = 30000;
const MAX_BODY_BYTES = 64000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function clean(value, max = 2000) {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") {
    return false;
  }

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
  const declared = Number(
    request.headers.get("Content-Length") || 0
  );

  if (declared > maxBytes) {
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

  return new TextDecoder("utf-8", {
    fatal: true
  }).decode(bytes);
}

function extractSources(candidate) {
  const chunks =
    candidate?.groundingMetadata?.groundingChunks || [];

  const seen = new Set();
  const sources = [];

  for (const chunk of chunks) {
    const title = clean(chunk?.web?.title, 500);
    const rawUrl = clean(chunk?.web?.uri, 2000);

    if (!rawUrl) continue;

    try {
      const parsed = new URL(rawUrl);

      if (
        parsed.protocol !== "https:" &&
        parsed.protocol !== "http:"
      ) {
        continue;
      }

      if (seen.has(parsed.href)) continue;

      seen.add(parsed.href);

      sources.push({
        title: title || parsed.hostname,
        url: parsed.href
      });

    } catch {
      continue;
    }

    if (sources.length >= 10) break;
  }

  return sources;
}

function extractAnswer(candidate) {
  const parts = candidate?.content?.parts || [];

  return parts
    .filter(part => typeof part?.text === "string")
    .map(part => part.text)
    .join("\n")
    .trim();
}

export async function onRequestPost({ request, env }) {
  const controller = new AbortController();

  const timer = setTimeout(
    () => controller.abort(),
    TIMEOUT_MS
  );

  try {
    /* ACCESS CONTROL */

    const requiredCode = clean(
      env.SAMANTHA_ACCESS_CODE,
      500
    );

    if (!requiredCode) {
      return json({
        success: false,
        error: "ACCESS_CONTROL_NOT_CONFIGURED"
      }, 503);
    }

    const supplied =
      request.headers.get("X-Nexus-Access") ||
      request.headers.get("X-Samantha-Access") ||
      "";

    if (!constantTimeEqual(supplied, requiredCode)) {
      return json({
        success: false,
        error: "ACCESS_DENIED"
      }, 401);
    }

    /* API KEY */

    const apiKey = clean(env.GEMINI_API_KEY, 500);

    if (!apiKey) {
      return json({
        success: false,
        error: "PROVIDER_NOT_CONFIGURED"
      }, 503);
    }

    /* CONTENT TYPE */

    const contentType =
      request.headers.get("Content-Type") || "";

    if (
      !contentType.toLowerCase().includes(
        "application/json"
      )
    ) {
      return json({
        success: false,
        error: "JSON_REQUIRED"
      }, 415);
    }

    /* REQUEST BODY */

    let rawBody;

    try {
      rawBody = await readBodyLimited(
        request,
        MAX_BODY_BYTES
      );
    } catch (error) {
      const tooLarge =
        error?.code === "REQUEST_TOO_LARGE";

      return json({
        success: false,
        error: tooLarge
          ? "REQUEST_TOO_LARGE"
          : "REQUEST_BODY_READ_FAILED"
      }, tooLarge ? 413 : 400);
    }

    let body;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({
        success: false,
        error: "INVALID_JSON"
      }, 400);
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return json({
        success: false,
        error: "INVALID_JSON"
      }, 400);
    }

    const query = clean(body.query, 2000);

    if (!query) {
      return json({
        success: false,
        error: "EMPTY_QUERY"
      }, 400);
    }

    /* GEMINI CONFIGURATION */

    const model = clean(
      env.GEMINI_MODEL || "gemini-3.5-flash-lite",
      120
    );

    const endpoint =
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent";

    /* GOOGLE SEARCH GROUNDING */

    const payload = {
      contents: [{
        role: "user",
        parts: [{
          text:
            "Use Google Search to research the following question. " +
            "Prioritize official and trustworthy sources. " +
            "Use current information when available. " +
            "Clearly distinguish confirmed facts from uncertainty. " +
            "Do not invent facts or source URLs. " +
            "Provide a useful answer based on the search results. " +
            "Question: " + query
        }]
      }],

      tools: [{
        googleSearch: {}
      }],

      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 4096
      }
    };

    /* API REQUEST */

    let response;

    try {
      response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

    } catch (error) {
      if (error?.name === "AbortError") {
        return json({
          success: false,
          error: "SEARCH_TIMEOUT",
          version: VERSION
        }, 504);
      }

      return json({
        success: false,
        error: "SEARCH_NETWORK_FAILED",
        version: VERSION
      }, 502);
    }

    /* PROVIDER RESPONSE */

    let data;

    try {
      data = await response.json();
    } catch {
      return json({
        success: false,
        error: "INVALID_PROVIDER_RESPONSE",
        providerStatus: response.status,
        version: VERSION
      }, 502);
    }

    if (!response.ok) {
      const providerError = data?.error || {};

      const providerCode = clean(
        providerError.status,
        100
      );

      let error = "SEARCH_PROVIDER_FAILED";

      if (response.status === 400) {
        error = "SEARCH_BAD_REQUEST";
      } else if (response.status === 401 ||
                 response.status === 403) {
        error = "SEARCH_AUTH_FAILED";
      } else if (response.status === 404) {
        error = "SEARCH_MODEL_NOT_FOUND";
      } else if (response.status === 429) {
        error = "SEARCH_RATE_LIMITED";
      } else if (response.status >= 500) {
        error = "SEARCH_PROVIDER_UNAVAILABLE";
      }

      return json({
        success: false,
        error,
        providerStatus: response.status,
        providerCode: providerCode || null,
        version: VERSION
      }, 502);
    }

    /* CANDIDATE VALIDATION */

    const candidate = data?.candidates?.[0];

    if (!candidate) {
      return json({
        success: false,
        error: "EMPTY_SEARCH_RESPONSE",
        promptFeedback: data?.promptFeedback?.blockReason || null,
        version: VERSION
      }, 502);
    }

    const answer = extractAnswer(candidate);
    const sources = extractSources(candidate);

    if (!answer) {
      return json({
        success: false,
        error: "EMPTY_SEARCH_ANSWER",
        finishReason: candidate?.finishReason || null,
        version: VERSION
      }, 502);
    }

    /* GROUNDING VALIDATION */

    if (sources.length === 0) {
      return json({
        success: false,
        error: "NO_GROUNDING_SOURCES",
        answerAvailable: true,
        finishReason: candidate?.finishReason || null,
        groundingMetadataAvailable:
          Boolean(candidate?.groundingMetadata),
        version: VERSION
      }, 502);
    }

    /* SUCCESS */

    return json({
      success: true,
      query,
      answer,
      sources,
      searchGrounded: true,
      verificationStatus: "sources_returned",
      engine: "google_search_grounding",
      model,
      version: VERSION
    }, 200);

  } catch (error) {
    return json({
      success: false,
      error: error?.name === "AbortError"
        ? "SEARCH_TIMEOUT"
        : "SEARCH_FAILED",
      version: VERSION
    }, error?.name === "AbortError" ? 504 : 500);

  } finally {
    clearTimeout(timer);
  }
}

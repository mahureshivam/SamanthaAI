
"use strict";

/* =========================================
   NEXUS AI — WEB SEARCH ENGINE V1.0
   Google Search Grounding
   Cloudflare Pages Functions
========================================= */

const VERSION = "1.0.0";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}

function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  const size = Math.max(left.length, right.length);
  for (let i = 0; i < size; i++) diff |= (left[i] || 0) ^ (right[i] || 0);
  return diff === 0;
}

function clean(value, max = 2000) {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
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

export async function onRequestPost({ request, env }) {
  try {
    const requiredCode = clean(env.SAMANTHA_ACCESS_CODE, 500);

    if (!requiredCode) {
      return json({ error: "ACCESS_CONTROL_NOT_CONFIGURED" }, 503);
    }

    if (requiredCode) {
      const supplied =
        request.headers.get("X-Nexus-Access") ||
        request.headers.get("X-Samantha-Access") ||
        "";

      if (!constantTimeEqual(supplied, requiredCode)) {
        return json({ error: "ACCESS_DENIED" }, 401);
      }
    }

    const apiKey = clean(env.GEMINI_API_KEY, 500);

    if (!apiKey) {
      return json({
        error: "PROVIDER_NOT_CONFIGURED"
      }, 503);
    }

    const contentType = request.headers.get("Content-Type") || "";
    if (!contentType.toLowerCase().includes("application/json")) {
      return json({ error: "JSON_REQUIRED" }, 415);
    }

    let rawBody;
    try {
      rawBody = await readBodyLimited(request, 64_000);
    } catch (error) {
      return json({
        error: error?.code === "REQUEST_TOO_LARGE"
          ? "REQUEST_TOO_LARGE"
          : "REQUEST_BODY_READ_FAILED"
      }, error?.code === "REQUEST_TOO_LARGE" ? 413 : 400);
    }

    let body;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return json({ error: "INVALID_JSON" }, 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "INVALID_JSON" }, 400);
    }

    const query = clean(body.query, 2000);

    if (!query) {
      return json({ error: "EMPTY_QUERY" }, 400);
    }

    const model = clean(
      env.GEMINI_MODEL || "gemini-3.5-flash-lite",
      120
    );

    const url =
      "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent";

    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      25000
    );

    let response;

    try {
      response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey
        },
        body: JSON.stringify({
          contents: [{
            role: "user",
            parts: [{
              text:
                "Search the web for the following question. " +
                "Prioritize official and trustworthy sources. " +
                "Distinguish confirmed facts from uncertain claims. " +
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
        }),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      return json({
        error: "SEARCH_PROVIDER_FAILED",
        status: response.status
      }, 502);
    }

    const data = await response.json();

    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];

    const answer = parts
      .map(part => part.text || "")
      .join("")
      .trim();

    const grounding =
      candidate?.groundingMetadata || {};

    const seenSources = new Set();
    const sources = (grounding.groundingChunks || [])
      .map(chunk => ({
        title: clean(chunk.web?.title, 500) || "Web Source",
        url: clean(chunk.web?.uri, 2000)
      }))
      .filter(source => {
        if (!/^https?:\/\//i.test(source.url) || seenSources.has(source.url)) {
          return false;
        }
        seenSources.add(source.url);
        return true;
      })
      .slice(0, 10);

    if (!answer) {
      return json({
        error: "EMPTY_SEARCH_RESPONSE"
      }, 502);
    }

    return json({
      success: true,
      query,
      answer,
      sources,
      searchGrounded: sources.length > 0,
      verificationStatus: sources.length
        ? "sources_returned"
        : "no_sources_returned",
      engine: "google_search_grounding",
      version: VERSION
    });

  } catch (error) {
    return json({
      error: error?.name === "AbortError"
        ? "SEARCH_TIMEOUT"
        : "SEARCH_FAILED"
    }, error?.name === "AbortError" ? 504 : 500);
  }
}

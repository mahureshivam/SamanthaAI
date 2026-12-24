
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

function clean(value, max = 2000) {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

export async function onRequestPost({ request, env }) {
  try {
    const requiredCode = clean(env.SAMANTHA_ACCESS_CODE, 500);

    if (requiredCode) {
      const supplied =
        request.headers.get("X-Nexus-Access") ||
        request.headers.get("X-Samantha-Access") ||
        "";

      if (supplied !== requiredCode) {
        return json({ error: "ACCESS_DENIED" }, 401);
      }
    }

    const apiKey = clean(env.GEMINI_API_KEY, 500);

    if (!apiKey) {
      return json({
        error: "PROVIDER_NOT_CONFIGURED"
      }, 503);
    }

    const body = await request.json();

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
      ":generateContent?key=" +
      encodeURIComponent(apiKey);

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
          "Content-Type": "application/json"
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
            google_search: {}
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

    const sources = (
      grounding.groundingChunks || []
    ).map(chunk => ({
      title: clean(chunk.web?.title, 500),
      url: clean(chunk.web?.uri, 2000)
    })).filter(source => source.url);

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
    }, 500);
  }
}

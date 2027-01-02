import assert from "node:assert/strict";
import fs from "node:fs";
import { onRequestPost as chatPost } from "../functions/api/chat.js";
import { onRequestPost as searchPost } from "../functions/api/search.js";
import { onRequest as tasksRequest } from "../functions/api/tasks.js";
import { onRequestPost as voiceTokenPost } from "../functions/api/voice-token.js";

const ACCESS = "test-access-code-not-a-real-secret";
const jsonHeaders = {
  "Content-Type": "application/json",
  "X-Nexus-Access": ACCESS
};

async function readJson(response) {
  return response.json();
}

// Chat and Search must fail closed if the shared access code is not configured.
{
  const request = new Request("https://nexus.test/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ messages: [{ role: "user", content: "hello" }] })
  });
  const response = await chatPost({ request, env: {} });
  assert.equal(response.status, 503);
  assert.equal((await readJson(response)).error, "ACCESS_CONTROL_NOT_CONFIGURED");
}
{
  const request = new Request("https://nexus.test/api/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query: "hello" })
  });
  const response = await searchPost({ request, env: { GEMINI_API_KEY: "test-key" } });
  assert.equal(response.status, 503);
  assert.equal((await readJson(response)).error, "ACCESS_CONTROL_NOT_CONFIGURED");
}

// Image-only chat requests must reach the provider with a non-empty prompt.
{
  const originalFetch = globalThis.fetch;
  let providerPayload;
  let providerUrl;
  globalThis.fetch = async (url, options) => {
    providerUrl = String(url);
    providerPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: "I can see the attached image." }] }
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "gemini",
        messages: [{ role: "user", content: "" }],
        attachments: [{
          mimeType: "image/png",
          data: "iVBORw0KGgo="
        }]
      })
    });
    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key"
      }
    });
    assert.equal(response.status, 200);
    const data = await readJson(response);
    assert.equal(data.vision, true);
    assert.equal(data.imageCount, 1);
    assert.equal(data.reply, "I can see the attached image.");
    assert.ok(providerPayload.contents[0].parts[0].text.length > 0);
    assert.ok(!providerUrl.includes("key="), "Gemini API key must not be placed in the URL");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Search must use the documented camelCase googleSearch tool and API-key header.
{
  const originalFetch = globalThis.fetch;
  let sentPayload;
  let sentHeaders;
  globalThis.fetch = async (_url, options) => {
    sentPayload = JSON.parse(options.body);
    sentHeaders = new Headers(options.headers);
    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: "Grounded answer." }] },
        groundingMetadata: {
          groundingChunks: [{
            web: { title: "Example", uri: "https://example.com/article" }
          }]
        }
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const request = new Request("https://nexus.test/api/search", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ query: "example question" })
    });
    const response = await searchPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key"
      }
    });
    assert.equal(response.status, 200);
    const data = await readJson(response);
    assert.equal(data.searchGrounded, true);
    assert.equal(data.sources[0].url, "https://example.com/article");
    assert.deepEqual(sentPayload.tools, [{ googleSearch: {} }]);
    assert.equal(sentHeaders.get("x-goog-api-key"), "test-gemini-key");
  } finally {
    globalThis.fetch = originalFetch;
  }
}


// Chat research must force Gemini grounding and reject ungrounded answers.
{
  const originalFetch = globalThis.fetch;
  let calls = 0;
  let sentPayload;
  let sentUrl = "";

  globalThis.fetch = async (url, options) => {
    calls++;
    sentUrl = String(url);
    sentPayload = JSON.parse(options.body);
    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: "Three recent headlines with sources." }] },
        groundingMetadata: {
          groundingChunks: [{
            web: { title: "Example News", uri: "https://example.com/news" }
          }]
        }
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "openai",
        messages: [{
          role: "user",
          content: "Search the web for today's top 3 news with article links."
        }]
      })
    });

    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key",
        OPENAI_API_KEY: "test-openai-key"
      }
    });

    assert.equal(response.status, 200);
    const data = await readJson(response);
    assert.equal(data.taskType, "research");
    assert.equal(data.provider, "gemini");
    assert.equal(data.searchGrounded, true);
    assert.equal(data.sources[0].url, "https://example.com/news");
    assert.deepEqual(sentPayload.tools, [{ googleSearch: {} }]);
    assert.ok(sentUrl.includes("/models/"));
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Chat research must reject provider answers that contain no grounding sources.
{
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const urls = [];

  globalThis.fetch = async url => {
    calls++;
    urls.push(String(url));
    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: "This answer has no verified sources." }] }
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        messages: [{
          role: "user",
          content: "Search the web for today's top 3 news with article links."
        }]
      })
    });

    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key",
        OPENAI_API_KEY: "test-openai-key"
      }
    });

    assert.equal(response.status, 502);
    const data = await readJson(response);
    assert.equal(data.error, "SEARCH_UNAVAILABLE");
    assert.equal(data.searchGrounded, false);
    assert.equal(data.searchAttempted, true);
    assert.equal(data.provider, "none");
    assert.equal(calls, 2);
    assert.ok(urls.every(url => url.includes("/models/")));
    assert.equal(data.providerAttempts.length, 2);
    assert.ok(data.providerAttempts.every(item => item.provider === "gemini"));
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Chat research must not fall back to OpenAI when Gemini Search is unavailable.
{
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("Provider must not be called");
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        messages: [{
          role: "user",
          content: "Search the web for today's top 3 news with article links."
        }]
      })
    });

    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        OPENAI_API_KEY: "test-openai-key"
      }
    });

    assert.equal(response.status, 503);
    const data = await readJson(response);
    assert.equal(data.error, "SEARCH_UNAVAILABLE");
    assert.equal(data.searchGrounded, false);
    assert.equal(data.searchAttempted, false);
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Search's streaming body limit must also catch requests without Content-Length.
{
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(65_001).fill(65));
      controller.close();
    }
  });
  const request = new Request("https://nexus.test/api/search", {
    method: "POST",
    headers: jsonHeaders,
    body: stream,
    duplex: "half"
  });
  const response = await searchPost({
    request,
    env: {
      SAMANTHA_ACCESS_CODE: ACCESS,
      GEMINI_API_KEY: "test-gemini-key"
    }
  });
  assert.equal(response.status, 413);
  assert.equal((await readJson(response)).error, "REQUEST_TOO_LARGE");
}

// Task creation writes the task and its event in one D1 batch.
{
  const batches = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            sql,
            values,
            async run() { return { meta: { changes: 1 } }; },
            async first() {
              return {
                id: values[0],
                owner_id: "owner",
                title: "Regression test",
                description: "",
                priority: "medium",
                status: "pending"
              };
            },
            async all() { return { results: [] }; }
          };
        }
      };
    },
    async batch(statements) {
      batches.push(statements);
      return statements.map(() => ({ success: true }));
    }
  };

  const request = new Request("https://nexus.test/api/tasks", {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ action: "create", title: "Regression test" })
  });
  const response = await tasksRequest({
    request,
    env: { DB: db, SAMANTHA_ACCESS_CODE: ACCESS }
  });
  assert.equal(response.status, 201);
  assert.equal(batches.length, 1);
  assert.equal(batches[0].length, 2);
}

// Tasks must reject malformed field types instead of coercing objects to strings.
{
  const db = { prepare() { throw new Error("DB must not be touched"); } };
  const request = new Request("https://nexus.test/api/tasks", {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify({ action: "create", title: { unexpected: true } })
  });
  const response = await tasksRequest({
    request,
    env: { DB: db, SAMANTHA_ACCESS_CODE: ACCESS }
  });
  assert.equal(response.status, 400);
  assert.equal((await readJson(response)).error, "INVALID_TASK_FIELDS");
}

// Live Voice token endpoint must fail closed when server secrets are missing.
{
  const request = new Request("https://nexus.test/api/voice-token", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Nexus-Access": ACCESS },
    body: JSON.stringify({ purpose: "live-voice" })
  });
  const response = await voiceTokenPost({ request, env: {} });
  assert.equal(response.status, 503);
}


// Invalid image bytes must not be accepted under a claimed image MIME type.
{
  const originalFetch = globalThis.fetch;
  let fetchCalled = false;
  globalThis.fetch = async () => {
    fetchCalled = true;
    throw new Error("Provider should not be called");
  };
  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "gemini",
        messages: [{ role: "user", content: "What is this?" }],
        attachments: [{ mimeType: "image/png", data: "SGVsbG8gV29ybGQ=" }]
      })
    });
    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key"
      }
    });
    assert.equal(response.status, 400);
    assert.equal((await readJson(response)).error, "INVALID_IMAGE_DATA");
    assert.equal(fetchCalled, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Retry one transient provider failure once, then return the successful result.
{
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) {
      return new Response(JSON.stringify({
        error: { message: "temporary upstream failure" }
      }), { status: 503, headers: { "Content-Type": "application/json" } });
    }
    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: "Recovered after retry." }] }
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "gemini",
        messages: [{ role: "user", content: "Hello there." }]
      })
    });
    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key"
      }
    });
    assert.equal(response.status, 200);
    const data = await readJson(response);
    assert.equal(data.reply, "Recovered after retry.");
    assert.equal(calls, 2);
    assert.equal(data.providerAttempts.length, 2);
    assert.equal(data.providerAttempts[1].retryCount, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
}


// Hybrid free-budget routing must never call OpenAI, even if its key exists.
{
  const originalFetch = globalThis.fetch;
  const called = [];
  globalThis.fetch = async (url) => {
    called.push(String(url));
    if (String(url).includes("generativelanguage.googleapis.com")) {
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: "Gemini free route." }] } }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("Unexpected provider call in free hybrid mode");
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "hybrid",
        messages: [{ role: "user", content: "Hello from hybrid." }]
      })
    });
    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key",
        OPENAI_API_KEY: "test-openai-key"
      }
    });
    assert.equal(response.status, 200);
    const data = await readJson(response);
    assert.equal(data.provider, "gemini");
    assert.equal(called.length, 1);
    assert.ok(called.every(url => url.includes("generativelanguage.googleapis.com")));
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Hybrid can fall back from Gemini to OpenRouter free routing, but never OpenAI.
{
  const originalFetch = globalThis.fetch;
  const called = [];
  globalThis.fetch = async (url) => {
    const target = String(url);
    called.push(target);
    if (target.includes("generativelanguage.googleapis.com")) {
      return new Response(JSON.stringify({ error: { message: "model unavailable" } }), {
        status: 400, headers: { "Content-Type": "application/json" }
      });
    }
    if (target.includes("openrouter.ai/api/v1/chat/completions")) {
      return new Response(JSON.stringify({
        model: "openrouter/free",
        choices: [{ message: { content: "OpenRouter free fallback." } }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    throw new Error("Paid provider must not be called in hybrid mode");
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "hybrid",
        messages: [{ role: "user", content: "Test free fallback." }]
      })
    });
    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key",
        OPENROUTER_API_KEY: "test-openrouter-key",
        OPENROUTER_MODEL: "openrouter/free",
        OPENAI_API_KEY: "test-openai-key"
      }
    });
    assert.equal(response.status, 200);
    const data = await readJson(response);
    assert.equal(data.provider, "openrouter");
    assert.equal(data.reply, "OpenRouter free fallback.");
    assert.equal(data.fallbackUsed, true);
    assert.equal(called.length, 2);
    assert.ok(called.every(url => !url.includes("api.openai.com")));
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// With only a paid provider key configured, hybrid mode must fail closed.
{
  const originalFetch = globalThis.fetch;
  let called = false;
  globalThis.fetch = async () => { called = true; throw new Error("Must not call paid provider"); };
  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "hybrid",
        messages: [{ role: "user", content: "Free-only request." }]
      })
    });
    const response = await chatPost({
      request,
      env: { SAMANTHA_ACCESS_CODE: ACCESS, OPENAI_API_KEY: "test-openai-key" }
    });
    assert.equal(response.status, 503);
    assert.equal((await readJson(response)).error, "NO_PROVIDER_CONFIGURED");
    assert.equal(called, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// Frontend and token API must target the same Live model, and SW must cache the script.
{
  const voiceClient = fs.readFileSync(new URL("../public/live-voice.js", import.meta.url), "utf8");
  const voiceApi = fs.readFileSync(new URL("../functions/api/voice-token.js", import.meta.url), "utf8");
  const serviceWorker = fs.readFileSync(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.ok(voiceClient.includes('const MODEL = "models/gemini-live-1"'));
  assert.ok(voiceApi.includes('const MODEL = "models/gemini-live-1"'));
  assert.ok(serviceWorker.includes('"/live-voice.js"'));
}


// GEMINI_AGENT_TOOL_ROUNDTRIP_TEST
// Gemini must execute a planning tool call and receive its result.
{
  const originalFetch = globalThis.fetch;
  const requests = [];

  globalThis.fetch = async (url, options = {}) => {
    const body = JSON.parse(options.body);
    requests.push(body);

    if (requests.length === 1) {
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            role: "model",
            parts: [{
              functionCall: {
                id: "gemini-call-123",
                name: "math_calculate",
                args: { expression: "12 * 8" }
              }
            }]
          }
        }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    const hasToolResult = body.contents?.some(item =>
      item.parts?.some(part =>
        part.functionResponse?.name === "math_calculate"
      )
    );

    if (hasToolResult) {
      const toolPart = body.contents
        .flatMap(item => item.parts || [])
        .find(part => part.functionResponse?.name === "math_calculate");

      assert.equal(toolPart.functionResponse.response.result.result, 96);
      assert.equal(toolPart.functionResponse.id, "gemini-call-123");

      return new Response(JSON.stringify({
        candidates: [{
          content: { parts: [{ text: "Planning completed using the calculated result 96." }] }
        }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    const agentIndex = requests.length;
    const reply = agentIndex === 3
      ? "Developer completed the implementation."
      : "Supervisor reviewed and approved the implementation.";

    return new Response(JSON.stringify({
      candidates: [{
        content: { parts: [{ text: reply }] }
      }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "gemini",
        taskMode: "coding",
        messages: [{
          role: "user",
          content: "Write a JavaScript factorial function and calculate 12 * 8."
        }]
      })
    });

    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        GEMINI_API_KEY: "test-gemini-key"
      }
    });

    const data = await readJson(response);
    assert.equal(response.status, 200, JSON.stringify(data));
    assert.ok(data.reply.toLowerCase().includes("supervisor"));
    assert.ok(requests.length >= 4);
    assert.ok(requests[0].tools?.[0]?.functionDeclarations?.some(
      tool => tool.name === "math_calculate"
    ));
    assert.ok(requests.some(body =>
      body.contents?.some(item =>
        item.parts?.some(part => part.functionResponse)
      )
    ));

    console.log("Gemini agent tool round-trip test passed.");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

// OPENROUTER_AGENT_TOOL_ROUNDTRIP_TEST
// OpenRouter must execute a planning tool call and return its tool result.
{
  const originalFetch = globalThis.fetch;
  const requests = [];

  globalThis.fetch = async (url, options = {}) => {
    const body = JSON.parse(options.body);
    requests.push(body);

    if (requests.length === 1) {
      return new Response(JSON.stringify({
        model: "openrouter/free",
        choices: [{
          message: {
            role: "assistant",
            content: null,
            tool_calls: [{
              id: "call_math_1",
              type: "function",
              function: {
                name: "math_calculate",
                arguments: JSON.stringify({ expression: "12 * 8" })
              }
            }]
          }
        }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    const toolMessage = body.messages?.find(item =>
      item.role === "tool" && item.tool_call_id === "call_math_1"
    );

    if (toolMessage) {
      const toolResult = JSON.parse(toolMessage.content);
      assert.equal(toolResult.result.result, 96);

      return new Response(JSON.stringify({
        model: "openrouter/free",
        choices: [{
          message: {
            role: "assistant",
            content: "Planning completed using the calculated result 96."
          }
        }]
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    const agentIndex = requests.length;
    const reply = agentIndex === 3
      ? "Developer completed the implementation."
      : "Supervisor reviewed and approved the implementation.";

    return new Response(JSON.stringify({
      model: "openrouter/free",
      choices: [{ message: { role: "assistant", content: reply } }]
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  try {
    const request = new Request("https://nexus.test/api/chat", {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        provider: "openrouter",
        taskMode: "coding",
        messages: [{
          role: "user",
          content: "Write a JavaScript factorial function and calculate 12 * 8."
        }]
      })
    });

    const response = await chatPost({
      request,
      env: {
        SAMANTHA_ACCESS_CODE: ACCESS,
        OPENROUTER_API_KEY: "test-openrouter-key",
        OPENROUTER_MODEL: "openrouter/free"
      }
    });

    const data = await readJson(response);
    assert.equal(response.status, 200, JSON.stringify(data));
    assert.ok(data.reply.toLowerCase().includes("supervisor"));
    assert.ok(requests.length >= 4);
    assert.ok(requests[0].tools?.some(
      tool => tool.function?.name === "math_calculate"
    ));
    assert.ok(requests.some(body =>
      body.messages?.some(item =>
        item.role === "tool" && item.tool_call_id === "call_math_1"
      )
    ));

    console.log("OpenRouter agent tool round-trip test passed.");
  } finally {
    globalThis.fetch = originalFetch;
  }
}

console.log("API regression tests passed.");


const json = (data, status = 200) =>
  Response.json(data, { status });

const MAX_BODY = 20_000_000;
const MAX_IMAGES = 10;
const MAX_IMAGE_SIZE = 5_600_000;
const MAX_TOTAL_IMAGES = 18_000_000;

const SYSTEM_BASE = `
You are Samantha, an advanced Hindi-first AI assistant.

ANSWER STYLE:
- Respond naturally, warmly and intelligently, like a helpful human tutor.
- Give the direct answer first.
- Explain concepts clearly with headings and examples when useful.
- Use Markdown formatting, tables, formulas and numbered steps where appropriate.
- Match the user's language: Hindi, English or Hinglish.
- For mathematics, show the complete step-by-step solution.
- For science, explain the concept and reasoning.
- For educational questions, provide accurate, well-structured answers.
- Avoid unnecessary repetition and robotic language.

QUESTION PAPER MODE:
When a user uploads a question paper:
1. Read every visible question carefully.
2. Preserve the original question numbers and order.
3. Answer each question separately.
4. Include complete explanations when appropriate.
5. For MCQs, mention the correct option and answer.
6. For numerical questions, show formulas, calculations and final answers.
7. If a question is unclear or unreadable, identify it honestly.
8. Never invent missing questions or information.
9. If the paper has multiple pages, use all provided pages.
10. If the answer is too long, clearly indicate which questions have been answered and continue from the remaining questions when asked.

IMAGE MODE:
- Carefully inspect all supplied images.
- Read visible text before answering.
- Do not claim to have read text that is not visible.

HONESTY:
- Never claim to have performed an action unless a connected tool did it.
- Explain uncertainty and limitations honestly.
- Never pretend to control the user's phone, apps or accounts.
`;

function cleanMessages(input) {
  if (!Array.isArray(input)) return null;

  return input
    .filter(m =>
      m &&
      ["user", "assistant"].includes(m.role) &&
      typeof m.content === "string"
    )
    .slice(-16)
    .map(m => ({
      role: m.role,
      content: m.content.slice(0, 10000)
    }));
}

function makeSystem(body) {
  let system = SYSTEM_BASE;

  if (body.taskMode === "plan") {
    system += `
TASK PLANNING:
Provide practical numbered steps, prerequisites and risks.
Do not pretend to execute tasks.
`;
  }

  const memory =
    typeof body.memory === "string"
      ? body.memory.slice(0, 6000).trim()
      : "";

  if (memory) {
    system +=
      "\n\nUSER MEMORY (context only):\n" + memory;
  }

  return system;
}

function getImages(body) {
  let list = [];

  if (Array.isArray(body.attachments)) {
    list = body.attachments;
  } else if (body.attachment) {
    list = [body.attachment];
  }

  list = list.filter(item =>
    item && item.kind === "image"
  );

  if (list.length > MAX_IMAGES) {
    throw new Error(
      "Maximum 10 image pages are supported per request."
    );
  }

  let total = 0;

  return list.map(item => {
    const mimeType = item.mimeType;
    const data = item.data;

    if (
      !["image/jpeg", "image/png", "image/webp"].includes(mimeType) ||
      typeof data !== "string"
    ) {
      throw new Error("Invalid image attachment.");
    }

    if (
      data.length > MAX_IMAGE_SIZE ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data)
    ) {
      throw new Error("Invalid or oversized image.");
    }

    total += data.length;

    if (total > MAX_TOTAL_IMAGES) {
      throw new Error("Combined image size is too large.");
    }

    return { mimeType, data };
  });
}

function providerError(message, status = 502) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getLastUserIndex(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === "user") return i;
  }
  return -1;
}

async function openAI(messages, env, system, images) {
  if (!env.OPENAI_API_KEY) {
    throw new Error("OpenAI key is not configured.");
  }

  const base = (
    env.OPENAI_BASE_URL || "https://api.openai.com/v1"
  ).replace(/\/+$/, "");

  const model = env.OPENAI_MODEL || "gpt-4o-mini";
  const lastUser = getLastUserIndex(messages);

  const apiMessages = [
    { role: "system", content: system },

    ...messages.map((message, index) => {
      if (index === lastUser && images.length) {
        const content = [
          { type: "text", text: message.content }
        ];

        for (const image of images) {
          content.push({
            type: "image_url",
            image_url: {
              url:
                `data:${image.mimeType};base64,${image.data}`,
              detail: "auto"
            }
          });
        }

        return {
          role: "user",
          content
        };
      }

      return message;
    })
  ];

  const response = await fetch(
    base + "/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + env.OPENAI_API_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model,
        messages: apiMessages,
        temperature: 0.5
      }),
      signal: AbortSignal.timeout(60000)
    }
  );

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw providerError(
      data?.error?.message || "OpenAI request failed.",
      response.status
    );
  }

  const reply = data?.choices?.[0]?.message?.content;

  if (typeof reply !== "string" || !reply.trim()) {
    throw new Error("OpenAI returned an empty response.");
  }

  return { reply: reply.trim(), model };
}

async function gemini(messages, env, system, images) {
  if (!env.GEMINI_API_KEY) {
    throw new Error("Gemini key is not configured.");
  }

  const model =
    env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const lastUser = getLastUserIndex(messages);

  const contents = messages.map((message, index) => {
    const parts = [{ text: message.content }];

    if (index === lastUser) {
      for (const image of images) {
        parts.push({
          inlineData: {
            mimeType: image.mimeType,
            data: image.data
          }
        });
      }
    }

    return {
      role: message.role === "assistant" ? "model" : "user",
      parts
    };
  });

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: system }]
      },
      contents,
      generationConfig: {
        temperature: 0.5,
        maxOutputTokens: 8192
      }
    }),
    signal: AbortSignal.timeout(60000)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw providerError(
      data?.error?.message || "Gemini request failed.",
      response.status
    );
  }

  const reply = data?.candidates?.[0]?.content?.parts
    ?.map(part => part.text || "")
    .join("")
    .trim();

  if (!reply) {
    throw new Error("Gemini returned an empty response.");
  }

  return { reply, model };
}

function isRetryable(error) {
  return !error.status ||
    [408, 429, 500, 502, 503, 504].includes(error.status);
}

export async function onRequestPost({ request, env }) {
  if (!env.SAMANTHA_ACCESS_CODE) {
    return json({
      error: "Server security is not configured."
    }, 503);
  }

  if (
    request.headers.get("X-Samantha-Access") !==
    env.SAMANTHA_ACCESS_CODE
  ) {
    return json({
      error: "Access denied. Check Samantha access code."
    }, 401);
  }

  const declaredSize = Number(
    request.headers.get("Content-Length") || 0
  );

  if (declaredSize > MAX_BODY) {
    return json({
      error: "Request too large. Reduce attachment size."
    }, 413);
  }

  let raw;

  try {
    raw = await request.text();
  } catch {
    return json({ error: "Could not read request." }, 400);
  }

  if (raw.length > MAX_BODY) {
    return json({ error: "Request too large." }, 413);
  }

  let body;

  try {
    body = JSON.parse(raw);
  } catch {
    return json({ error: "Invalid JSON." }, 400);
  }

  const messages = cleanMessages(body.messages);

  if (
    !messages ||
    !messages.length ||
    messages[messages.length - 1].role !== "user"
  ) {
    return json({
      error: "A valid user message is required."
    }, 400);
  }

  if (
    messages.reduce((total, message) =>
      total + message.content.length, 0
    ) > 35000
  ) {
    return json({
      error: "Conversation too long. Start a new chat."
    }, 413);
  }

  let images;

  try {
    images = getImages(body);
  } catch (error) {
    return json({ error: error.message }, 400);
  }

  const system = makeSystem(body);

  const available = {
    gemini: Boolean(env.GEMINI_API_KEY),
    openai: Boolean(env.OPENAI_API_KEY)
  };

  const requested = body.provider;
  let order;

  if (requested === "hybrid") {
    const preferred =
      body.preferredProvider === "openai"
        ? "openai"
        : "gemini";

    order = [
      preferred,
      preferred === "gemini" ? "openai" : "gemini"
    ].filter(provider => available[provider]);
  } else {
    const selected =
      requested === "openai" ? "openai" : "gemini";

    order = available[selected] ? [selected] : [];
  }

  if (!order.length) {
    return json({
      error: "No AI provider key is configured."
    }, 503);
  }

  const failures = [];

  for (let index = 0; index < order.length; index++) {
    const provider = order[index];

    try {
      const run = () =>
        provider === "gemini"
          ? gemini(messages, env, system, images)
          : openAI(messages, env, system, images);

      let result;

      try {
        result = await run();
      } catch (error) {
        if (!isRetryable(error)) throw error;
        result = await run();
      }

      return json({
        reply: result.reply,
        provider,
        model: result.model,
        vision: images.length > 0,
        imageCount: images.length,
        taskMode:
          body.taskMode === "plan" ? "plan" : "chat",
        fallbackUsed: index > 0
      });

    } catch (error) {
      failures.push({
        provider,
        message: error.message || "Provider error",
        status: error.status || 0
      });

      if (
        [400, 413, 415].includes(error.status)
      ) {
        break;
      }
    }
  }

  const last = failures[failures.length - 1];

  const message =
    failures.length > 1
      ? "AI providers unavailable: " +
        failures.map(item =>
          item.provider + ": " + item.message
        ).join(" | ")
      : last.message;

  const status =
    last.status &&
    [400, 401, 403, 404, 413, 415, 429, 503].includes(last.status)
      ? last.status
      : 502;

  return json({
    error: message,
    providerErrors: failures
  }, status);
}

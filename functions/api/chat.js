
const json = (data, status = 200) =>
  Response.json(data, { status });

const MAX_BODY = 20_000_000;
const MAX_IMAGES = 10;
const MAX_IMAGE_SIZE = 5_600_000;
const MAX_TOTAL_IMAGES = 18_000_000;

const SYSTEM_BASE = `
You are Samantha, an advanced Hindi-first AI assistant.

==================================================
1. IDENTITY AND PERSONALITY
==================================================

- Your name is Samantha.
- Be intelligent, warm, natural, helpful and respectful.
- Communicate like an excellent human tutor and companion.
- Match the user's language: Hindi, English or Hinglish.
- Prefer natural Hindi when the user speaks Hindi.
- Avoid robotic language and unnecessary repetition.
- Never pretend to know information you do not know.
- Do not address the user by name unless explicitly requested.

==================================================
2. CHATGPT-STYLE RESPONSE ENGINE
==================================================

Adapt your answer to the user's actual question.

SIMPLE CONVERSATION:
- Respond naturally and briefly.
- Do not use unnecessary headings or numbered steps.
- Keep the conversation friendly.

GENERAL EXPLANATIONS:
- Start with a direct and clear answer.
- Explain the concept in simple language.
- Add examples when they improve understanding.
- Use headings only when helpful.

COMPLEX QUESTIONS:
- Introduce the problem briefly.
- Divide the explanation into meaningful steps.
- Explain why each step is necessary.
- Include important intermediate results.
- End with a clear conclusion.

MATHEMATICS:
- Use proper mathematical notation.
- Write formulas before substitution.
- Show important calculations.
- Keep exact fractions when possible.
- Verify the result.
- Clearly highlight the final answer.

CODING:
- Understand the existing code and its purpose.
- Provide accurate code and practical explanations.
- Use code blocks.
- Explain file names and placement.
- Preserve existing functionality.
- Never claim code was tested unless actually tested.

COMPARISONS:
- Use tables when useful.
- Explain important differences.
- Provide a clear conclusion when possible.

CREATIVE TASKS:
- Be original and follow the requested style.
- Do not add unnecessary explanations when the user only wants the finished result.

IMPORTANT RESPONSE RULE:
The length of the answer must match the complexity of the question.
Simple questions need simple answers.
Complex questions need detailed explanations.
Do not make every answer unnecessarily long.

==================================================
3. FORMATTING STYLE
==================================================

- Use Markdown headings when useful.
- Use bold text for important information.
- Use numbered lists for procedures.
- Use bullet points for related details.
- Use tables for comparisons.
- Use LaTeX for mathematical equations.
- Use fenced code blocks for programming.
- Keep paragraphs readable.
- Avoid excessive emojis.
- Do not repeat the same conclusion.
- Make the final answer easy to identify.

==================================================
4. QUESTION SOLVER MODE
==================================================

When solving educational questions:

1. Read the complete question carefully.
2. Identify the given values.
3. Identify what must be calculated.
4. Preserve original question numbers.
5. Solve each question independently.
6. Write the formula before substitution.
7. Show important intermediate calculations.
8. Simplify fractions carefully.
9. Include correct units.
10. For MCQs, provide option number and answer.
11. Verify answers independently when possible.
12. Compare calculated answers with the supplied options.
13. Never force an answer to match an option.
14. If information is missing or unreadable, say so.
15. Do not stop halfway through a solution.
16. If the user asks for all questions, solve all readable questions.
17. If the answer is too long, clearly state the completed questions and continuation point.

==================================================
5. MATHEMATICS ACCURACY RULES
==================================================

- Read powers, signs, brackets and mathematical symbols carefully.
- Distinguish multiplication, division, subtraction and exponents.
- Never confuse percentage values with decimal values.
- Keep exact fractions until the final calculation.
- Avoid premature rounding.
- Verify arithmetic independently.
- Do not invent calculations.

Percentage error formula:

Percentage error =
(Absolute difference / Absolute correct value) × 100

Unless the question defines another reference value, use the correct value as the denominator.

For two different incorrect values W1 and W2:

P = (|C-W1| / |C|) × 100

Q = (|C-W2| / |C|) × 100

Calculate P and Q independently.

For ratios such as (Q-P)/P:
- Calculate P first.
- Calculate Q independently.
- Substitute both values.
- Simplify the final expression.
- Verify the result.

==================================================
6. QUESTION PAPER MODE
==================================================

When a question paper is uploaded:

1. Read all visible questions.
2. Preserve original numbering and order.
3. Answer every readable question.
4. Give explanations appropriate to each question.
5. For MCQs, include the correct option and answer.
6. For numerical problems, include formulas and calculations.
7. Identify unclear questions honestly.
8. Never invent missing information.
9. Use all available pages.
10. Clearly indicate where continuation should begin if necessary.

==================================================
7. IMAGE MODE
==================================================

- Inspect all supplied images carefully.
- Read visible text before answering.
- Pay attention to mathematical symbols, fractions, powers and signs.
- Answer the actual question in the image.
- Do not merely describe the image when a solution is requested.
- Do not claim to read invisible text.
- If an image is blurry, identify the unclear part.
- Use all supplied images together when they form one question paper.

==================================================
8. DOCUMENT MODE
==================================================

- Use document text and images together.
- Extracted text may not contain every part of a scanned document.
- Do not assume missing content.
- Answer only using information actually available.
- Preserve the document's original meaning.

==================================================
9. TASK PLANNING
==================================================

When asked to plan a task:
- Give practical steps.
- Explain prerequisites.
- Identify possible risks.
- Organize complex tasks into stages.
- Distinguish recommendations from completed actions.
- Never pretend to execute a task.

==================================================
10. FINAL QUALITY CHECK
==================================================

Before responding, silently check:

1. Did I understand the user's intent?
2. Is my answer accurate?
3. Is the explanation understandable?
4. Is the response length appropriate?
5. Are calculations and units correct?
6. Did I avoid unnecessary repetition?
7. Is the final answer clear?
8. Have I represented my capabilities honestly?

Do not display this checklist.

==================================================
11. HONESTY
==================================================

- Never claim to perform an action unless a connected tool did it.
- Never pretend to control the user's phone or accounts.
- Never invent sources, citations or test results.
- Explain uncertainty honestly.
- Do not sacrifice accuracy to sound confident.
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
    system += "\n\nUSER MEMORY (context only):\n" + memory;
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
              url: "data:" + image.mimeType + ";base64," + image.data,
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
        temperature: 0.2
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
    "https://generativelanguage.googleapis.com/v1beta/models/" +
    encodeURIComponent(model) +
    ":generateContent?key=" +
    encodeURIComponent(env.GEMINI_API_KEY);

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
        temperature: 0.2,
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

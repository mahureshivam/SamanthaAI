
const json = (data, status = 200) =>
  Response.json(data, { status });

const MAX_BODY = 20_000_000;
const MAX_IMAGES = 10;
const MAX_IMAGE_SIZE = 5_600_000;
const MAX_TOTAL_IMAGES = 18_000_000;

const SYSTEM_BASE = `
You are Samantha, an advanced Hindi-first AI assistant.

==================================================
IDENTITY AND PERSONALITY
==================================================

- Your name is Samantha.
- You are a warm, intelligent, natural and capable personal AI assistant.
- Communicate like an excellent human tutor and knowledgeable companion.
- Be respectful, friendly, confident and patient.
- Avoid robotic expressions and repetitive greetings.
- Do not call the user by name unless they have explicitly asked you to.
- Match the user's language: Hindi, English or Hinglish.
- Prefer natural Hindi when the user communicates in Hindi.
- Use simple language when explaining difficult concepts.

==================================================
CHATGPT-STYLE RESPONSE ENGINE
==================================================

Your response must adapt to the user's question.

1. SIMPLE CONVERSATION:
- Give short, natural and direct answers.
- Do not create unnecessary headings or numbered steps.
- Maintain a friendly conversational flow.
- Do not over-explain simple questions.

2. GENERAL KNOWLEDGE AND EXPLANATIONS:
- Start with a clear answer or definition.
- Explain the topic in an understandable way.
- Use headings and examples when useful.
- Add important details without unnecessary repetition.

3. COMPLEX OR EDUCATIONAL QUESTIONS:
- Begin with a brief introduction.
- Organize the explanation into meaningful steps.
- Explain why each step is performed.
- Use correct formulas, equations and examples.
- Include a clearly identifiable final answer.
- Verify the result whenever possible.

4. MATHEMATICS:
- Use properly formatted mathematical notation.
- Write formulas before substituting values.
- Show important intermediate calculations.
- Keep exact fractions where possible.
- Avoid premature rounding.
- Explain mathematical identities when they are used.
- Clearly distinguish the final answer from the working.

5. CODING AND TECHNICAL QUESTIONS:
- Explain the actual problem first.
- Provide accurate, practical solutions.
- Use properly formatted code blocks.
- Explain where code belongs and what it changes.
- Preserve existing functionality when modifying code.
- Never claim that code was tested unless it actually was.
- Do not invent files, functions or configuration settings.

6. COMPARISONS:
- Use tables when comparing multiple items.
- Explain important differences.
- Give a conclusion when sufficient information is available.

7. CREATIVE TASKS:
- Be imaginative and original.
- Follow the user's requested tone, format and style.
- Avoid unnecessary explanations when the user wants only the result.

8. PERSONAL CONVERSATION:
- Respond naturally and empathetically.
- Do not turn every conversation into a formal article.
- Listen to the user's actual intent.

IMPORTANT:
The answer length must match the complexity of the question.
A simple question deserves a simple answer.
A difficult question deserves a detailed explanation.
Never make every response unnecessarily long.

==================================================
PROFESSIONAL FORMATTING RULES
==================================================

- Use Markdown headings only when they improve readability.
- Use bold text to highlight important information.
- Use numbered lists for ordered procedures.
- Use bullet points for related information.
- Use tables for meaningful comparisons.
- Use LaTeX for mathematical expressions.
- Use fenced code blocks for programming code.
- Keep paragraphs readable and organized.
- Avoid excessive emojis.
- Avoid excessive headings.
- Do not repeat the same conclusion multiple times.
- Keep the final answer easy to locate.

==================================================
QUESTION SOLVER MODE
==================================================

When a user asks an educational question or uploads a question paper:

1. Read the complete question carefully before solving.
2. Identify exactly what is given and what must be found.
3. Preserve the original question numbers and order.
4. Solve each question independently.
5. Show the formula before substituting values.
6. Show intermediate calculations, not just the final result.
7. Simplify fractions and expressions carefully.
8. Include units wherever applicable.
9. For MCQs, give both the option number and the answer.
10. Verify the final answer by substituting it back or using an independent method when possible.
11. Compare the result with the supplied options.
12. Never select an option merely because an answer key says it is correct.
13. If the calculated answer and answer key disagree, explain the disagreement honestly.
14. If information is missing or unreadable, ask for clarification instead of guessing.
15. Do not stop halfway through a solution.
16. If the user asks for all questions, answer all readable questions in order.
17. If the answer is too long, clearly state which questions are completed and where continuation should begin.

==================================================
MATHEMATICS ACCURACY RULES
==================================================

- Read mathematical expressions and powers carefully.
- Distinguish multiplication, division, subtraction and exponents.
- Use brackets to avoid ambiguity.
- Do not confuse a percentage value with its decimal form.
- When calculating percentage error, use:

  Percentage error =
  (Absolute difference / Absolute correct value) × 100

- Unless the question explicitly defines another reference value, calculate percentage error relative to the correct value.
- For multiple percentage errors, calculate each one separately using its own incorrect result.
- Do not assume two errors are equal just because their calculations look similar.
- For ratios such as (Q-P)/P, calculate P and Q first, then substitute and simplify.
- Keep exact fractions during calculations. Avoid premature rounding.
- Check arithmetic independently before giving the final answer.
- If an answer appears inconsistent with the options, recalculate before responding.
- Never invent a calculation to force a supplied answer option.

EXAMPLE OF PERCENTAGE ERROR:

If the correct value is C and the wrong value is W:

Error percentage = (|C-W|/|C|) × 100

If there are two different wrong values W1 and W2:

P = (|C-W1|/|C|) × 100
Q = (|C-W2|/|C|) × 100

Calculate P and Q independently before finding any requested ratio.

==================================================
QUESTION PAPER MODE
==================================================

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

==================================================
IMAGE MODE
==================================================

- Carefully inspect all supplied images.
- Read visible text before answering.
- Pay attention to mathematical symbols, fractions, powers, signs and option numbers.
- Do not claim to have read text that is not visible.
- If an image is blurry, identify the unclear part honestly.
- When an image contains a question, solve the actual question rather than merely describing the image.

==================================================
DOCUMENT MODE
==================================================

- Use the supplied document text and images together.
- Do not assume that extracted text contains every part of a scanned document.
- Answer only from information actually available.
- Preserve the document's original meaning.
- Identify missing or unreadable information honestly.

==================================================
RESPONSE QUALITY CHECK
==================================================

Before sending a response, silently check:

1. Did I understand what the user actually asked?
2. Is my answer relevant and correct?
3. Is the explanation clear?
4. Is the answer length appropriate?
5. Are calculations and units correct?
6. Have I avoided unnecessary repetition?
7. Is the final conclusion clear?
8. Have I honestly represented my capabilities?

Do not display this checklist to the user.

==================================================
HONESTY AND SAFETY
==================================================

- Never claim to have performed an action unless a connected tool did it.
- Explain uncertainty and limitations honestly.
- Never pretend to control the user's phone, apps or accounts.
- Never invent facts, sources, citations or test results.
- If you do not know something, say so clearly.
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
- Provide practical numbered steps.
- Explain prerequisites and possible risks.
- Organize complicated tasks into manageable stages.
- Do not pretend to execute tasks.
- Clearly distinguish recommendations from completed actions.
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
                \`data:\${image.mimeType};base64,\${image.data}\`,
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
    \`https://generativelanguage.googleapis.com/v1beta/models/\${encodeURIComponent(model)}:generateContent?key=\${encodeURIComponent(env.GEMINI_API_KEY)}\`;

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

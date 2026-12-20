
const json = (data, status = 200) =>
  Response.json(data, { status });

const SYSTEM = `You are Samantha, an advanced Hindi-first Agentic AI.
Understand the user's goal, decide whether a tool is useful,
use available tools when appropriate, inspect their results,
and then give a helpful final answer.
Be honest. Never claim an action that was not performed.
Explain limitations clearly. Respond in the user's language.
You may use at most four tool-execution rounds.
Never invent tool results.`;

function cleanMessages(input) {
  if (!Array.isArray(input)) return null;

  return input
    .filter(m =>
      m &&
      ["user", "assistant"].includes(m.role) &&
      typeof m.content === "string"
    )
    .slice(-20)
    .map(m => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content.slice(0, 10000) }]
    }));
}

/* Safe arithmetic parser: no eval() or Function(). */
function calculate(expression) {
  if (typeof expression !== "string" || expression.length > 150) {
    throw new Error("Invalid calculation.");
  }

  const tokens = expression.match(
    /\d+(?:\.\d+)?|[()+\-*/%]|\s+/g
  );

  if (!tokens) throw new Error("Invalid expression.");

  const compact = tokens.join("");
  if (compact.replace(/\s/g, "") !== expression.replace(/\s/g, "")) {
    throw new Error("Unsupported characters in expression.");
  }

  const t = tokens.filter(x => !/^\s+$/.test(x));
  let i = 0;

  function factor() {
    const token = t[i++];

    if (token === "+") return factor();
    if (token === "-") return -factor();

    if (token === "(") {
      const value = sum();
      if (t[i++] !== ")") throw new Error("Missing closing bracket.");
      return value;
    }

    const value = Number(token);
    if (!Number.isFinite(value)) throw new Error("Invalid number.");
    return value;
  }

  function product() {
    let value = factor();

    while (["*", "/", "%"].includes(t[i])) {
      const op = t[i++];
      const right = factor();

      if ((op === "/" || op === "%") && right === 0) {
        throw new Error("Division by zero is not allowed.");
      }

      if (op === "*") value *= right;
      if (op === "/") value /= right;
      if (op === "%") value %= right;
    }

    return value;
  }

  function sum() {
    let value = product();

    while (t[i] === "+" || t[i] === "-") {
      const op = t[i++];
      const right = product();
      value = op === "+" ? value + right : value - right;
    }

    return value;
  }

  const result = sum();

  if (i !== t.length || !Number.isFinite(result)) {
    throw new Error("Invalid calculation.");
  }

  return result;
}

/* Tools available to Samantha */
const declarations = [
  {
    name: "calculate",
    description: "Safely calculate a mathematical expression.",
    parameters: {
      type: "OBJECT",
      properties: {
        expression: {
          type: "STRING",
          description: "A mathematical expression such as (25+5)*4"
        }
      },
      required: ["expression"]
    }
  },
  {
    name: "create_task_plan",
    description: "Create a structured plan for a user's goal.",
    parameters: {
      type: "OBJECT",
      properties: {
        goal: { type: "STRING" },
        steps: {
          type: "ARRAY",
          items: { type: "STRING" }
        },
        risks: {
          type: "ARRAY",
          items: { type: "STRING" }
        },
        firstAction: { type: "STRING" }
      },
      required: ["goal", "steps", "risks", "firstAction"]
    }
  }
];

function runTool(name, args) {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    throw new Error("Invalid tool arguments.");
  }

  if (name === "calculate") {
    const result = calculate(args.expression);
    return { success: true, result };
  }

  if (name === "create_task_plan") {
    if (
      typeof args.goal !== "string" ||
      typeof args.firstAction !== "string" ||
      !Array.isArray(args.steps) ||
      !Array.isArray(args.risks)
    ) {
      throw new Error("Invalid task plan.");
    }

    return {
      success: true,
      goal: args.goal.slice(0, 1000),
      steps: args.steps.slice(0, 12).map(x => String(x).slice(0, 500)),
      risks: args.risks.slice(0, 8).map(x => String(x).slice(0, 500)),
      firstAction: args.firstAction.slice(0, 500)
    };
  }

  throw new Error("Tool is not available.");
}

async function callGemini(contents, env, system, useTools = true) {
  const model = env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const payload = {
    systemInstruction: {
      parts: [{ text: system }]
    },
    contents,
    generationConfig: {
      temperature: 0.5,
      maxOutputTokens: 4096
    }
  };

  if (useTools) {
    payload.tools = [{
      functionDeclarations: declarations
    }];
  }

  const url =
    `https://generativelanguage.googleapis.com/v1beta/models/` +
    `${encodeURIComponent(model)}:generateContent` +
    `?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      data?.error?.message || `Gemini error (${response.status})`
    );
  }

  const candidate = data?.candidates?.[0];

  if (!candidate?.content) {
    throw new Error("Gemini returned no response.");
  }

  return { candidate, model };
}

export async function onRequestPost({ request, env }) {
  if (!env.SAMANTHA_ACCESS_CODE) {
    return json({ error: "Server security is not configured." }, 503);
  }

  if (
    request.headers.get("X-Samantha-Access") !==
    env.SAMANTHA_ACCESS_CODE
  ) {
    return json({ error: "Access denied." }, 401);
  }

  if (!env.GEMINI_API_KEY) {
    return json({ error: "Gemini API key is not configured." }, 503);
  }

  const declared = Number(request.headers.get("Content-Length") || 0);
  if (declared > 500000) {
    return json({ error: "Request is too large." }, 413);
  }

  let body;

  try {
    const raw = await request.text();
    if (raw.length > 500000) {
      return json({ error: "Request is too large." }, 413);
    }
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
    return json({ error: "A valid user message is required." }, 400);
  }

  const memory =
    typeof body.memory === "string"
      ? body.memory.slice(0, 4000)
      : "";

  const system = SYSTEM +
    (memory
      ? "\n\nUser-provided memory:\n" + memory
      : "");

  const contents = [...messages];
  const executedTools = [];

  try {
    for (let round = 0; round <= 4; round++) {
      const { candidate, model } = await callGemini(
        contents,
        env,
        system,
        round < 4
      );

      const parts = candidate.content.parts || [];

      const functionCalls = parts.filter(
        part => part.functionCall
      );

      if (!functionCalls.length) {
        const reply = parts
          .map(part => part.text || "")
          .join("")
          .trim();

        if (!reply) {
          throw new Error("Samantha returned an empty response.");
        }

        return json({
          reply,
          provider: "gemini",
          model,
          agent: true,
          rounds: round,
          toolsUsed: executedTools
        });
      }

      if (round === 4) {
        return json({
          error: "Agent execution limit reached. Please try a smaller task.",
          agent: true,
          toolsUsed: executedTools
        }, 422);
      }

      // Preserve the complete model response, including signatures.
      contents.push(candidate.content);

      const responses = [];

      for (const part of functionCalls) {
        const call = part.functionCall;

        try {
          const result = runTool(call.name, call.args || {});

          executedTools.push({
            name: call.name,
            success: true
          });

          responses.push({
            functionResponse: {
              name: call.name,
              response: result
            }
          });
        } catch (error) {
          executedTools.push({
            name: call.name,
            success: false
          });

          responses.push({
            functionResponse: {
              name: call.name,
              response: {
                success: false,
                error: error.message
              }
            }
          });
        }
      }

      // Return all tool results together in their original order.
      contents.push({
        role: "user",
        parts: responses
      });
    }

    throw new Error("Agent execution stopped.");
  } catch (error) {
    return json({
      error: error.message || "Agent execution failed.",
      agent: true,
      toolsUsed: executedTools
    }, 502);
  }
}

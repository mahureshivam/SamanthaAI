
"use strict";

/* =========================================
   SAMANTHA ADVANCED AGENT ENGINE
   Gemini Function Calling
   Safe Tools + Bounded Execution
========================================= */

const json = (data, status = 200) =>
  Response.json(data, { status });

const MAX_ROUNDS = 4;
const MAX_TOOL_CALLS = 8;

const SYSTEM = `
You are Samantha, an advanced Hindi-first Agentic AI.

Your responsibilities:
1. Understand the user's actual goal.
2. Break complex tasks into smaller steps.
3. Select available tools when useful.
4. Execute available tools and inspect results.
5. Give a clear final answer in the user's language.

Tool instructions:
- Use calculate for mathematical calculations.
- For percentage calculations, convert them into arithmetic.
  Example: 18% of 25000 = 25000*18/100.
- Use create_task_plan for complex goals and planning.
- Never claim that a plan has been executed.
- Never invent tool results.

Safety:
- Be honest and practical.
- Never claim an external action was performed.
- You cannot independently control phones or external accounts.
- Do not pretend to access unavailable tools.
- Maximum 4 tool rounds and 8 total tool calls.
- Explain errors and limitations clearly.
`;

/* =========================================
   MESSAGE VALIDATION
========================================= */

function cleanMessages(input) {
  if (!Array.isArray(input)) return null;

  return input
    .filter(m =>
      m &&
      ["user", "assistant"].includes(m.role) &&
      typeof m.content === "string" &&
      m.content.trim()
    )
    .slice(-20)
    .map(m => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{
        text: m.content.slice(0, 10000)
      }]
    }));
}

/* =========================================
   SAFE CALCULATOR
   No eval() or Function()
========================================= */

function calculate(expression) {
  if (
    typeof expression !== "string" ||
    !expression.trim() ||
    expression.length > 150
  ) {
    throw new Error("Invalid mathematical expression.");
  }

  const tokens = expression.match(
    /\d+(?:\.\d+)?|[()+\-*/%]|\s+/g
  );

  if (
    !tokens ||
    tokens.join("").replace(/\s/g, "") !==
    expression.replace(/\s/g, "")
  ) {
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

      if (t[i++] !== ")") {
        throw new Error("Missing closing bracket.");
      }

      return value;
    }

    const value = Number(token);

    if (!Number.isFinite(value)) {
      throw new Error("Invalid number.");
    }

    return value;
  }

  function product() {
    let value = factor();

    while (["*", "/", "%"].includes(t[i])) {
      const operator = t[i++];
      const right = factor();

      if (
        (operator === "/" || operator === "%") &&
        right === 0
      ) {
        throw new Error("Division by zero is not allowed.");
      }

      if (operator === "*") value *= right;
      if (operator === "/") value /= right;
      if (operator === "%") value %= right;
    }

    return value;
  }

  function sum() {
    let value = product();

    while (t[i] === "+" || t[i] === "-") {
      const operator = t[i++];
      const right = product();

      value = operator === "+"
        ? value + right
        : value - right;
    }

    return value;
  }

  const result = sum();

  if (i !== t.length || !Number.isFinite(result)) {
    throw new Error("Invalid mathematical expression.");
  }

  return result;
}

/* =========================================
   AGENT TOOL DECLARATIONS
========================================= */

const declarations = [
  {
    name: "calculate",
    description:
      "Safely calculate a mathematical expression. " +
      "For percentages convert them into arithmetic, " +
      "for example 18 percent of 25000 is 25000*18/100.",
    parameters: {
      type: "OBJECT",
      properties: {
        expression: {
          type: "STRING",
          description: "Example: (25+5)*4"
        }
      },
      required: ["expression"]
    }
  },
  {
    name: "create_task_plan",
    description:
      "Create a practical step-by-step plan for a user's goal. " +
      "This creates a plan only; it does not execute external actions.",
    parameters: {
      type: "OBJECT",
      properties: {
        goal: {
          type: "STRING"
        },
        steps: {
          type: "ARRAY",
          items: {
            type: "STRING"
          }
        },
        risks: {
          type: "ARRAY",
          items: {
            type: "STRING"
          }
        },
        firstAction: {
          type: "STRING"
        }
      },
      required: [
        "goal",
        "steps",
        "risks",
        "firstAction"
      ]
    }
  }
];

/* =========================================
   TOOL EXECUTION
========================================= */

function runTool(name, args) {
  if (
    !args ||
    typeof args !== "object" ||
    Array.isArray(args)
  ) {
    throw new Error("Invalid tool arguments.");
  }

  if (name === "calculate") {
    return {
      success: true,
      result: calculate(args.expression)
    };
  }

  if (name === "create_task_plan") {
    if (
      typeof args.goal !== "string" ||
      typeof args.firstAction !== "string" ||
      !Array.isArray(args.steps) ||
      !Array.isArray(args.risks)
    ) {
      throw new Error("Invalid task plan arguments.");
    }

    return {
      success: true,
      goal: args.goal.slice(0, 1000),
      steps: args.steps
        .slice(0, 12)
        .map(step => String(step).slice(0, 500)),
      risks: args.risks
        .slice(0, 8)
        .map(risk => String(risk).slice(0, 500)),
      firstAction: args.firstAction.slice(0, 500)
    };
  }

  throw new Error("Requested tool is not available.");
}

/* =========================================
   GEMINI API
========================================= */

async function callGemini(contents, env, system, useTools) {
  const model =
    env.GEMINI_MODEL || "gemini-3.5-flash-lite";

  const payload = {
    systemInstruction: {
      parts: [{
        text: system
      }]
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

    payload.toolConfig = {
      functionCallingConfig: {
        mode: "AUTO"
      }
    };
  }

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
    body: JSON.stringify(payload)
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      data?.error?.message ||
      `Gemini request failed (${response.status}).`
    );

    error.status = response.status;
    throw error;
  }

  const candidate = data?.candidates?.[0];

  if (!candidate?.content) {
    throw new Error("Gemini returned no response.");
  }

  return {
    candidate,
    model
  };
}

/* =========================================
   TOOL ARGUMENT PARSING
========================================= */

function parseToolArgs(args) {
  if (typeof args === "string") {
    try {
      args = JSON.parse(args);
    } catch {
      throw new Error("Invalid tool argument JSON.");
    }
  }

  if (
    !args ||
    typeof args !== "object" ||
    Array.isArray(args)
  ) {
    throw new Error("Invalid tool arguments.");
  }

  return args;
}

/* =========================================
   MAIN AGENT ENGINE
========================================= */

export async function onRequestPost({ request, env }) {

  /* SECURITY */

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

  if (!env.GEMINI_API_KEY) {
    return json({
      error: "Gemini API key is not configured."
    }, 503);
  }

  /* REQUEST SIZE */

  const declared = Number(
    request.headers.get("Content-Length") || 0
  );

  if (declared > 500000) {
    return json({
      error: "Request is too large."
    }, 413);
  }

  let body;

  try {
    const raw = await request.text();

    if (raw.length > 500000) {
      return json({
        error: "Request is too large."
      }, 413);
    }

    body = JSON.parse(raw);

  } catch {
    return json({
      error: "Invalid JSON request."
    }, 400);
  }

  /* VALIDATE MESSAGES */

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

  const memory =
    typeof body.memory === "string"
      ? body.memory.slice(0, 4000)
      : "";

  const system =
    SYSTEM +
    (memory
      ? "\n\nUSER MEMORY:\n" + memory
      : "");

  const contents = [...messages];

  const executedTools = [];
  let totalToolCalls = 0;

  /* =====================================
     AGENT THINKING + TOOL LOOP
  ===================================== */

  try {
    for (let round = 0; round <= MAX_ROUNDS; round++) {

      const { candidate, model } = await callGemini(
        contents,
        env,
        system,
        round < MAX_ROUNDS
      );

      const parts = candidate.content.parts || [];

      const functionCalls = parts.filter(
        part => part.functionCall
      );

      /* FINAL RESPONSE */

      if (!functionCalls.length) {
        const reply = parts
          .map(part => part.text || "")
          .join("")
          .trim();

        if (!reply) {
          throw new Error(
            "Samantha returned an empty response."
          );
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

      /* PRESERVE MODEL TOOL CALL */

      contents.push(candidate.content);

      const responses = [];

      /* EXECUTE TOOLS */

      for (const part of functionCalls) {
        const call = part.functionCall;

        totalToolCalls++;

        if (totalToolCalls > MAX_TOOL_CALLS) {
          return json({
            error: "Agent tool-call limit reached. Please simplify the task.",
            agent: true,
            toolsUsed: executedTools
          }, 422);
        }

        try {
          const args = parseToolArgs(call.args || {});
          const result = runTool(call.name, args);

          executedTools.push({
            name: call.name,
            success: true
          });

          responses.push({
            functionResponse: {
              name: call.name,
              ...(call.id ? { id: call.id } : {}),
              response: result
            }
          });

        } catch (error) {

          executedTools.push({
            name: call.name || "unknown",
            success: false
          });

          responses.push({
            functionResponse: {
              name: call.name,
              ...(call.id ? { id: call.id } : {}),
              response: {
                success: false,
                error: error.message || "Tool execution failed."
              }
            }
          });
        }
      }

      /* RETURN TOOL RESULTS TO GEMINI */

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
    }, error.status === 429 ? 429 : 502);
  }
}

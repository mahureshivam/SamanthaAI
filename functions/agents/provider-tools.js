import { TOOL_REGISTRY } from "./tools.js";
import { getAgentAllowedTools } from "./permissions.js";

export const MAX_TOOL_CALLS_PER_STAGE = 3;

const TOOL_ALIASES = Object.freeze({
  math_calculate: "math.calculate",
  text_count: "text.count",
  text_uppercase: "text.uppercase"
});

const TOOL_NAMES = Object.freeze({
  "math.calculate": "math_calculate",
  "text.count": "text_count",
  "text.uppercase": "text_uppercase"
});

function parameterSchema(toolName, provider) {
  const definition = TOOL_REGISTRY[toolName];
  const properties = {};

  for (const key of definition.parameters) {
    properties[key] = {
      type: toolName === "math.calculate" ? "string" : "string",
      description: key === "expression"
        ? "Mathematical expression to calculate."
        : "Text input."
    };
  }

  if (provider === "gemini") {
    for (const value of Object.values(properties)) {
      value.type = "STRING";
    }

    return {
      type: "OBJECT",
      properties,
      required: [...definition.parameters]
    };
  }

  return {
    type: "object",
    properties,
    required: [...definition.parameters],
    additionalProperties: false
  };
}

export function getProviderTools(agent, provider) {
  if (!["gemini", "openai", "openrouter"].includes(provider)) {
    return [];
  }

  const allowed = getAgentAllowedTools(agent);

  if (!allowed.length) return [];

  const declarations = allowed.map(toolName => ({
    name: TOOL_NAMES[toolName],
    description: TOOL_REGISTRY[toolName].description,
    parameters: parameterSchema(
      toolName,
      provider === "gemini" ? "gemini" : "openai"
    )
  }));

  if (provider === "gemini") {
    return [{ functionDeclarations: declarations }];
  }

  return declarations.map(item => ({
    type: "function",
    function: {
      name: item.name,
      description: item.description,
      parameters: item.parameters
    }
  }));
}

export function normalizeToolName(name) {
  return TOOL_ALIASES[name] || null;
}

export function parseGeminiToolCalls(candidate) {
  const parts = candidate?.content?.parts;

  if (!Array.isArray(parts)) return [];

  return parts
    .filter(part => part?.functionCall)
    .map((part, index) => ({
      id: typeof part.functionCall.id === "string" &&
        part.functionCall.id
          ? part.functionCall.id
          : null,
      providerName: part.functionCall.name,
      name: normalizeToolName(part.functionCall.name),
      arguments: part.functionCall.args
    }));
}

export function parseOpenAIToolCalls(message) {
  const calls = message?.tool_calls;

  if (!Array.isArray(calls)) return [];

  return calls.map(call => {
    let args;

    try {
      args = JSON.parse(call?.function?.arguments || "");
    } catch {
      throw new Error("INVALID_TOOL_ARGUMENT_JSON");
    }

    return {
      id: typeof call.id === "string" ? call.id : "",
      name: normalizeToolName(call?.function?.name),
      arguments: args
    };
  });
}

export function validateProviderToolCalls(calls) {
  if (!Array.isArray(calls) || calls.length > MAX_TOOL_CALLS_PER_STAGE) {
    throw new Error("TOOL_CALL_LIMIT_EXCEEDED");
  }

  for (const call of calls) {
    if (
      !call ||
      typeof call.name !== "string" ||
      !TOOL_REGISTRY[call.name] ||
      !call.arguments ||
      typeof call.arguments !== "object" ||
      Array.isArray(call.arguments)
    ) {
      throw new Error("INVALID_PROVIDER_TOOL_CALL");
    }
  }

  return calls;
}

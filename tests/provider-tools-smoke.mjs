import assert from "node:assert/strict";

import {
  MAX_TOOL_CALLS_PER_STAGE,
  getProviderTools,
  normalizeToolName,
  parseGeminiToolCalls,
  parseOpenAIToolCalls,
  validateProviderToolCalls
} from "../functions/agents/provider-tools.js";

assert.equal(MAX_TOOL_CALLS_PER_STAGE, 3);

const planning = getProviderTools("planning", "openai");
assert.equal(planning.length, 1);
assert.equal(planning[0].function.name, "math_calculate");

const developer = getProviderTools("developer", "openai");
assert.equal(developer.length, 3);

const research = getProviderTools("research", "openai");
assert.equal(research.length, 1);
assert.equal(research[0].function.name, "text_count");

const supervisor = getProviderTools("supervisor", "openai");
assert.equal(supervisor.length, 1);
assert.equal(supervisor[0].function.name, "text_count");

assert.deepEqual(getProviderTools("unknown", "openai"), []);
assert.deepEqual(getProviderTools("developer", "unknown"), []);

const gemini = getProviderTools("planning", "gemini");
assert.equal(gemini[0].functionDeclarations[0].name, "math_calculate");
assert.equal(gemini[0].functionDeclarations[0].parameters.type, "OBJECT");
assert.equal(
  gemini[0].functionDeclarations[0].parameters.properties.expression.type,
  "STRING"
);

assert.equal(
  getProviderTools("developer", "openrouter")[0].type,
  "function"
);

assert.equal(normalizeToolName("math_calculate"), "math.calculate");
assert.equal(normalizeToolName("unknown_tool"), null);

const geminiCalls = parseGeminiToolCalls({
  content: {
    parts: [
      { text: "Calculating now" },
      {
        functionCall: {
          name: "math_calculate",
          args: { expression: "2+3" }
        }
      }
    ]
  }
});

assert.equal(geminiCalls.length, 1);
assert.equal(geminiCalls[0].name, "math.calculate");
assert.deepEqual(geminiCalls[0].arguments, { expression: "2+3" });

const openAICalls = parseOpenAIToolCalls({
  tool_calls: [{
    id: "call_1",
    function: {
      name: "math_calculate",
      arguments: '{"expression":"10*5"}'
    }
  }]
});

assert.equal(openAICalls[0].id, "call_1");
assert.equal(openAICalls[0].name, "math.calculate");
assert.deepEqual(openAICalls[0].arguments, { expression: "10*5" });

assert.throws(
  () => parseOpenAIToolCalls({
    tool_calls: [{
      function: {
        name: "math_calculate",
        arguments: "{invalid"
      }
    }]
  }),
  /INVALID_TOOL_ARGUMENT_JSON/
);

assert.throws(
  () => validateProviderToolCalls([{
    name: null,
    arguments: {}
  }]),
  /INVALID_PROVIDER_TOOL_CALL/
);

assert.throws(
  () => validateProviderToolCalls([{
    name: "unknown.tool",
    arguments: {}
  }]),
  /INVALID_PROVIDER_TOOL_CALL/
);

assert.throws(
  () => validateProviderToolCalls(
    Array.from({ length: 4 }, () => ({
      name: "math.calculate",
      arguments: { expression: "1+1" }
    }))
  ),
  /TOOL_CALL_LIMIT_EXCEEDED/
);

assert.equal(
  validateProviderToolCalls([{
    name: "math.calculate",
    arguments: { expression: "1+1" }
  }]).length,
  1
);

console.log("NEXUS Provider Tool Adapter tests passed.");

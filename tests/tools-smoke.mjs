import assert from "node:assert/strict";
import { executeTool, TOOL_REGISTRY } from "../functions/agents/tools.js";

function mustThrow(fn, code) {
  assert.throws(fn, error => error.message === code);
}

// Registry
assert.deepEqual(Object.keys(TOOL_REGISTRY), [
  "math.calculate",
  "text.count",
  "text.uppercase"
]);

// Calculator
assert.equal(executeTool("math.calculate", {
  expression: "(25+5)*4"
}).result, 120);

assert.equal(executeTool("math.calculate", {
  expression: "2^3^2"
}).result, 512);

assert.equal(executeTool("math.calculate", {
  expression: "-5+10"
}).result, 5);

// Text tools
assert.deepEqual(executeTool("text.count", {
  text: "Hello NEXUS AI"
}), {
  tool: "text.count",
  characters: 14,
  words: 3,
  lines: 1
});

assert.equal(executeTool("text.uppercase", {
  text: "NEXUS AI"
}).result, "NEXUS AI");

// Security: reject unknown tools and invalid arguments
mustThrow(
  () => executeTool("system.execute", {}),
  "TOOL_NOT_ALLOWED"
);

mustThrow(
  () => executeTool("math.calculate", {}),
  "INVALID_TOOL_ARGUMENTS"
);

mustThrow(
  () => executeTool("math.calculate", {
    expression: "2+2",
    extra: true
  }),
  "INVALID_TOOL_ARGUMENTS"
);

// Security: reject excessive exponents
mustThrow(
  () => executeTool("math.calculate", {
    expression: "2^1001"
  }),
  "EXPONENT_OUT_OF_RANGE"
);

mustThrow(
  () => executeTool("math.calculate", {
    expression: "2^(-1001)"
  }),
  "EXPONENT_OUT_OF_RANGE"
);

assert.equal(executeTool("math.calculate", {
  expression: "2^10"
}).result, 1024);

// Security: reject invalid expressions
mustThrow(
  () => executeTool("math.calculate", {
    expression: "2+process.exit()"
  }),
  "INVALID_EXPRESSION"
);

mustThrow(
  () => executeTool("math.calculate", {
    expression: "10/0"
  }),
  "DIVISION_BY_ZERO"
);

mustThrow(
  () => executeTool("math.calculate", {
    expression: "2+"
  }),
  "INVALID_EXPRESSION"
);

mustThrow(
  () => executeTool("text.count", {
    text: "x".repeat(10001)
  }),
  "INVALID_TEXT"
);

console.log("NEXUS Tool Registry security tests passed.");

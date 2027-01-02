import assert from "node:assert/strict";
import {
  executeAgentTool,
  getToolAuditLog
} from "../functions/agents/execution.js";

function mustThrow(fn, code) {
  assert.throws(fn, error => error.message === code);
}

// Authorized execution
assert.deepEqual(
  executeAgentTool("planning", "math.calculate", {
    expression: "(25+5)*4"
  }),
  {
    tool: "math.calculate",
    result: 120
  }
);

assert.equal(
  executeAgentTool("developer", "text.uppercase", {
    text: "nexus ai"
  }).result,
  "NEXUS AI"
);

// Unauthorized execution must be denied
mustThrow(
  () => executeAgentTool("research", "math.calculate", {
    expression: "2+2"
  }),
  "TOOL_PERMISSION_DENIED"
);

// Unknown agent must be denied
mustThrow(
  () => executeAgentTool("unknown-agent", "text.count", {
    text: "test"
  }),
  "AGENT_NOT_ALLOWED"
);

// Invalid arguments must fail safely
mustThrow(
  () => executeAgentTool("planning", "math.calculate", {
    expression: "2+"
  }),
  "INVALID_EXPRESSION"
);

// Audit records
const logs = getToolAuditLog();

assert.equal(logs[0].status, "success");
assert.equal(logs[0].agent, "planning");
assert.equal(logs[0].tool, "math.calculate");

assert.equal(logs[2].status, "denied");
assert.equal(logs[2].errorCode, "TOOL_PERMISSION_DENIED");

assert.equal(logs[3].status, "denied");
assert.equal(logs[3].errorCode, "AGENT_NOT_ALLOWED");

assert.equal(logs[4].status, "failed");
assert.equal(logs[4].errorCode, "INVALID_EXPRESSION");

// Audit log must not expose input arguments
assert.equal(
  Object.prototype.hasOwnProperty.call(logs[0], "args"),
  false
);

// Returned log copies cannot mutate internal audit records
logs[0].status = "tampered";
assert.equal(getToolAuditLog()[0].status, "success");

console.log("NEXUS Tool Execution Engine security tests passed.");

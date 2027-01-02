import assert from "node:assert/strict";
import {
  AGENT_TOOL_PERMISSIONS,
  getAgentAllowedTools,
  authorizeToolCall
} from "../functions/agents/permissions.js";

function mustThrow(fn, code) {
  assert.throws(fn, error => error.message === code);
}

// Known agents
assert.deepEqual(
  Object.keys(AGENT_TOOL_PERMISSIONS),
  ["planning", "developer", "research", "supervisor"]
);

// Explicit allowed calls
assert.equal(
  authorizeToolCall("planning", "math.calculate").allowed,
  true
);

assert.equal(
  authorizeToolCall("developer", "text.uppercase").allowed,
  true
);

assert.equal(
  authorizeToolCall("research", "text.count").allowed,
  true
);

assert.equal(
  authorizeToolCall("supervisor", "text.count").allowed,
  true
);

// Default deny
mustThrow(
  () => authorizeToolCall("unknown-agent", "text.count"),
  "AGENT_NOT_ALLOWED"
);

mustThrow(
  () => authorizeToolCall("planning", "text.uppercase"),
  "TOOL_PERMISSION_DENIED"
);

mustThrow(
  () => authorizeToolCall("research", "math.calculate"),
  "TOOL_PERMISSION_DENIED"
);

mustThrow(
  () => authorizeToolCall("supervisor", "system.execute"),
  "TOOL_NOT_ALLOWED"
);

// Unknown agent receives no tools
assert.deepEqual(getAgentAllowedTools("unknown-agent"), []);

// Returned permission list cannot mutate the policy
const tools = getAgentAllowedTools("planning");
tools.push("system.execute");

assert.deepEqual(
  getAgentAllowedTools("planning"),
  ["math.calculate"]
);

console.log("NEXUS Permission Layer security tests passed.");

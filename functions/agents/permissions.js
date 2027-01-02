import { TOOL_REGISTRY } from "./tools.js";

export const AGENT_TOOL_PERMISSIONS = Object.freeze({
  planning: Object.freeze([
    "math.calculate"
  ]),
  developer: Object.freeze([
    "math.calculate",
    "text.count",
    "text.uppercase"
  ]),
  research: Object.freeze([
    "text.count"
  ]),
  supervisor: Object.freeze([
    "text.count"
  ])
});

export function getAgentAllowedTools(agent) {
  if (!Object.prototype.hasOwnProperty.call(AGENT_TOOL_PERMISSIONS, agent)) {
    return [];
  }

  return [...AGENT_TOOL_PERMISSIONS[agent]];
}

export function authorizeToolCall(agent, toolName) {
  if (!Object.prototype.hasOwnProperty.call(AGENT_TOOL_PERMISSIONS, agent)) {
    throw new Error("AGENT_NOT_ALLOWED");
  }

  const definition = TOOL_REGISTRY[toolName];

  if (!definition) {
    throw new Error("TOOL_NOT_ALLOWED");
  }

  if (!AGENT_TOOL_PERMISSIONS[agent].includes(toolName)) {
    throw new Error("TOOL_PERMISSION_DENIED");
  }

  if (definition.requiresApproval === true) {
    throw new Error("APPROVAL_REQUIRED");
  }

  return Object.freeze({
    allowed: true,
    agent,
    tool: toolName,
    permission: definition.permission
  });
}

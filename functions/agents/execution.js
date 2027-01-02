import { authorizeToolCall } from "./permissions.js";
import { executeTool } from "./tools.js";

const MAX_AUDIT_ENTRIES = 100;
const auditLog = [];

function recordAudit(entry) {
  auditLog.push(Object.freeze({
    timestamp: Date.now(),
    ...entry
  }));

  if (auditLog.length > MAX_AUDIT_ENTRIES) {
    auditLog.shift();
  }
}

export function getToolAuditLog() {
  return auditLog.map(entry => ({ ...entry }));
}

export function executeAgentTool(agent, toolName, args = {}) {
  try {
    authorizeToolCall(agent, toolName);
  } catch (error) {
    recordAudit({
      agent,
      tool: toolName,
      status: "denied",
      errorCode: error.message
    });

    throw error;
  }

  try {
    const result = executeTool(toolName, args);

    recordAudit({
      agent,
      tool: toolName,
      status: "success"
    });

    return result;
  } catch (error) {
    recordAudit({
      agent,
      tool: toolName,
      status: "failed",
      errorCode: error.message
    });

    throw error;
  }
}

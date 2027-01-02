/*
 * NEXUS AI — MULTI-AGENT ORCHESTRATOR
 * Level 3 — Phase 1
 */

const WORKFLOWS = Object.freeze({
  coding: ["planning", "developer"],
  research: ["research"],
  planning: ["planning"],
  learning: ["planning"],
  decision: ["planning"],
  math: [],
  general: []
});

export function createOrchestrationPlan({
  taskType = "general",
  reviewRequired = false
} = {}) {
  const safeTask = Object.hasOwn(WORKFLOWS, taskType)
    ? taskType
    : "general";

  const agents = [...WORKFLOWS[safeTask]];

  if (reviewRequired === true) {
    agents.push("supervisor");
  }

  return {
    engine: "NEXUS_MULTI_AGENT",
    version: "3.0.0",
    taskType: safeTask,
    agents,
    executionMode: agents.length > 1
      ? "multi_agent"
      : agents.length === 1
        ? "single_agent"
        : "direct"
  };
}

export async function runAgentWorkflow({
  plan,
  input,
  executeAgent
} = {}) {
  if (!plan || !Array.isArray(plan.agents)) {
    throw new TypeError("A valid orchestration plan is required.");
  }

  if (typeof executeAgent !== "function") {
    throw new TypeError("executeAgent must be a function.");
  }

  const results = [];

  for (const agent of plan.agents) {
    const startedAt = Date.now();

    try {
      const response = await executeAgent({
        agent,
        input,
        previousResults: results.map(item => ({ ...item }))
      });

      const output = typeof response === "string"
        ? response
        : response?.output;

      if (typeof output !== "string" || !output.trim()) {
        throw new Error("AGENT_EMPTY_OUTPUT");
      }

      results.push({
        agent,
        status: "completed",
        output: output.trim(),
        latencyMs: Date.now() - startedAt
      });

    } catch (error) {
      results.push({
        agent,
        status: "failed",
        errorCode: String(error?.code || error?.message ||
          "AGENT_EXECUTION_FAILED").slice(0, 120),
        latencyMs: Date.now() - startedAt
      });

      return {
        ok: false,
        results,
        finalOutput: null,
        failedAgent: agent
      };
    }
  }

  return {
    ok: true,
    results,
    finalOutput: results.length
      ? results[results.length - 1].output
      : null,
    failedAgent: null
  };
}

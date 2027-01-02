import assert from "node:assert/strict";

import {
  createOrchestrationPlan,
  runAgentWorkflow
} from "../functions/agents/orchestrator.js";

const coding = createOrchestrationPlan({
  taskType: "coding",
  reviewRequired: true
});

assert.deepEqual(coding.agents, [
  "planning",
  "developer",
  "supervisor"
]);

assert.equal(coding.executionMode, "multi_agent");

const calls = [];

const result = await runAgentWorkflow({
  plan: coding,
  input: "Build a secure API",

  executeAgent: async ({ agent, previousResults }) => {
    calls.push(agent);

    if (agent === "developer") {
      assert.equal(previousResults.length, 1);
      assert.equal(
        previousResults[0].agent,
        "planning"
      );
    }

    if (agent === "supervisor") {
      assert.equal(previousResults.length, 2);
    }

    return `${agent} completed`;
  }
});

assert.equal(result.ok, true);
assert.deepEqual(calls, [
  "planning",
  "developer",
  "supervisor"
]);

assert.equal(
  result.finalOutput,
  "supervisor completed"
);

// Failure must stop the workflow.
const failed = await runAgentWorkflow({
  plan: coding,
  input: "Test failure",

  executeAgent: async ({ agent }) => {
    if (agent === "developer") {
      throw new Error("TEST_FAILURE");
    }

    return "planning completed";
  }
});

assert.equal(failed.ok, false);
assert.equal(failed.failedAgent, "developer");
assert.equal(failed.finalOutput, null);
assert.equal(failed.results.length, 2);

// Invalid task safely falls back.
assert.equal(
  createOrchestrationPlan({
    taskType: "unknown"
  }).taskType,
  "general"
);

// Missing executor is rejected.
await assert.rejects(
  () => runAgentWorkflow({ plan: coding }),
  TypeError
);

console.log("NEXUS Orchestrator tests passed.");

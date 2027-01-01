import assert from "node:assert/strict";
import { createAgentPlan } from "../functions/agents/brain.js";

// Coding request
const coding = createAgentPlan({
  taskType: "coding",
  reviewRequired: true
});

assert.equal(coding.primaryAgent, "brain");
assert.equal(coding.specialistAgent, "developer");
assert.equal(coding.supervisorRequired, true);
assert.deepEqual(coding.agentSequence, [
  "brain",
  "developer",
  "supervisor"
]);

// Research request
const research = createAgentPlan({
  taskType: "research"
});

assert.equal(research.specialistAgent, "research");

// Planning request
const planning = createAgentPlan({
  taskType: "planning"
});

assert.equal(planning.specialistAgent, "planning");

// General request
const general = createAgentPlan({
  taskType: "general"
});

assert.equal(general.specialistAgent, null);
assert.equal(general.executionMode, "brain");

// Invalid task must safely become general
const invalid = createAgentPlan({
  taskType: "unknown",
  reviewRequired: false
});

assert.equal(invalid.taskType, "general");
assert.deepEqual(invalid.agentSequence, ["brain"]);

console.log("NEXUS Brain Agent tests passed.");

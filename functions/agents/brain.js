/*
 * NEXUS AI — BRAIN AGENT
 * Agent Engine V1
 * Safe task routing; no external API calls.
 */

const AGENT_MAP = Object.freeze({
  coding: "developer",
  research: "research",
  planning: "planning"
});

const VALID_TASKS = [
  "coding",
  "math",
  "planning",
  "learning",
  "decision",
  "research",
  "general"
];

export function createAgentPlan({
  taskType = "general",
  reviewRequired = false
} = {}) {
  const safeTask = VALID_TASKS.includes(taskType)
    ? taskType
    : "general";

  const specialistAgent = AGENT_MAP[safeTask] || null;

  const sequence = ["brain"];

  if (specialistAgent) {
    sequence.push(specialistAgent);
  }

  if (reviewRequired === true) {
    sequence.push("supervisor");
  }

  return {
    engine: "NEXUS_AGENT_ENGINE",
    version: "1.0.0",
    taskType: safeTask,
    primaryAgent: "brain",
    specialistAgent,
    supervisorRequired: reviewRequired === true,
    agentSequence: sequence,
    executionMode: specialistAgent ? "specialist" : "brain"
  };
}

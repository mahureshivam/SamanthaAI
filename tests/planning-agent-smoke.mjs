import assert from "node:assert/strict";
import { getSpecialistInstructions } from "../functions/agents/specialists.js";
import { createAgentPlan } from "../functions/agents/brain.js";

const plan = createAgentPlan({
  taskType: "planning"
});

assert.equal(plan.specialistAgent, "planning");

const instructions = getSpecialistInstructions(plan);

assert.ok(instructions.includes("NEXUS Planning Agent"));
assert.ok(instructions.includes("Step-by-step action plan"));
assert.ok(instructions.includes("Dependencies and risks"));
assert.ok(instructions.includes("completion criteria"));

const developer = getSpecialistInstructions({
  specialistAgent: "developer"
});

assert.ok(developer.includes("NEXUS Developer Agent"));

const research = getSpecialistInstructions({
  specialistAgent: "research"
});

assert.ok(research.includes("NEXUS Research Agent"));

console.log("NEXUS Planning Agent tests passed.");

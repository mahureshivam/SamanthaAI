import assert from "node:assert/strict";
import { getSpecialistInstructions } from "../functions/agents/specialists.js";

const developer = getSpecialistInstructions({
  specialistAgent: "developer"
});

assert.ok(developer.includes("NEXUS Developer Agent"));
assert.ok(developer.includes("DEBUGGING RULES"));
assert.ok(developer.includes("root cause"));

const research = getSpecialistInstructions({
  specialistAgent: "research"
});

assert.ok(research.includes("NEXUS Research Agent"));
assert.ok(research.includes("Google Search grounding"));

const general = getSpecialistInstructions({
  specialistAgent: null
});

assert.equal(general, "");

console.log("NEXUS Developer Agent tests passed.");

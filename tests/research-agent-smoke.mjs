import assert from "node:assert/strict";
import { getSpecialistInstructions } from "../functions/agents/specialists.js";

const research = getSpecialistInstructions({
  specialistAgent: "research"
});

assert.ok(research.includes("NEXUS Research Agent"));
assert.ok(research.includes("Google Search grounding"));
assert.ok(research.includes("Never invent sources"));
assert.ok(research.includes("SOURCE RULES"));

const developer = getSpecialistInstructions({
  specialistAgent: "developer"
});

assert.ok(developer.includes("NEXUS Developer Agent"));

const general = getSpecialistInstructions({
  specialistAgent: null
});

assert.equal(general, "");

console.log("NEXUS Research Agent tests passed.");

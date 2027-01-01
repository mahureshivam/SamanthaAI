import assert from "node:assert/strict";
import { getSpecialistInstructions } from "../functions/agents/specialists.js";

const developer = getSpecialistInstructions({
  specialistAgent: "developer"
});

assert.ok(developer.includes("NEXUS Developer Agent"));
assert.ok(developer.includes("DEBUGGING RULES"));
assert.ok(developer.includes("root cause"));

const general = getSpecialistInstructions({
  specialistAgent: null
});

assert.equal(general, "");

const research = getSpecialistInstructions({
  specialistAgent: "research"
});

assert.equal(research, "");

console.log("NEXUS Developer Agent tests passed.");

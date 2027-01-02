import assert from "node:assert/strict";
import { getSupervisorInstructions } from "../functions/agents/supervisor.js";

const instructions = getSupervisorInstructions();

assert.ok(instructions.includes("NEXUS Supervisor Agent"));
assert.ok(instructions.includes("factual, logical and calculation errors"));
assert.ok(instructions.includes("Never invent facts"));
assert.ok(instructions.includes("Never claim independent verification"));

console.log("NEXUS Supervisor Agent tests passed.");

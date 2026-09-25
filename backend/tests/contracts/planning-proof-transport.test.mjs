import { it } from "node:test";
import assert from "node:assert/strict";
import transport from "../../src/lib/planningProofTransport.js";

const proof = () => {
  const row = { taskId: "task", values: { plannedDailyHours: { "2026-09-09": 1 / 3600 } }, unset: [] };
  return { version: "test", inputFingerprint: "exact-input", states: { ready: { valid: true } },
    taskPatchSets: { first: [row], second: [structuredClone(row)] },
    taskChangeSets: { first: [{ taskId: "task", before: 0, after: 1 / 3600 }] },
    profileSets: { first: { task: { "2026-09-09": 1 / 3600 } }, second: { task: { "2026-09-09": 1 / 3600 } } } };
};

it("round-trips every proof field and pools repeated rows without changing the input", () => {
  const input = proof();
  const before = structuredClone(input);
  const packed = transport.encodePeriodProof(input);
  assert.equal(packed.taskPatchSets.first[0], packed.taskPatchSets.second[0]);
  assert.equal(packed.profileSets.first.task, packed.profileSets.second.task);
  const restored = transport.decodePeriodProof(JSON.parse(JSON.stringify(packed)));
  assert.deepEqual(restored, input);
  assert.notEqual(restored.taskPatchSets.first[0], restored.taskPatchSets.second[0]);
  assert.deepEqual(input, before);
  assert.equal(transport.decodePeriodProof(input), input);
});

it("restores checkpoint and apply payloads while keeping source snapshots unchanged", () => {
  const input = { writerId: "owner", beforeSnapshot: { protected: true },
    checkpoint: { periodExplanations: proof() }, receipt: { periodExplanations: proof() },
    optimizationReceipt: { periodExplanations: proof(), checkpoint: { periodExplanations: proof() } } };
  const packed = transport.encodePlanningPayload(input);
  assert.equal(packed.beforeSnapshot, input.beforeSnapshot);
  assert.deepEqual(transport.decodePlanningPayload(JSON.parse(JSON.stringify(packed))), input);
});

it("keeps repeated candidate records out of the request size", () => {
  const input = proof();
  const tasks = Array.from({ length: 400 }, (_, index) => ({ taskId: `task-${index}`,
    values: { startDate: "2026-09-09", duration: 2, plannedDailyHours: { "2026-09-09": 1 / 3600 } }, unset: [] }));
  input.taskPatchSets = Object.fromEntries(Array.from({ length: 90 }, (_, index) => [`candidate-${index}`, tasks]));
  const packed = transport.encodePeriodProof(input);
  assert.ok(JSON.stringify(packed).length < JSON.stringify(input).length / 5);
  assert.deepEqual(transport.decodePeriodProof(JSON.parse(JSON.stringify(packed))), input);
});

for (const ref of [-1, 1.5, "0", 999999]) it(`rejects invalid row reference ${ref}`, () => {
  const packed = transport.encodePeriodProof(proof());
  packed.taskPatchSets.first[0] = ref;
  assert.throws(() => transport.decodePeriodProof(packed), /Invalid planning proof/);
});

it("rejects unknown wire formats", () => {
  assert.throws(() => transport.decodePeriodProof({ ...proof(), wireFormat: "unknown" }), /Invalid planning proof/);
});

it("bounds logical expansion before hashing or saving repeated records", () => {
  const packed = transport.encodePeriodProof(proof());
  packed.taskPatchSets.first = Array(1000).fill(packed.taskPatchSets.first[0]);
  assert.throws(() => transport.decodePeriodProof(packed, 10_000), /Invalid planning proof/);
});

it("preserves literal special keys without changing object prototypes", () => {
  const input = proof();
  input.profileSets.first = JSON.parse('{"__proto__":{"2026-09-09":1}}');
  const restored = transport.decodePeriodProof(JSON.parse(JSON.stringify(transport.encodePeriodProof(input))));
  assert.deepEqual(restored, input);
  assert.equal(Object.getPrototypeOf(restored.profileSets.first), Object.prototype);
  assert.equal(Object.prototype["2026-09-09"], undefined);
});

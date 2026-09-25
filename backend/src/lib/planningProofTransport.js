"use strict";

const WIRE_FORMAT = "period-proof-rows-v1";
const ARRAY_FIELDS = ["taskPatchSets", "taskChangeSets"];
const MAX_EXPANDED_BYTES = 256 * 1024 * 1024;
const byteLength = text => new TextEncoder().encode(text).byteLength;
const invalid = () => { throw new Error("Invalid planning proof transport."); };

// Pool repeated task records, preserving every value and its original order.
const encodePeriodProof = proof => {
  if (!proof || !proof.taskPatchSets || !proof.taskChangeSets || !proof.profileSets) return proof;
  const rows = [];
  const indices = new Map();
  const reference = row => {
    const key = JSON.stringify(row);
    if (!indices.has(key)) {
      indices.set(key, rows.length);
      rows.push(row);
    }
    return indices.get(key);
  };
  const packed = { ...proof, wireFormat: WIRE_FORMAT, rows };
  for (const field of ARRAY_FIELDS) packed[field] = Object.fromEntries(
    Object.entries(proof[field]).map(([key, values]) => [key, values.map(reference)]));
  packed.profileSets = Object.fromEntries(Object.entries(proof.profileSets).map(([key, profile]) =>
    [key, Object.fromEntries(Object.entries(profile).map(([taskId, row]) => [taskId, reference(row)]))]));
  return packed;
};

const decodePeriodProof = (proof, maxExpandedBytes = MAX_EXPANDED_BYTES) => {
  if (!proof || proof.wireFormat === undefined) return proof;
  if (proof.wireFormat !== WIRE_FORMAT) invalid();
  const { wireFormat, rows, ...restored } = proof;
  void wireFormat;
  if (!Array.isArray(rows) || !rows.every(row => row && typeof row === "object" && !Array.isArray(row))) invalid();
  const sizes = rows.map(row => byteLength(JSON.stringify(row)));
  // Bound expansion before downstream hashing/serialization; no nested references.
  let expandedBytes = byteLength(JSON.stringify(proof));
  const dereference = index => {
    if (!Number.isSafeInteger(index) || index < 0 || index >= rows.length) invalid();
    expandedBytes += sizes[index];
    if (expandedBytes > maxExpandedBytes) invalid();
    // JSON requests originally contain independent records, not mutable aliases.
    return structuredClone(rows[index]);
  };
  for (const field of ARRAY_FIELDS) {
    if (!restored[field] || typeof restored[field] !== "object" || Array.isArray(restored[field])) invalid();
    restored[field] = Object.fromEntries(Object.entries(restored[field]).map(([key, refs]) => {
      if (!Array.isArray(refs)) invalid();
      return [key, refs.map(dereference)];
    }));
  }
  if (!restored.profileSets || typeof restored.profileSets !== "object" || Array.isArray(restored.profileSets)) invalid();
  restored.profileSets = Object.fromEntries(Object.entries(restored.profileSets).map(([key, profile]) => {
    if (!profile || typeof profile !== "object" || Array.isArray(profile)) invalid();
    return [key, Object.fromEntries(Object.entries(profile).map(([taskId, ref]) => [taskId, dereference(ref)]))];
  }));
  return restored;
};

// Only planning proof fields use this wire representation. Source snapshots stay plain.
const mapProofs = (payload, transform) => {
  if (!payload || typeof payload !== "object") return payload;
  const mapNode = receipt => receipt ? {
    ...receipt,
    ...(receipt.periodExplanations ? { periodExplanations: transform(receipt.periodExplanations) } : {}),
  } : receipt;
  const mapReceipt = receipt => receipt ? { ...mapNode(receipt),
    ...(receipt.checkpoint ? { checkpoint: mapNode(receipt.checkpoint) } : {}),
  } : receipt;
  return {
    ...payload,
    ...(payload.checkpoint ? { checkpoint: mapNode(payload.checkpoint) } : {}),
    ...(payload.receipt ? { receipt: mapReceipt(payload.receipt) } : {}),
    ...(payload.optimizationReceipt ? { optimizationReceipt: mapReceipt(payload.optimizationReceipt) } : {}),
  };
};

module.exports = { encodePeriodProof, decodePeriodProof,
  encodePlanningPayload: payload => mapProofs(payload, encodePeriodProof),
  decodePlanningPayload: payload => mapProofs(payload, decodePeriodProof) };

import * as sharedHash from "../../../backend/src/lib/stableHash";

const hashing = sharedHash as unknown as {
  stableSerialize: (value: unknown) => string;
  buildSemanticHash: (value: unknown) => string;
};
export const stableSerialize = hashing.stableSerialize;
export const buildSemanticHash = hashing.buildSemanticHash;

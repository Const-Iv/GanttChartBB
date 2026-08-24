const rightRotate = (value: number, amount: number): number =>
  (value >>> amount) | (value << (32 - amount));

const sha256 = (input: string): string => {
  const maxWord = 2 ** 32;
  const words: number[] = [];
  const hash: number[] = [];
  const primes: number[] = [];
  let candidate = 2;

  while (primes.length < 64) {
    let isPrime = true;
    for (let divisor = 2; divisor * divisor <= candidate; divisor += 1) {
      if (candidate % divisor === 0) {
        isPrime = false;
        break;
      }
    }
    if (isPrime) {
      primes.push(candidate);
      if (hash.length < 8) hash.push((Math.sqrt(candidate) * maxWord) | 0);
    }
    candidate += 1;
  }

  const constants = primes.map(prime => (Math.cbrt(prime) * maxWord) | 0);
  const bytes = new TextEncoder().encode(input);
  const bitLength = bytes.length * 8;
  const padded = Array.from(bytes);
  padded.push(0x80);
  while (padded.length % 64 !== 56) padded.push(0);
  for (let index = 7; index >= 0; index -= 1) {
    padded.push(index >= 4 ? 0 : (bitLength >>> (index * 8)) & 0xff);
  }

  for (let offset = 0; offset < padded.length; offset += 64) {
    for (let index = 0; index < 16; index += 1) {
      const start = offset + index * 4;
      words[index] =
        (padded[start] << 24) |
        (padded[start + 1] << 16) |
        (padded[start + 2] << 8) |
        padded[start + 3];
    }
    for (let index = 16; index < 64; index += 1) {
      const word15 = words[index - 15];
      const word2 = words[index - 2];
      const sigma0 = rightRotate(word15, 7) ^ rightRotate(word15, 18) ^ (word15 >>> 3);
      const sigma1 = rightRotate(word2, 17) ^ rightRotate(word2, 19) ^ (word2 >>> 10);
      words[index] = (words[index - 16] + sigma0 + words[index - 7] + sigma1) | 0;
    }

    const state = hash.slice();
    for (let index = 0; index < 64; index += 1) {
      const sigma1 = rightRotate(state[4], 6) ^ rightRotate(state[4], 11) ^ rightRotate(state[4], 25);
      const choice = (state[4] & state[5]) ^ (~state[4] & state[6]);
      const temp1 = (state[7] + sigma1 + choice + constants[index] + words[index]) | 0;
      const sigma0 = rightRotate(state[0], 2) ^ rightRotate(state[0], 13) ^ rightRotate(state[0], 22);
      const majority = (state[0] & state[1]) ^ (state[0] & state[2]) ^ (state[1] & state[2]);
      const temp2 = (sigma0 + majority) | 0;
      state.unshift((temp1 + temp2) | 0);
      state[4] = (state[4] + temp1) | 0;
      state.pop();
    }
    hash.forEach((value, index) => {
      hash[index] = (value + state[index]) | 0;
    });
  }

  return hash.map(value => (value >>> 0).toString(16).padStart(8, "0")).join("");
};

const normalizeForStableJson = (value: unknown): unknown => {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalizeForStableJson);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, normalizeForStableJson(entry)])
    );
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return Object.is(value, -0) ? 0 : value;
  }
  return value;
};

export const stableSerialize = (value: unknown): string =>
  JSON.stringify(normalizeForStableJson(value));

export const buildSemanticHash = (value: unknown): string =>
  `sha256:${sha256(stableSerialize(value))}`;

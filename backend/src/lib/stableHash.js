"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildSemanticHash = exports.stableSerialize = void 0;
const rightRotate = (value, amount) => (value >>> amount) | (value << (32 - amount));
const sha256Constants = (() => {
    const maxWord = 2 ** 32;
    const hash = [];
    const primes = [];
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
            if (hash.length < 8)
                hash.push((Math.sqrt(candidate) * maxWord) | 0);
        }
        candidate += 1;
    }
    return { initial: hash, rounds: primes.map(prime => (Math.cbrt(prime) * maxWord) | 0) };
})();
const sha256 = (input) => {
    const hash = sha256Constants.initial.slice();
    const constants = sha256Constants.rounds;
    const words = new Int32Array(64);
    const bytes = new TextEncoder().encode(input);
    const bitLength = bytes.length * 8;
    const padded = new Uint8Array(Math.ceil((bytes.length + 9) / 64) * 64);
    padded.set(bytes);
    padded[bytes.length] = 0x80;
    const lengthView = new DataView(padded.buffer);
    lengthView.setUint32(padded.length - 8, Math.floor(bitLength / 2 ** 32));
    lengthView.setUint32(padded.length - 4, bitLength >>> 0);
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
        let [a, b, c, d, e, f, g, h] = hash;
        for (let index = 0; index < 64; index += 1) {
            const sigma1 = rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25);
            const choice = (e & f) ^ (~e & g);
            const temp1 = (h + sigma1 + choice + constants[index] + words[index]) | 0;
            const sigma0 = rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22);
            const majority = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (sigma0 + majority) | 0;
            h = g;
            g = f;
            f = e;
            e = (d + temp1) | 0;
            d = c;
            c = b;
            b = a;
            a = (temp1 + temp2) | 0;
        }
        hash[0] = (hash[0] + a) | 0;
        hash[1] = (hash[1] + b) | 0;
        hash[2] = (hash[2] + c) | 0;
        hash[3] = (hash[3] + d) | 0;
        hash[4] = (hash[4] + e) | 0;
        hash[5] = (hash[5] + f) | 0;
        hash[6] = (hash[6] + g) | 0;
        hash[7] = (hash[7] + h) | 0;
    }
    return hash.map(value => (value >>> 0).toString(16).padStart(8, "0")).join("");
};
const normalizeForStableJson = (value) => {
    if (value instanceof Date)
        return value.toISOString();
    if (Array.isArray(value))
        return value.map(normalizeForStableJson);
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value)
            .filter(([, entry]) => entry !== undefined)
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([key, entry]) => [key, normalizeForStableJson(entry)]));
    }
    if (typeof value === "number") {
        if (!Number.isFinite(value))
            return null;
        return Object.is(value, -0) ? 0 : value;
    }
    return value;
};
const stableSerialize = (value) => JSON.stringify(normalizeForStableJson(value));
exports.stableSerialize = stableSerialize;
const buildSemanticHash = (value) => `sha256:${sha256((0, exports.stableSerialize)(value))}`;
exports.buildSemanticHash = buildSemanticHash;

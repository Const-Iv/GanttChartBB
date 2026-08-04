export type NameMatchResult = {
  score: number;
  isExact: boolean;
};

export type PersonIdentity = {
  id: string;
  firstName: string;
  lastName: string;
  nickname?: string;
  aliases?: string[];
};

export type PersonIdentityMatch<T extends PersonIdentity> = NameMatchResult & {
  identity: T;
};

export type UniquePersonIdentityResolution<T extends PersonIdentity> = {
  matchedIdentity: T | null;
  matches: PersonIdentityMatch<T>[];
  isAmbiguous: boolean;
};

export const HIGH_CONFIDENCE_MATCH_SCORE = 0.86;
export const SIMILAR_MATCH_SCORE = 0.72;

const MAX_VARIANTS = 32;
const PREFIX_SIMILARITY_SCORE = 0.82;
const COMBINED_STRING_WEIGHT = 0.4;
const COMBINED_TOKEN_WEIGHT = 0.6;
const UNIQUE_CONFIDENCE_MARGIN = 0.08;

const normalizeNameValue = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const containsCyrillic = (value: string) => /[а-яё]/i.test(value);
const containsLatin = (value: string) => /[a-z]/i.test(value);

const RU_TO_EN_MAP: Record<string, string> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "e",
  ё: "e",
  ж: "zh",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "sch",
  ы: "y",
  э: "e",
  ю: "yu",
  я: "ya",
  ь: "",
  ъ: "",
};

const EN_TO_RU_MAP: Record<string, string> = {
  a: "а",
  b: "б",
  c: "к",
  d: "д",
  e: "е",
  f: "ф",
  g: "г",
  h: "х",
  i: "и",
  j: "дж",
  k: "к",
  l: "л",
  m: "м",
  n: "н",
  o: "о",
  p: "п",
  q: "к",
  r: "р",
  s: "с",
  t: "т",
  u: "у",
  v: "в",
  w: "в",
  x: "кс",
  y: "й",
  z: "з",
};

const EN_PATTERNS: Array<{ from: string; to: string }> = [
  { from: "shch", to: "щ" },
  { from: "sch", to: "щ" },
  { from: "yo", to: "ё" },
  { from: "yu", to: "ю" },
  { from: "ya", to: "я" },
  { from: "zh", to: "ж" },
  { from: "kh", to: "х" },
  { from: "ts", to: "ц" },
  { from: "ch", to: "ч" },
  { from: "sh", to: "ш" },
];

const transliterateRuToEn = (value: string) => {
  let result = "";
  for (const char of value) {
    if (char === " ") {
      result += " ";
      continue;
    }
    result += RU_TO_EN_MAP[char] ?? char;
  }
  return normalizeNameValue(result);
};

const transliterateEnToRu = (value: string) => {
  const normalized = normalizeNameValue(value);
  let result = "";
  let index = 0;
  while (index < normalized.length) {
    const current = normalized[index];
    if (current === " ") {
      result += " ";
      index += 1;
      continue;
    }
    let matched = false;
    for (const pattern of EN_PATTERNS) {
      if (normalized.startsWith(pattern.from, index)) {
        result += pattern.to;
        index += pattern.from.length;
        matched = true;
        break;
      }
    }
    if (matched) continue;
    result += EN_TO_RU_MAP[current] ?? current;
    index += 1;
  }
  return normalizeNameValue(result);
};

const expandLatinVariants = (values: Set<string>) => {
  const replacements: Array<[string, string]> = [
    ["ya", "ia"],
    ["ya", "iya"],
    ["yu", "iu"],
    ["yo", "eo"],
    ["kh", "h"],
    ["ts", "c"],
    ["iy", "y"],
    ["iy", "i"],
    ["ye", "e"],
  ];
  const out = new Set(values);
  for (const [from, to] of replacements) {
    for (const value of Array.from(out)) {
      if (!value.includes(from)) continue;
      out.add(value.replace(new RegExp(from, "g"), to));
      if (out.size >= MAX_VARIANTS) return out;
    }
  }
  return out;
};

type NameVariant = {
  value: string;
  tokens: string[];
  tokenKey: string;
};

const splitTokens = (value: string) => value.split(" ").filter(Boolean);

const buildNameVariants = (value: string): NameVariant[] => {
  const normalized = normalizeNameValue(value);
  if (!normalized) return [];

  const latinVariants = new Set<string>();
  const cyrillicVariants = new Set<string>();

  if (containsLatin(normalized)) latinVariants.add(normalized);
  if (containsCyrillic(normalized)) cyrillicVariants.add(normalized);

  if (containsCyrillic(normalized)) latinVariants.add(transliterateRuToEn(normalized));
  if (containsLatin(normalized)) cyrillicVariants.add(transliterateEnToRu(normalized));

  const expandedLatin = expandLatinVariants(latinVariants);
  const merged = new Set<string>([...expandedLatin, ...cyrillicVariants]);

  return Array.from(merged).map(item => ({
    value: item,
    tokens: splitTokens(item),
    tokenKey: splitTokens(item).sort((left, right) => left.localeCompare(right, "en")).join(" "),
  }));
};

const levenshteinDistance = (left: string, right: string) => {
  if (left === right) return 0;
  const leftLength = left.length;
  const rightLength = right.length;
  if (leftLength === 0) return rightLength;
  if (rightLength === 0) return leftLength;

  const matrix = Array.from({ length: leftLength + 1 }, () => new Array<number>(rightLength + 1).fill(0));
  for (let i = 0; i <= leftLength; i += 1) {
    matrix[i][0] = i;
  }
  for (let j = 0; j <= rightLength; j += 1) {
    matrix[0][j] = j;
  }
  for (let i = 1; i <= leftLength; i += 1) {
    for (let j = 1; j <= rightLength; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
    }
  }
  return matrix[leftLength][rightLength];
};

const stringSimilarity = (left: string, right: string) => {
  if (!left || !right) return 0;
  if (left === right) return 1;
  const distance = levenshteinDistance(left, right);
  return 1 - distance / Math.max(left.length, right.length);
};

const tokenSimilarity = (left: string, right: string) => {
  if (!left || !right) return 0;
  if (left === right) return 1;
  if (left.length >= 3 && right.length >= 3 && (left.startsWith(right) || right.startsWith(left))) {
    return PREFIX_SIMILARITY_SCORE;
  }
  return stringSimilarity(left, right);
};

const averageBestTokenScore = (sourceTokens: string[], targetTokens: string[]) => {
  if (sourceTokens.length === 0 || targetTokens.length === 0) return 0;
  return (
    sourceTokens.reduce((sum, token) => {
      let best = 0;
      for (const candidate of targetTokens) {
        best = Math.max(best, tokenSimilarity(token, candidate));
      }
      return sum + best;
    }, 0) / sourceTokens.length
  );
};

const tokenSimilarityScore = (leftTokens: string[], rightTokens: string[]) => {
  if (leftTokens.length === 0 || rightTokens.length === 0) return 0;
  const forward = averageBestTokenScore(leftTokens, rightTokens);
  const backward = averageBestTokenScore(rightTokens, leftTokens);
  return (forward + backward) / 2;
};

export const matchPersonNames = (sourceName: string, targetName: string): NameMatchResult => {
  const sourceVariants = buildNameVariants(sourceName);
  const targetVariants = buildNameVariants(targetName);
  if (sourceVariants.length === 0 || targetVariants.length === 0) {
    return { score: 0, isExact: false };
  }

  let bestScore = 0;
  let isExact = false;

  sourceVariants.forEach(sourceVariant => {
    targetVariants.forEach(targetVariant => {
      if (sourceVariant.tokenKey === targetVariant.tokenKey) {
        isExact = true;
        bestScore = 1;
        return;
      }
      const stringScore = stringSimilarity(sourceVariant.tokenKey, targetVariant.tokenKey);
      const tokensScore = tokenSimilarityScore(sourceVariant.tokens, targetVariant.tokens);
      const combinedScore = COMBINED_STRING_WEIGHT * stringScore + COMBINED_TOKEN_WEIGHT * tokensScore;
      if (combinedScore > bestScore) bestScore = combinedScore;
    });
  });

  return { score: bestScore, isExact };
};

export const getPersonIdentityNames = (identity: PersonIdentity) => {
  const names = [
    `${identity.firstName} ${identity.lastName}`.trim(),
    identity.nickname?.trim() ?? "",
    ...(identity.aliases ?? []).map(alias => alias.trim()),
  ].filter(Boolean);
  return Array.from(new Set(names));
};

export const mergePersonIdentityAliases = (identity: PersonIdentity, aliases: string[]) => {
  const canonicalNames = new Set(
    [`${identity.firstName} ${identity.lastName}`.trim(), identity.nickname?.trim() ?? ""]
      .filter(Boolean)
      .map(normalizeNameValue),
  );
  const merged = new Map<string, string>();
  [...(identity.aliases ?? []), ...aliases].forEach(alias => {
    const trimmed = alias.trim();
    const key = normalizeNameValue(trimmed);
    if (!key || canonicalNames.has(key) || merged.has(key)) return;
    merged.set(key, trimmed);
  });
  return Array.from(merged.values());
};

export const matchPersonIdentity = (sourceName: string, identity: PersonIdentity): NameMatchResult => {
  let best: NameMatchResult = { score: 0, isExact: false };
  getPersonIdentityNames(identity).forEach(candidateName => {
    const current = matchPersonNames(sourceName, candidateName);
    if (current.isExact || current.score > best.score) {
      best = current;
    }
  });
  return best;
};

export const rankPersonIdentityMatches = <T extends PersonIdentity>(
  sourceName: string,
  identities: T[],
): PersonIdentityMatch<T>[] =>
  identities
    .map(identity => ({ identity, ...matchPersonIdentity(sourceName, identity) }))
    .filter(match => match.score > 0)
    .sort((left, right) =>
      Number(right.isExact) - Number(left.isExact) ||
      right.score - left.score ||
      left.identity.id.localeCompare(right.identity.id)
    );

export const resolveUniquePersonIdentity = <T extends PersonIdentity>(
  sourceName: string,
  identities: T[],
): UniquePersonIdentityResolution<T> => {
  const matches = rankPersonIdentityMatches(sourceName, identities);
  const exactMatches = matches.filter(match => match.isExact);
  if (exactMatches.length === 1) {
    return { matchedIdentity: exactMatches[0].identity, matches, isAmbiguous: false };
  }
  if (exactMatches.length > 1) {
    return { matchedIdentity: null, matches, isAmbiguous: true };
  }

  const highConfidence = matches.filter(match => match.score >= HIGH_CONFIDENCE_MATCH_SCORE);
  if (highConfidence.length === 0) {
    return { matchedIdentity: null, matches, isAmbiguous: false };
  }
  const [best, second] = highConfidence;
  const isUnique = !second || best.score - second.score >= UNIQUE_CONFIDENCE_MARGIN;
  return {
    matchedIdentity: isUnique ? best.identity : null,
    matches,
    isAmbiguous: !isUnique,
  };
};

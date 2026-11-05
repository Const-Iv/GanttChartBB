const {
  createHmac,
  randomBytes,
  scrypt: scryptCallback,
  timingSafeEqual,
} = require("node:crypto");
const { promisify } = require("node:util");
const { parseAccountAccess, FULL_ACCESS } = require("./projectAccess");

const scrypt = promisify(scryptCallback);

const COOKIE_NAME = "gantt_session";
const DEFAULT_SESSION_TTL_SECONDS = 12 * 60 * 60;
const DEFAULT_RATE_LIMIT_ATTEMPTS = 5;
const DEFAULT_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_RATE_LIMIT_MAX_ENTRIES = 10_000;
const MAX_PASSWORD_LENGTH = 1024;
const MAX_USERNAME_LENGTH = 128;
const SCRYPT_KEY_LENGTH = 32;
const SCRYPT_PARAMS = Object.freeze({ N: 16384, r: 8, p: 1 });

const normalizeUsername = (value) => String(value || "").trim().toLowerCase();

const parseBooleanFlag = (value, name) => {
  if (value === undefined || value === null || String(value).trim() === "") {
    return null;
  }
  const normalized = String(value).trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) return true;
  if (["0", "false", "no", "off"].includes(normalized)) return false;
  throw new Error(`${name} must be a boolean flag.`);
};

const assertPasswordInput = (password) => {
  if (typeof password !== "string" || password.length < 1 || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error("Password must be a non-empty string within the supported length.");
  }
};

const parsePasswordHash = (encodedHash) => {
  const parts = String(encodedHash || "").split(":");
  if (parts.length !== 7 || parts[0] !== "scrypt") {
    throw new Error("Password hash must use the supported scrypt format.");
  }

  const [, rawN, rawR, rawP, rawKeyLength, saltValue, hashValue] = parts;
  const N = Number.parseInt(rawN, 10);
  const r = Number.parseInt(rawR, 10);
  const p = Number.parseInt(rawP, 10);
  const keyLength = Number.parseInt(rawKeyLength, 10);
  const salt = Buffer.from(saltValue, "base64url");
  const hash = Buffer.from(hashValue, "base64url");

  if (
    N !== SCRYPT_PARAMS.N ||
    r !== SCRYPT_PARAMS.r ||
    p !== SCRYPT_PARAMS.p ||
    keyLength !== SCRYPT_KEY_LENGTH ||
    salt.length < 16 ||
    hash.length !== keyLength
  ) {
    throw new Error("Password hash uses unsupported parameters.");
  }

  return { N, r, p, keyLength, salt, hash };
};

const hashPassword = async (password, salt = randomBytes(16)) => {
  assertPasswordInput(password);
  if (!Buffer.isBuffer(salt) || salt.length < 16) {
    throw new Error("Password salt must contain at least 16 bytes.");
  }
  const hash = await scrypt(password, salt, SCRYPT_KEY_LENGTH, {
    ...SCRYPT_PARAMS,
    maxmem: 64 * 1024 * 1024,
  });
  return [
    "scrypt",
    SCRYPT_PARAMS.N,
    SCRYPT_PARAMS.r,
    SCRYPT_PARAMS.p,
    SCRYPT_KEY_LENGTH,
    salt.toString("base64url"),
    hash.toString("base64url"),
  ].join(":");
};

const verifyPassword = async (password, encodedHash) => {
  if (typeof password !== "string" || password.length < 1 || password.length > MAX_PASSWORD_LENGTH) {
    return false;
  }
  const parsed = parsePasswordHash(encodedHash);
  const actual = await scrypt(password, parsed.salt, parsed.keyLength, {
    N: parsed.N,
    r: parsed.r,
    p: parsed.p,
    maxmem: 64 * 1024 * 1024,
  });
  return actual.length === parsed.hash.length && timingSafeEqual(actual, parsed.hash);
};

const parseUsers = (rawUsers) => {
  let parsed;
  try {
    parsed = JSON.parse(String(rawUsers || ""));
  } catch {
    throw new Error("AUTH_USERS_JSON must be valid JSON.");
  }
  if (!Array.isArray(parsed) || parsed.length < 1) {
    throw new Error("AUTH_USERS_JSON must contain at least one account.");
  }

  const seen = new Set();
  return parsed.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error("Each auth account must be an object.");
    }
    const username = typeof entry.username === "string" ? entry.username.trim() : "";
    const key = normalizeUsername(username);
    if (!key || username.length > MAX_USERNAME_LENGTH) {
      throw new Error("Each auth account must have a valid username.");
    }
    if (seen.has(key)) {
      throw new Error("AUTH_USERS_JSON contains duplicate usernames.");
    }
    seen.add(key);
    parsePasswordHash(entry.passwordHash);
    return Object.freeze({ username, key, passwordHash: entry.passwordHash, access: parseAccountAccess(entry.access) });
  });
};

const parseCookies = (headerValue) => {
  const cookies = new Map();
  String(headerValue || "")
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .forEach((entry) => {
      const separator = entry.indexOf("=");
      if (separator < 1) return;
      cookies.set(entry.slice(0, separator), entry.slice(separator + 1));
    });
  return cookies;
};

const serializeCookie = ({ value, maxAgeSeconds, secure }) => {
  const attributes = [
    `${COOKIE_NAME}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, Math.floor(maxAgeSeconds))}`,
  ];
  if (secure) attributes.push("Secure");
  return attributes.join("; ");
};

const createSessionVersion = ({ passwordHash, secret }) =>
  createHmac("sha256", secret)
    .update(`gantt-session-version\u0000${passwordHash}`)
    .digest("base64url");

const createSessionToken = ({ username, expiresAt, sessionVersion, secret }) => {
  const payload = Buffer.from(
    JSON.stringify({ sub: username, exp: expiresAt, ver: sessionVersion }),
    "utf8",
  ).toString("base64url");
  const signature = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${signature}`;
};

const readSessionToken = ({ token, secret, now }) => {
  const [payload, signature, extra] = String(token || "").split(".");
  if (!payload || !signature || extra) return null;
  const expected = createHmac("sha256", secret).update(payload).digest();
  let actual;
  try {
    actual = Buffer.from(signature, "base64url");
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      !parsed ||
      typeof parsed.sub !== "string" ||
      typeof parsed.exp !== "number" ||
      typeof parsed.ver !== "string" ||
      !Number.isSafeInteger(parsed.exp) ||
      parsed.exp <= now()
    ) {
      return null;
    }
    return { username: parsed.sub, expiresAt: parsed.exp, sessionVersion: parsed.ver };
  } catch {
    return null;
  }
};

const createAuthService = ({
  env = process.env,
  now = Date.now,
  sessionTtlSeconds = DEFAULT_SESSION_TTL_SECONDS,
  rateLimitAttempts = DEFAULT_RATE_LIMIT_ATTEMPTS,
  rateLimitWindowMs = DEFAULT_RATE_LIMIT_WINDOW_MS,
  rateLimitMaxEntries = DEFAULT_RATE_LIMIT_MAX_ENTRIES,
} = {}) => {
  const isProduction = env.NODE_ENV === "production";
  const explicitEnabled = parseBooleanFlag(env.AUTH_ENABLED, "AUTH_ENABLED");
  if (isProduction && explicitEnabled === false) {
    throw new Error("Authentication cannot be disabled in production.");
  }
  const enabled = isProduction || explicitEnabled === true;
  const secureCookie = isProduction;

  if (!enabled) {
    return {
      enabled: false,
      requireSession: (req, _res, next) => { req.auth = { username: null, access: FULL_ACCESS }; next(); },
      login: (_req, res) => res.json({ authenticated: true, authEnabled: false, username: null, access: FULL_ACCESS }),
      session: (_req, res) => res.json({ authenticated: true, authEnabled: false, username: null, access: FULL_ACCESS }),
      logout: (_req, res) => res.json({ authenticated: false, authEnabled: false }),
    };
  }

  const users = parseUsers(env.AUTH_USERS_JSON);
  const usersByKey = new Map(users.map((user) => [user.key, user]));
  const fallbackHash = users[0].passwordHash;
  const sessionSecret = String(env.AUTH_SESSION_SECRET || "");
  if (Buffer.byteLength(sessionSecret, "utf8") < 32) {
    throw new Error("AUTH_SESSION_SECRET must contain at least 32 bytes.");
  }
  if (!Number.isSafeInteger(sessionTtlSeconds) || sessionTtlSeconds < 60) {
    throw new Error("Session TTL must be at least 60 seconds.");
  }
  if (!Number.isSafeInteger(rateLimitAttempts) || rateLimitAttempts < 1) {
    throw new Error("Rate limit attempts must be a positive integer.");
  }
  if (!Number.isSafeInteger(rateLimitMaxEntries) || rateLimitMaxEntries < 1) {
    throw new Error("Rate limit entry cap must be a positive integer.");
  }

  const ipAttempts = new Map();
  const principalAttempts = new Map();
  const clearCookie = (res) => {
    res.setHeader("Set-Cookie", serializeCookie({ value: "", maxAgeSeconds: 0, secure: secureCookie }));
  };
  const readRequestSession = (req) => {
    const token = parseCookies(req.get("cookie")).get(COOKIE_NAME);
    const session = readSessionToken({ token, secret: sessionSecret, now });
    const user = session ? usersByKey.get(normalizeUsername(session.username)) : null;
    if (!session || !user) return null;
    const expectedVersion = createSessionVersion({ passwordHash: user.passwordHash, secret: sessionSecret });
    const actualVersion = Buffer.from(session.sessionVersion, "utf8");
    const expectedVersionBuffer = Buffer.from(expectedVersion, "utf8");
    if (
      actualVersion.length !== expectedVersionBuffer.length ||
      !timingSafeEqual(actualVersion, expectedVersionBuffer)
    ) {
      return null;
    }
    return session;
  };
  const getClientKey = (req) => req.ip || req.socket?.remoteAddress || "unknown";
  const getBlockedUntil = (attemptMap, key) => {
    const current = attemptMap.get(key);
    if (!current) return 0;
    if (current.windowEndsAt <= now()) {
      attemptMap.delete(key);
      return 0;
    }
    return current.blockedUntil > now() ? current.blockedUntil : 0;
  };
  const reserveAttempt = (attemptMap, key) => {
    const current = attemptMap.get(key);
    const currentWindowIsActive = current && current.windowEndsAt > now();
    const count = (currentWindowIsActive ? current.count : 0) + 1;
    const windowEndsAt = currentWindowIsActive ? current.windowEndsAt : now() + rateLimitWindowMs;
    const blockedUntil = count >= rateLimitAttempts ? windowEndsAt : 0;
    if (!attemptMap.has(key) && attemptMap.size >= rateLimitMaxEntries) {
      for (const [candidateKey, candidate] of attemptMap) {
        if (candidate.windowEndsAt <= now()) attemptMap.delete(candidateKey);
      }
      while (attemptMap.size >= rateLimitMaxEntries) {
        const oldestKey = attemptMap.keys().next().value;
        if (oldestKey === undefined) break;
        attemptMap.delete(oldestKey);
      }
    }
    attemptMap.delete(key);
    attemptMap.set(key, { count, blockedUntil, windowEndsAt });
    return count >= rateLimitAttempts ? blockedUntil : 0;
  };

  const login = (req, res, next) => {
    Promise.resolve().then(async () => {
      res.setHeader("Cache-Control", "no-store");
      const username = typeof req.body?.username === "string" ? req.body.username : "";
      const password = typeof req.body?.password === "string" ? req.body.password : "";
      const usernameKey = normalizeUsername(username);
      const clientKey = getClientKey(req);
      const principalKey = usernameKey || "<empty>";
      const blockedUntil = Math.max(
        getBlockedUntil(ipAttempts, clientKey),
        getBlockedUntil(principalAttempts, principalKey),
      );
      if (blockedUntil > 0) {
        res.setHeader("Retry-After", String(Math.max(1, Math.ceil((blockedUntil - now()) / 1000))));
        res.status(429).json({ error: "too_many_attempts" });
        return;
      }

      const reservedUntil = Math.max(
        reserveAttempt(ipAttempts, clientKey),
        reserveAttempt(principalAttempts, principalKey),
      );
      if (reservedUntil > 0) {
        res.setHeader("Retry-After", String(Math.max(1, Math.ceil((reservedUntil - now()) / 1000))));
        res.status(429).json({ error: "too_many_attempts" });
        return;
      }

      const user = usersByKey.get(usernameKey);
      const passwordMatches = await verifyPassword(password, user?.passwordHash || fallbackHash);
      if (!user || !passwordMatches) {
        res.status(401).json({ error: "invalid_credentials" });
        return;
      }

      ipAttempts.delete(clientKey);
      principalAttempts.delete(principalKey);
      const expiresAt = now() + sessionTtlSeconds * 1000;
      const sessionVersion = createSessionVersion({ passwordHash: user.passwordHash, secret: sessionSecret });
      const token = createSessionToken({
        username: user.username,
        expiresAt,
        sessionVersion,
        secret: sessionSecret,
      });
      res.setHeader("Set-Cookie", serializeCookie({ value: token, maxAgeSeconds: sessionTtlSeconds, secure: secureCookie }));
      res.json({ authenticated: true, authEnabled: true, username: user.username, access: user.access });
    }).catch(next);
  };

  const session = (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    const activeSession = readRequestSession(req);
    if (!activeSession) {
      clearCookie(res);
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const user = usersByKey.get(normalizeUsername(activeSession.username));
    res.json({ authenticated: true, authEnabled: true, username: activeSession.username, access: user.access });
  };

  const logout = (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    clearCookie(res);
    res.json({ authenticated: false, authEnabled: true });
  };

  const requireSession = (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const activeSession = readRequestSession(req);
    if (!activeSession) {
      clearCookie(res);
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const user = usersByKey.get(normalizeUsername(activeSession.username));
    req.auth = { username: activeSession.username, access: user.access };
    next();
  };

  return { enabled: true, login, session, logout, requireSession };
};

module.exports = {
  COOKIE_NAME,
  createAuthService,
  hashPassword,
  normalizeUsername,
  parsePasswordHash,
  verifyPassword,
};

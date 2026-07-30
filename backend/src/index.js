const express = require("express");
const cors = require("cors");
const zlib = require("zlib");
const stateRouter = require("./routes/state");
const snapshotsRouter = require("./routes/snapshots");
const scenariosRouter = require("./routes/scenarios");
const plansRouter = require("./routes/plans");
const periodPlansRouter = require("./routes/periodPlans");
const periodReplansRouter = require("./routes/periodReplans");
const pmPlansRouter = require("./routes/pmPlans");
const projectsRouter = require("./routes/projects");
const crossWorkloadRouter = require("./routes/crossWorkload");
const workspaceImportRouter = require("./routes/workspaceImport");
const { createTimeDoctorRouter } = require("./routes/timeDoctor");
const { initDb } = require("./db");
const { createAuthService } = require("./auth");
const { createTimeDoctorConnectionService } = require("./timeDoctorConnectionService");

const PORT = process.env.PORT || 4000;
const isProductionRuntime = process.env.NODE_ENV === "production";
const METHOD_OVERRIDE_HEADER = "x-http-method-override";
const METHOD_OVERRIDE_QUERY_PARAM = "_method";
const ALLOWED_METHOD_OVERRIDES = new Set(["PUT", "PATCH", "DELETE"]);
const MIN_COMPRESSIBLE_RESPONSE_BYTES = 1024;
const AUTH_JSON_LIMIT = "8kb";
const DATA_JSON_LIMIT = "64mb";
const SAFE_REQUEST_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
const COMPRESSIBLE_RESPONSE_TYPES = [
  "application/json",
  "application/javascript",
  "text/css",
  "text/html",
  "text/javascript",
  "text/plain",
];

const normalizeCorsOriginEntry = (value) => {
  const entry = String(value || "").trim();
  if (!entry) return [];
  if (entry === "*") return ["*"];
  const noTrailingSlash = entry.replace(/\/+$/, "");
  if (/^https?:\/\//i.test(noTrailingSlash)) {
    try {
      return [new URL(noTrailingSlash).origin];
    } catch {
      return [noTrailingSlash];
    }
  }
  // Support host-only values by expanding to both schemes.
  if (/^[^/:?#\s]+(?::\d+)?$/i.test(noTrailingSlash)) {
    return [`http://${noTrailingSlash}`, `https://${noTrailingSlash}`];
  }
  return [noTrailingSlash];
};

const parseCorsOrigins = (rawValue = process.env.FRONTEND_ORIGIN) => {
  const raw = String(rawValue || "").trim();
  if (!raw) return null;
  const normalized = raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .flatMap(normalizeCorsOriginEntry);
  return normalized.length > 0 ? [...new Set(normalized)] : null;
};

const resolveCorsOriginSetting = (
  authEnabled = false,
  rawValue = process.env.FRONTEND_ORIGIN,
) => {
  const origins = parseCorsOrigins(rawValue);
  if (!origins || origins.length === 0) {
    if (!authEnabled) return true;
    return (origin, callback) => callback(null, !origin);
  }
  if (origins.includes("*")) {
    if (!authEnabled) return true;
    return (origin, callback) => callback(null, !origin);
  }
  return (origin, callback) => {
    callback(null, !origin || origins.includes(origin));
  };
};

const createTrustedOriginGuard = ({ enabled, rawValue = process.env.FRONTEND_ORIGIN }) => {
  const origins = parseCorsOrigins(rawValue);
  const allowedOrigins = new Set((origins || []).filter((origin) => origin !== "*"));
  return (req, res, next) => {
    if (!enabled || SAFE_REQUEST_METHODS.has(req.method)) {
      next();
      return;
    }
    const requestOrigin = req.get("origin");
    if (!requestOrigin || allowedOrigins.has(requestOrigin)) {
      next();
      return;
    }
    res.status(403).json({ error: "origin_not_allowed" });
  };
};

const assertProductionCorsPolicy = () => {
  if (!isProductionRuntime) {
    return;
  }
  const origins = parseCorsOrigins();
  if (!origins || origins.length === 0) {
    throw new Error("FRONTEND_ORIGIN must be set in production.");
  }
  if (origins.includes("*")) {
    throw new Error("FRONTEND_ORIGIN cannot be '*' in production.");
  }
};

const normalizeOverrideMethod = (value) => {
  if (Array.isArray(value)) {
    return normalizeOverrideMethod(value[0]);
  }
  if (typeof value !== "string") {
    return null;
  }
  const normalized = value.trim().toUpperCase();
  return ALLOWED_METHOD_OVERRIDES.has(normalized) ? normalized : null;
};

const applyMethodOverride = (req, _res, next) => {
  if (req.method !== "POST") {
    next();
    return;
  }
  const headerOverride = normalizeOverrideMethod(req.get(METHOD_OVERRIDE_HEADER));
  const queryOverride = normalizeOverrideMethod(req.query?.[METHOD_OVERRIDE_QUERY_PARAM]);
  const override = headerOverride || queryOverride;
  if (override) {
    req.method = override;
  }
  next();
};

const appendVaryHeader = (currentValue, nextValue) => {
  const values = String(currentValue || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  if (values.some((value) => value.toLowerCase() === nextValue.toLowerCase())) {
    return values.join(", ");
  }
  return [...values, nextValue].join(", ");
};

const selectResponseEncoding = (acceptEncodingHeader) => {
  const header = String(acceptEncodingHeader || "").toLowerCase();
  if (/\bbr\b/.test(header)) return "br";
  if (/\bgzip\b/.test(header)) return "gzip";
  return null;
};

const isCompressibleResponse = (res, bodyLength) => {
  if (bodyLength < MIN_COMPRESSIBLE_RESPONSE_BYTES) return false;
  if (res.getHeader("Content-Encoding")) return false;
  if (res.statusCode < 200 || res.statusCode === 204 || res.statusCode === 304) return false;
  const contentType = String(res.getHeader("Content-Type") || "").toLowerCase();
  return COMPRESSIBLE_RESPONSE_TYPES.some((type) => contentType.includes(type));
};

const compressBody = (encoding, body, callback) => {
  if (encoding === "br") {
    zlib.brotliCompress(
      body,
      {
        params: {
          [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
        },
      },
      callback
    );
    return;
  }
  zlib.gzip(body, { level: 6 }, callback);
};

const compressApiResponses = (req, res, next) => {
  if (req.method === "HEAD") {
    next();
    return;
  }

  const encoding = selectResponseEncoding(req.headers["accept-encoding"]);
  if (!encoding) {
    next();
    return;
  }

  const chunks = [];
  const originalEnd = res.end.bind(res);

  res.write = (chunk, chunkEncoding, callback) => {
    const encodingOrCallback = typeof chunkEncoding === "function" ? undefined : chunkEncoding;
    const writeCallback = typeof chunkEncoding === "function" ? chunkEncoding : callback;
    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encodingOrCallback));
    }
    if (typeof writeCallback === "function") {
      process.nextTick(writeCallback);
    }
    return true;
  };

  res.end = (chunk, chunkEncoding, callback) => {
    const encodingOrCallback = typeof chunkEncoding === "function" ? undefined : chunkEncoding;
    const endCallback = typeof chunkEncoding === "function" ? chunkEncoding : callback;
    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, encodingOrCallback));
    }

    const body = Buffer.concat(chunks);
    if (!isCompressibleResponse(res, body.length)) {
      return originalEnd(body, endCallback);
    }

    compressBody(encoding, body, (error, compressedBody) => {
      if (error) {
        return originalEnd(body, endCallback);
      }
      res.setHeader("Content-Encoding", encoding);
      res.setHeader("Content-Length", compressedBody.length);
      res.setHeader("Vary", appendVaryHeader(res.getHeader("Vary"), "Accept-Encoding"));
      const etag = res.getHeader("ETag");
      if (etag && !String(etag).trim().startsWith("W/")) {
        res.removeHeader("ETag");
      }
      return originalEnd(compressedBody, endCallback);
    });
    return res;
  };

  next();
};

const createJsonParser = (limit) => {
  const parser = express.json({ limit });
  return (req, res, next) => {
    parser(req, res, (error) => {
      if (!error) {
        next();
        return;
      }
      res.status(error.type === "entity.too.large" ? 413 : 400).json({
        error: error.type === "entity.too.large" ? "request_too_large" : "invalid_json",
      });
    });
  };
};

const parseAuthJson = createJsonParser(AUTH_JSON_LIMIT);
const parseDataJson = createJsonParser(DATA_JSON_LIMIT);

const createApp = ({
  authService = createAuthService(),
  frontendOrigin = process.env.FRONTEND_ORIGIN,
  timeDoctorConnectionService = createTimeDoctorConnectionService(),
} = {}) => {
  const app = express();
  const trustedOriginGuard = createTrustedOriginGuard({
    enabled: authService.enabled,
    rawValue: frontendOrigin,
  });

  app.set("trust proxy", ["loopback", "linklocal", "uniquelocal"]);

  app.use(
    cors({
      origin: resolveCorsOriginSetting(authService.enabled, frontendOrigin),
      credentials: true,
    })
  );
  app.use(compressApiResponses);

  const mountPublicApi = (prefix) => {
    app.get(`${prefix}/health`, (_req, res) => {
      res.json({ ok: true });
    });
    app.post(`${prefix}/auth/login`, trustedOriginGuard, parseAuthJson, authService.login);
    app.get(`${prefix}/auth/session`, authService.session);
    app.post(`${prefix}/auth/logout`, trustedOriginGuard, authService.logout);
  };

  mountPublicApi("/api");
  mountPublicApi("/gant/api");

  const mountProtectedApi = (prefix) => {
    app.use(`${prefix}/workspace-import`, authService.requireSession, trustedOriginGuard, workspaceImportRouter);
    app.use(prefix, authService.requireSession, trustedOriginGuard, parseDataJson, applyMethodOverride);
    app.use(`${prefix}/state`, stateRouter);
    app.use(`${prefix}/saves`, snapshotsRouter);
    app.use(`${prefix}/scenarios`, scenariosRouter);
    app.use(`${prefix}/plans`, plansRouter);
    app.use(`${prefix}/period-plans`, periodPlansRouter);
    app.use(`${prefix}/period-replans`, periodReplansRouter);
    app.use(`${prefix}/pm-plans`, pmPlansRouter);
    app.use(`${prefix}/projects`, projectsRouter);
    app.use(`${prefix}/cross-workload`, crossWorkloadRouter);
    app.use(`${prefix}/time-doctor`, createTimeDoctorRouter({
      service: timeDoctorConnectionService,
      authEnabled: authService.enabled,
    }));
  };

  mountProtectedApi("/api");
  // Support deployment under /gant (nginx: location /gant/api -> backend)
  mountProtectedApi("/gant/api");

  return app;
};

const startServer = () => {
  assertProductionCorsPolicy();
  const migrationStatus = initDb();
  if (migrationStatus?.pending?.length > 0) {
    throw new Error(
      "Pending DB migrations detected. Run manual migration before startup."
    );
  }
  const app = createApp();
  return app.listen(PORT, () => {
     
    console.log(`Backend listening on http://localhost:${PORT}`);
  });
};

if (require.main === module) {
  startServer();
}

module.exports = {
  createApp,
  startServer,
  normalizeCorsOriginEntry,
  parseCorsOrigins,
  resolveCorsOriginSetting,
  selectResponseEncoding,
};

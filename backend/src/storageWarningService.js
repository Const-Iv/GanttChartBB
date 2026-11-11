const fs = require("fs");
const path = require("path");
const {
  DB_PATH,
  isStorageWarningEligible,
  claimStorageWarning,
  releaseStorageWarning,
  STORAGE_WARNING_DISPLAY_GRACE_MS,
  normalizeStorageWarningPrincipal,
} = require("./db");

const STORAGE_WARNING_THRESHOLD_BYTES = 10_000_000_000;
const WARNING_LOG_INTERVAL_MS = 5 * 60 * 1000;

const createStorageWarningService = ({
  databasePath = DB_PATH,
  statfs = fs.statfsSync,
  now = Date.now,
  isEligible = isStorageWarningEligible,
  claim = claimStorageWarning,
  release = releaseStorageWarning,
  logger = console,
} = {}) => {
  let lastWarningMs = null;
  const warnUnavailable = () => {
    const timestamp = Date.now();
    if (lastWarningMs === null || timestamp - lastWarningMs >= WARNING_LOG_INTERVAL_MS) {
      lastWarningMs = timestamp;
      logger.warn("Storage warning check unavailable (STORAGE_WARNING_UNAVAILABLE)");
    }
  };

  const measure = (username) => {
    const principal = normalizeStorageWarningPrincipal(username);
    const nowMs = now();
    if (!principal || !Number.isSafeInteger(nowMs) || nowMs < 0) throw new Error("Invalid warning context");
    const stats = statfs(path.dirname(databasePath));
    if (!Number.isFinite(stats.bavail) || stats.bavail < 0 || !Number.isFinite(stats.bsize) || stats.bsize <= 0) {
      throw new Error("Invalid storage measurement");
    }
    const freeBytes = stats.bavail * stats.bsize;
    if (!Number.isSafeInteger(freeBytes) || freeBytes < 0) throw new Error("Invalid storage measurement");
    return {
      nowMs,
      status: {
        principal,
        freeBytes,
        thresholdBytes: STORAGE_WARNING_THRESHOLD_BYTES,
        checkedAt: new Date(nowMs).toISOString(),
        low: freeBytes < STORAGE_WARNING_THRESHOLD_BYTES,
      },
    };
  };

  return {
    check(username) {
      try {
        const { nowMs, status } = measure(username);
        const eligible = isEligible(status.principal, nowMs);
        return { available: true, ...status, eligible: status.low && eligible };
      } catch {
        warnUnavailable();
        return { available: false, code: "STORAGE_WARNING_UNAVAILABLE" };
      }
    },
    claim(username) {
      try {
        const { nowMs, status } = measure(username);
        const { low, ...fields } = status;
        if (!low) return { show: false };
        const claimToken = claim(status.principal, nowMs);
        if (!claimToken) return { show: false };
        return { show: true, ...fields, claimToken, validForMs: STORAGE_WARNING_DISPLAY_GRACE_MS, code: "SERVER_DISK_LOW" };
      } catch {
        warnUnavailable();
        return { show: false, code: "STORAGE_WARNING_UNAVAILABLE" };
      }
    },
    release(username, claimToken) {
      try {
        return { released: release(normalizeStorageWarningPrincipal(username), claimToken) };
      } catch {
        warnUnavailable();
        return { released: false, code: "STORAGE_WARNING_UNAVAILABLE" };
      }
    },
  };
};

module.exports = { createStorageWarningService, STORAGE_WARNING_THRESHOLD_BYTES };

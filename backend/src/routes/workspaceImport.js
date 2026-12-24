const { captureError, markTransactionCommitted } = require("../diagnostics/http");
const crypto = require("crypto");
const express = require("express");
const {
  restoreProjectWorkspace,
  validateProjectWorkspacePayload,
} = require("../db");

const router = express.Router();
const WORKSPACE_IMPORT_LIMIT = "96mb";
const rawWorkspaceJson = express.raw({
  type: ["application/json", "application/octet-stream"],
  limit: WORKSPACE_IMPORT_LIMIT,
});

const parseWorkspaceBody = (body) => {
  if (!Buffer.isBuffer(body) || body.length === 0) {
    throw new Error("Workspace import body is empty.");
  }
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    throw new Error("Workspace import is not valid JSON.");
  }
};

router.post("/", rawWorkspaceJson, (req, res) => {
  try {
    const mode = String(req.headers["x-workspace-import-mode"] || "preflight").trim().toLowerCase();
    if (mode !== "preflight" && mode !== "apply") {
      res.status(400).json({ error: "Invalid workspace import mode." });
      return;
    }
    const sourceHash = crypto.createHash("sha256").update(req.body).digest("hex");
    const payload = parseWorkspaceBody(req.body);
    const manifest = validateProjectWorkspacePayload(payload);

    if (mode === "apply") {
      const expectedHash = String(req.headers["x-workspace-source-sha256"] || "").trim().toLowerCase();
      if (!/^[a-f0-9]{64}$/u.test(expectedHash) || expectedHash !== sourceHash) {
        res.status(409).json({ error: "Workspace source hash changed after preflight." });
        return;
      }
      restoreProjectWorkspace(payload, req.query.projectId, req.auth?.username);
      markTransactionCommitted();
    }

    res.json({
      ok: true,
      mode,
      sourceHash,
      sizeBytes: req.body.length,
      manifest,
    });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Workspace import failed.";
    const status = message === "Project is archived." ? 409 : 400;
    res.status(status).json({ error: message });
  }
});

router.use((error, req, res, next) => {
  if (error?.type === "entity.too.large") {
    res.status(413).json({ error: `Workspace import exceeds ${WORKSPACE_IMPORT_LIMIT}.` });
    return;
  }
  const isGzipDecodingError = String(req.headers["content-encoding"] || "").toLowerCase() === "gzip"
    && Number(error?.status || error?.statusCode) === 400
    && typeof error?.code === "string"
    && error.code.startsWith("Z_");
  if (isGzipDecodingError) {
    res.status(400).json({ error: "Workspace import body could not be decoded." });
    return;
  }
  if (error?.type === "encoding.unsupported") {
    res.status(415).json({ error: "Workspace import content encoding is not supported." });
    return;
  }
  next(error);
});

module.exports = router;

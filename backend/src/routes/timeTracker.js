const express = require("express");

const AUTH_REQUIRED_ERROR = {
  code: "integration_requires_auth",
  message: "Персональное подключение Time Tracker доступно только при включённой авторизации.",
};
const PUBLIC_ERROR_NAMES = new Set([
  "TimeTrackerApiError",
  "TimeTrackerConnectionError",
  "TimeTrackerCredentialError",
]);

const normalizeError = (error) => {
  const status = Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599
    ? error.status
    : 500;
  if (
    PUBLIC_ERROR_NAMES.has(error?.name) &&
    typeof error?.code === "string" &&
    typeof error?.message === "string"
  ) {
    // Provider credentials must not trigger GanttBB session/access handlers.
    return { status: status === 401 || status === 403 ? 409 : status, body: { error: { code: error.code, message: error.message } } };
  }
  return {
    status: 500,
    body: { error: { code: "time_tracker_internal_error", message: "Не удалось выполнить запрос Time Tracker." } },
  };
};

const createTimeTrackerRouter = ({ service, authEnabled }) => {
  const router = express.Router();

  router.use((req, res, next) => {
    if (!authEnabled || typeof req.auth?.username !== "string" || !req.auth.username.trim()) {
      res.status(503).json({ error: AUTH_REQUIRED_ERROR });
      return;
    }
    res.set("Cache-Control", "no-store");
    next();
  });

  const handle = (operation) => async (req, res) => {
    try {
      const result = await operation(req);
      res.json(result);
    } catch (error) {
      const normalized = normalizeError(error);
      res.status(normalized.status).json(normalized.body);
    }
  };

  router.get("/connection", handle((req) => service.getStatus(req.auth.username)));
  router.put("/connection", handle((req) => service.connect(req.auth.username, req.body)));
  router.delete("/connection", handle((req) => service.disconnect(req.auth.username)));
  router.get("/catalog", handle((req) => service.loadCatalog(req.auth.username)));
  router.post("/report", handle((req) => service.loadReport(req.auth.username, req.body)));

  return router;
};

module.exports = {
  createTimeTrackerRouter,
  normalizeError,
};

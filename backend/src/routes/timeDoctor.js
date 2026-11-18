const { captureError } = require("../diagnostics/http");
const express = require("express");

const AUTH_REQUIRED_ERROR = {
  code: "integration_requires_auth",
  message: "Персональное подключение Time Doctor доступно только при включённой авторизации.",
};
const PUBLIC_ERROR_NAMES = new Set([
  "TimeDoctorApiError",
  "TimeDoctorConnectionError",
  "TimeDoctorCredentialError",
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
    return { status, body: { error: { code: error.code, message: error.message } } };
  }
  return {
    status: 500,
    body: { error: { code: "time_doctor_internal_error", message: "Не удалось выполнить запрос Time Doctor." } },
  };
};

const createTimeDoctorRouter = ({ service, authEnabled }) => {
  const router = express.Router();

  router.use((req, res, next) => {
    if (!authEnabled || typeof req.auth?.username !== "string" || !req.auth.username.trim()) {
      res.status(503).json({ error: AUTH_REQUIRED_ERROR });
      return;
    }
    next();
  });

  const handle = (operation) => async (req, res) => {
    try {
      const result = await operation(req);
      res.json(result);
    } catch (error) {
    captureError(error);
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
  createTimeDoctorRouter,
  normalizeError,
};

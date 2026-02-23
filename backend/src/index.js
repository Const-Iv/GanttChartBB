const express = require("express");
const cors = require("cors");
const stateRouter = require("./routes/state");
const snapshotsRouter = require("./routes/snapshots");
const scenariosRouter = require("./routes/scenarios");
const plansRouter = require("./routes/plans");
const pastPeriodRouter = require("./routes/pastPeriod");
const projectsRouter = require("./routes/projects");
const { initDb } = require("./db");

const PORT = process.env.PORT || 4000;

const createApp = () => {
  const app = express();

  app.use(
    cors({
      origin: process.env.FRONTEND_ORIGIN || "*",
    })
  );
  app.use(express.json({ limit: "10mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.use("/api/state", stateRouter);
  app.use("/api/saves", snapshotsRouter);
  app.use("/api/scenarios", scenariosRouter);
  app.use("/api/plans", plansRouter);
  app.use("/api/past-period", pastPeriodRouter);
  app.use("/api/projects", projectsRouter);

  // Support deployment under /gant (nginx: location /gant/api -> backend)
  app.get("/gant/api/health", (_req, res) => {
    res.json({ ok: true });
  });
  app.use("/gant/api/state", stateRouter);
  app.use("/gant/api/saves", snapshotsRouter);
  app.use("/gant/api/scenarios", scenariosRouter);
  app.use("/gant/api/plans", plansRouter);
  app.use("/gant/api/past-period", pastPeriodRouter);
  app.use("/gant/api/projects", projectsRouter);

  return app;
};

const startServer = () => {
  initDb();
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
};

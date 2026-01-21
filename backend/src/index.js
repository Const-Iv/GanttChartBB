const express = require("express");
const cors = require("cors");
const stateRouter = require("./routes/state");
const snapshotsRouter = require("./routes/snapshots");
const { initDb } = require("./db");

const app = express();
const PORT = process.env.PORT || 4000;

initDb();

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

// Support deployment under /gant (nginx: location /gant/api -> backend)
app.get("/gant/api/health", (_req, res) => {
  res.json({ ok: true });
});
app.use("/gant/api/state", stateRouter);
app.use("/gant/api/saves", snapshotsRouter);

app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`Backend listening on http://localhost:${PORT}`);
});

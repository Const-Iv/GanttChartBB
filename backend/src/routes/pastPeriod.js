const express = require("express");
const fs = require("fs");
const path = require("path");

const router = express.Router();

const DATASET_DIR = path.resolve(__dirname, "..", "..", "Dataset");

const ANALYSIS_MD_FILENAME = "Анализ прогресса и бюджета BUSINESS BOOSTER 6.0 .md";
const TECH_WORKS_FILENAME = "ТЕХ. Список работ.csv";

const readUtf8 = (absolutePath) => {
  return fs.readFileSync(absolutePath, { encoding: "utf8" });
};

// GET /api/past-period
// Returns fixed, local dataset files (not user-provided) used for one-time historical import reconciliation.
router.get("/", (_req, res) => {
  try {
    const analysisPath = path.join(DATASET_DIR, ANALYSIS_MD_FILENAME);
    const techWorksPath = path.join(DATASET_DIR, TECH_WORKS_FILENAME);

    if (!fs.existsSync(analysisPath)) {
      res.status(404).json({
        error: `Dataset file not found: ${ANALYSIS_MD_FILENAME}`,
      });
      return;
    }
    if (!fs.existsSync(techWorksPath)) {
      res.status(404).json({
        error: `Dataset file not found: ${TECH_WORKS_FILENAME}`,
      });
      return;
    }

    const analysisMarkdown = readUtf8(analysisPath);
    const techWorksCsv = readUtf8(techWorksPath);

    res.json({
      analysisMarkdown,
      techWorksCsv,
      meta: {
        datasetDir: DATASET_DIR,
        analysisFile: ANALYSIS_MD_FILENAME,
        techWorksFile: TECH_WORKS_FILENAME,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message || "Failed to read past period dataset." });
  }
});

module.exports = router;


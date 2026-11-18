const { captureError, markTransactionCommitted } = require("../diagnostics/http");
const express = require("express");
const { createProject, listProjects, setProjectArchived, deleteProject } = require("../db");

const router = express.Router();

// GET /api/projects - list all projects
router.get("/", (req, res) => {
  const access = req.projectAccess;
  const allowedIds = new Set(access?.projects?.map((grant) => grant.projectId) ?? []);
  const items = listProjects().filter((item) => access?.kind === "full" || allowedIds.has(item.id));
  res.json({ items });
});

// POST /api/projects - create project placeholder
router.post("/", (req, res) => {
  try {
    const { id, name, startDate } = req.body || {};
    if (typeof id !== "string" || id.trim().length === 0) {
      res.status(400).json({ error: "Missing project id." });
      return;
    }
    const item = createProject(id.trim(), { name, startDate });
    res.status(201).json({ item });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to create project.";
    res.status(400).json({ error: message });
  }
});

// PATCH /api/projects/:id - archive/unarchive project
router.patch("/:id", (req, res) => {
  try {
    const { archived } = req.body || {};
    if (typeof archived !== "boolean") {
      res.status(400).json({ error: "Missing archived boolean." });
      return;
    }
    const item = setProjectArchived(req.params.id, archived);
    res.json({ item });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to update project.";
    res.status(400).json({ error: message });
  }
});

// DELETE /api/projects/:id - delete project and all its data
router.delete("/:id", (req, res) => {
  try {
    deleteProject(req.params.id);
    markTransactionCommitted();
    res.json({ success: true });
  } catch (error) {
    captureError(error);
    const message = error?.message || "Failed to delete project.";
    res.status(400).json({ error: message });
  }
});

module.exports = router;

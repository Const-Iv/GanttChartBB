const express = require("express");
const { listProjects, setProjectArchived, deleteProject } = require("../db");

const router = express.Router();

// GET /api/projects - list all projects
router.get("/", (_req, res) => {
  const items = listProjects();
  res.json({ items });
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
    const message = error?.message || "Failed to update project.";
    res.status(400).json({ error: message });
  }
});

// DELETE /api/projects/:id - delete project and all its data
router.delete("/:id", (req, res) => {
  try {
    deleteProject(req.params.id);
    res.json({ success: true });
  } catch (error) {
    const message = error?.message || "Failed to delete project.";
    res.status(400).json({ error: message });
  }
});

module.exports = router;


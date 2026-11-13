const HISTORY_COLUMNS = ["project_id", "id", "kind", "imported_at", "source_hash", "source_file_name", "preview_hours", "actual_hours", "preview_accrued_amount", "actual_accrued_amount", "preview_paid_amount", "actual_paid_amount", "applied_revision", "receipt_json", "receipt_summary_json"];
const ROLLBACK_COLUMNS = ["project_id", "import_id", "applied_revision", "schema_version", "manifest_json", "checksum", "size_bytes", "created_at"];
const INDEXES = {
  idx_project_import_history_latest: "CREATE INDEX idx_project_import_history_latest ON project_import_history(project_id, imported_at DESC, id DESC)",
  uq_project_import_history_applied_revision: "CREATE UNIQUE INDEX uq_project_import_history_applied_revision ON project_import_history(project_id, applied_revision) WHERE applied_revision IS NOT NULL",
  idx_project_import_history_server_order: "CREATE INDEX idx_project_import_history_server_order ON project_import_history(project_id, applied_revision DESC, imported_at DESC, id DESC)",
  idx_project_import_rollbacks_latest: "CREATE INDEX idx_project_import_rollbacks_latest ON project_import_rollbacks(project_id, applied_revision DESC)",
};
const fail = () => { throw new Error("Time Tracker history migration: unexpected schema or integrity failure."); };
const quote = value => `"${value.replaceAll('"', '""')}"`;
const normalized = sql => sql.replace(/\s+/g, " ").replace(/\s*([(),])\s*/g, "$1").trim().replace(/;$/, "").toLowerCase();

const applyTimeTrackerHistoryMigration = db => {
  if (!db.inTransaction || db.pragma("foreign_keys", { simple: true }) !== 1) fail();
  const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%'").all();
  for (const [table, columns] of [["project_import_history", HISTORY_COLUMNS], ["project_import_rollbacks", ROLLBACK_COLUMNS]]) {
    const info = db.prepare(`PRAGMA table_info(${quote(table)})`).all();
    if (JSON.stringify(info.map(item => item.name)) !== JSON.stringify(columns) || info.filter(item => item.pk).map(item => item.name).join(",") !== (table === "project_import_history" ? "project_id,id" : "project_id,import_id")) fail();
    const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${quote(table)})`).all().map(item => [item.table, item.from, item.to, item.on_delete, item.on_update].join(":")).sort();
    const expectedForeignKeys = table === "project_import_history" ? ["projects:project_id:id:CASCADE:NO ACTION"] : ["project_import_history:project_id:project_id:CASCADE:NO ACTION", "project_import_history:import_id:id:CASCADE:NO ACTION", "projects:project_id:id:CASCADE:NO ACTION"].sort();
    if (JSON.stringify(foreignKeys) !== JSON.stringify(expectedForeignKeys)) fail();
    const artifacts = db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE tbl_name=? AND type IN ('index','trigger')").all(table);
    for (const artifact of artifacts) {
      if (artifact.type !== "index") fail();
      if (artifact.sql === null && artifact.name.startsWith(`sqlite_autoindex_${table}_`)) {
        const columns = db.prepare(`PRAGMA index_info(${quote(artifact.name)})`).all().map(item => item.name).join(",");
        const allowed = table === "project_import_history" ? ["project_id,id"] : ["project_id,import_id", "project_id,applied_revision"];
        if (!allowed.includes(columns)) fail();
        continue;
      }
      if (!INDEXES[artifact.name] || normalized(artifact.sql) !== normalized(INDEXES[artifact.name])) fail();
    }
    if (Object.keys(INDEXES).some(name => name.includes(table === "project_import_history" ? "history" : "rollbacks") && !artifacts.some(item => item.name === name))) fail();
  }
  for (const { name } of tables) {
    for (const fk of db.prepare(`PRAGMA foreign_key_list(${quote(name)})`).all()) {
      if (fk.table === "project_import_rollbacks" || (fk.table === "project_import_history" && name !== "project_import_rollbacks")) fail();
    }
  }
  if (db.prepare("SELECT name FROM sqlite_schema WHERE name IN ('_tt_history_new','_tt_rollbacks_new')").all().length || db.pragma("foreign_key_check").length) fail();
  db.exec(`
    CREATE TABLE _tt_history_new (
      project_id TEXT NOT NULL, id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('time-doctor','time-tracker','payment-csv')),
      imported_at TEXT NOT NULL, source_hash TEXT, source_file_name TEXT,
      preview_hours REAL, actual_hours REAL, preview_accrued_amount REAL, actual_accrued_amount REAL,
      preview_paid_amount REAL, actual_paid_amount REAL, applied_revision INTEGER,
      receipt_json TEXT, receipt_summary_json TEXT,
      PRIMARY KEY(project_id,id),
      FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE,
      CHECK((preview_hours IS NULL)=(actual_hours IS NULL)),
      CHECK((preview_accrued_amount IS NULL)=(actual_accrued_amount IS NULL)),
      CHECK((preview_paid_amount IS NULL)=(actual_paid_amount IS NULL)),
      CHECK(((kind = 'time-doctor' OR kind = 'time-tracker') AND preview_hours IS NOT NULL AND preview_accrued_amount IS NOT NULL AND preview_paid_amount IS NULL)
        OR (kind = 'payment-csv' AND preview_hours IS NULL AND preview_accrued_amount IS NULL AND preview_paid_amount IS NOT NULL))
    );
    CREATE TABLE _tt_rollbacks_new (
      project_id TEXT NOT NULL, import_id TEXT NOT NULL, applied_revision INTEGER NOT NULL,
      schema_version INTEGER NOT NULL, manifest_json TEXT NOT NULL, checksum TEXT NOT NULL,
      size_bytes INTEGER NOT NULL CHECK(size_bytes>=0), created_at TEXT NOT NULL,
      PRIMARY KEY(project_id,import_id), UNIQUE(project_id,applied_revision),
      FOREIGN KEY(project_id,import_id) REFERENCES _tt_history_new(project_id,id) ON DELETE CASCADE,
      FOREIGN KEY(project_id) REFERENCES projects(id) ON DELETE CASCADE
    );
  `);
  for (const [oldTable, newTable, columns] of [["project_import_history", "_tt_history_new", HISTORY_COLUMNS], ["project_import_rollbacks", "_tt_rollbacks_new", ROLLBACK_COLUMNS]]) {
    const fields = columns.join(",");
    db.exec(`INSERT INTO ${newTable}(${fields}) SELECT ${fields} FROM ${oldTable}`);
    const equal = db.prepare(`SELECT NOT EXISTS(SELECT ${fields} FROM ${oldTable} EXCEPT SELECT ${fields} FROM ${newTable}) AND NOT EXISTS(SELECT ${fields} FROM ${newTable} EXCEPT SELECT ${fields} FROM ${oldTable}) AS ok`).get();
    if (!equal.ok || db.prepare(`SELECT count(*) AS n FROM ${oldTable}`).get().n !== db.prepare(`SELECT count(*) AS n FROM ${newTable}`).get().n) fail();
  }
  db.exec("DROP TABLE project_import_rollbacks; DROP TABLE project_import_history; ALTER TABLE _tt_history_new RENAME TO project_import_history; ALTER TABLE _tt_rollbacks_new RENAME TO project_import_rollbacks;");
  for (const sql of Object.values(INDEXES)) db.exec(sql);
  if (db.pragma("foreign_key_check").length) fail();
};

module.exports = { applyTimeTrackerHistoryMigration };

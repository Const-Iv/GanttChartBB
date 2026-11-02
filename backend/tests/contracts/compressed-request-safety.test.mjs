import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import zlib from "node:zlib";

test("backend survives trailing bytes after a compressed JSON request", { timeout: 15000 }, async (t) => {
  const fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), "gantt-compressed-request-"));
  const child = spawn(process.execPath, ["-e", `
    const { createApp } = require("./backend/src/index.js");
    const server = createApp().listen(0, "127.0.0.1", () => {
      process.send({ port: server.address().port });
    });
  `], {
    cwd: fileURLToPath(new URL("../../../", import.meta.url)),
    env: { PATH: process.env.PATH, NODE_ENV: "test", AUTH_ENABLED: "0",
      DB_PATH: path.join(fixtureRoot, "test.sqlite") },
    stdio: ["ignore", "ignore", "pipe", "ipc"],
  });
  let errors = "";
  child.stderr.on("data", (chunk) => { errors = (errors + chunk).slice(-8192); });
  t.after(async () => {
    if (child.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      await exited;
    }
    fs.rmSync(fixtureRoot, { recursive: true, force: true });
  });
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Isolated backend did not start")), 5000);
    child.once("message", (message) => { clearTimeout(timer); resolve(message.port); });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Backend exited ${code}: ${errors}`)); });
  });
  const baseUrl = `http://127.0.0.1:${port}`;
  const valid = zlib.gzipSync(Buffer.from(JSON.stringify({ username: "fixture-user", password: "fixture-only" })));
  const normal = await fetch(`${baseUrl}/api/auth/login`, {
    method: "POST", headers: { "Content-Type": "application/json", "Content-Encoding": "gzip" }, body: valid,
  });
  assert.equal(normal.status, 200);
  await normal.arrayBuffer();

  // Keep the crash inside this isolated child, never the contract runner or an owner preview.
  const malformed = Buffer.concat([valid, Buffer.from([0]), Buffer.alloc(100 * 1024, 0x58)]);
  const status = await new Promise((resolve, reject) => {
    const request = http.request(`${baseUrl}/api/auth/login`, {
      method: "POST", agent: false,
      headers: { "Content-Type": "application/json", "Content-Encoding": "gzip", "Content-Length": malformed.length },
    }, (response) => {
      response.resume();
      response.once("error", reject);
      response.once("end", () => resolve(response.statusCode));
    });
    request.once("error", reject);
    request.setTimeout(5000, () => request.destroy(new Error("Compressed request timed out")));
    request.end(malformed);
  });
  assert.equal(status, 200);
  await delay(200);
  assert.equal(child.exitCode, null, `Malformed compressed JSON crashed the backend: ${errors}`);
  assert.equal((await fetch(`${baseUrl}/api/health`)).status, 200);
});

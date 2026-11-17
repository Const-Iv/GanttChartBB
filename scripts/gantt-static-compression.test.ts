import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const config = readFileSync(
  path.resolve(process.cwd(), "deploy/nginx/gantt-static.conf"),
  "utf8",
).replace(/^\s*#.*$/gm, "").trim();

describe("GanttBB public static compression", () => {
  it("has one static-only location without API, SPA fallback or cache overrides", () => {
    const location = config.match(/^location \^~ \/gant\/_next\/static\/ \{([^{}]*)\}$/);

    expect(location).not.toBeNull();
    const directives = location![1].split(";").map((line) => line.trim()).filter(Boolean);
    expect(directives.map((line) => line.split(/\s+/)[0]).sort()).toEqual([
      "alias", "gzip", "gzip_comp_level", "gzip_min_length", "gzip_types", "gzip_vary",
    ]);
    expect(directives).toContain("alias /srv/gant/frontend/_next/static/");
    expect(config).not.toMatch(/proxy_|try_files|error_page|expires|add_header|include/);
  });

  it("compresses the explicit JS/CSS types with bounded settings and negotiation", () => {
    const types = config.match(/\bgzip_types\s+([^;]+);/);

    expect(types?.[1].trim().split(/\s+/).sort()).toEqual([
      "application/javascript", "text/css", "text/javascript",
    ]);
    expect(config).toMatch(/\bgzip\s+on;/);
    expect(config).toMatch(/\bgzip_comp_level\s+6;/);
    expect(config).toMatch(/\bgzip_min_length\s+1024;/);
    expect(config).toMatch(/\bgzip_vary\s+on;/);
  });
});

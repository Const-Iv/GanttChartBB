import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { ESLint, Linter } from "eslint";
import { describe, expect, it } from "vitest";

type Matcher = {
  (value: string, pattern: string, options?: Record<string, unknown>): boolean;
  minimatch: Matcher;
  Minimatch: new (pattern: string, options?: Record<string, unknown>) => { match: (value: string, partial?: boolean) => boolean };
  makeRe: (pattern: string, options?: Record<string, unknown>) => { test: (value: string) => boolean };
  filter: (pattern: string) => (value: string) => boolean;
  defaults: (options: Record<string, unknown>) => Matcher;
};

const load = createRequire(import.meta.url);
const legacy = load("minimatch") as Matcher;
const modernLoad = createRequire(load.resolve("@typescript-eslint/typescript-estree/package.json"));

describe("patched minimatch compatibility", () => {
  it("resolves the patched upstream engine in both consumer branches", () => {
    const legacyLoad = createRequire(load.resolve("minimatch/package.json"));
    expect(legacyLoad("minimatch-safe/package.json").version).toBe("11.0.1");
    expect(modernLoad("minimatch/package.json").version).toBe("11.0.1");
    const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
    const engines = Object.entries(lock.packages).filter(([key, entry]) =>
      /node_modules\/minimatch(?:-safe)?$/u.test(key) || (entry as { name?: string }).name === "minimatch",
    ) as [string, { version: string; resolved: string }][];
    expect(engines.length).toBeGreaterThan(0);
    for (const [key, entry] of engines) {
      if (key === "node_modules/minimatch") {
        expect(entry.resolved).toBe("file:vendor/minimatch-compat");
      } else {
        expect(entry.version).toBe("11.0.1");
        expect(entry.resolved).toBe("https://registry.npmjs.org/minimatch/-/minimatch-11.0.1.tgz");
      }
    }
  });

  it.each([
    ["src/app/page.tsx", "src/**/*.{ts,tsx}", {}, true],
    ["src/app/page.js", "src/**/*.ts", {}, false],
    ["src/.private.ts", "src/**/*.ts", {}, false],
    ["src/.private.ts", "src/**/*.ts", { dot: true }, true],
    ["src/index.ts", "!**/*.js", {}, true],
    ["src/index.ts", "*.ts", { matchBase: true }, true],
    ["src/INDEX.TS", "**/*.ts", { nocase: true }, true],
    ["src/foo.test.ts", "**/!(*.test).ts", {}, false],
    ["src/a.js", "!**/*.js", { flipNegate: true }, true],
    ["#internal/api", "#internal/**", { nocomment: true }, true],
    ["a*", String.raw`a\*`, { platform: "win32", allowWindowsEscape: true }, true],
  ] as const)("preserves matching %s against %s", (value, pattern, options, expected) => {
    expect(legacy(value, pattern, options)).toBe(expected);
    expect(new legacy.Minimatch(pattern, options).match(value)).toBe(expected);
    expect(modernLoad("minimatch").minimatch(value, pattern, options)).toBe(expected);
  });

  it("preserves callable helpers without returning a vulnerable regex engine", () => {
    expect(legacy.minimatch).toBe(legacy);
    expect(["a.ts", "b.js"].filter(legacy.filter("*.ts"))).toEqual(["a.ts"]);
    expect(legacy.defaults({ dot: true })(".a.ts", "*.ts")).toBe(true);
    expect(legacy.makeRe("**/internal/**").test("pkg/internal/value")).toBe(true);
    expect(legacy.makeRe("**/internal/**").test("pkg/public/value")).toBe(false);
    expect(new legacy.Minimatch("src/**").match("src", true)).toBe(true);
  });

  it("runs the actual import boundary rule with allow and forbid patterns", () => {
    const linter = new Linter();
    const plugin = load("eslint-plugin-import");
    const config = (options: object): Linter.Config => ({
      plugins: { import: plugin },
      rules: { "import/no-internal-modules": ["error", options] },
    });
    const forbidden = linter.verify('import x from "pkg/internal/value";', config({ forbid: ["**/internal/**"] }));
    expect(forbidden.map((message) => message.ruleId)).toEqual(["import/no-internal-modules"]);
    expect(linter.verify('import x from "pkg/allowed/value";', config({ allow: ["**/allowed/**"] }))).toEqual([]);
  });

  it("fails closed for new or changed unaudited facade consumers", () => {
    const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
    const audited: Record<string, string> = {
      "eslint": "9.39.2", "@eslint/config-array": "0.21.1", "@eslint/eslintrc": "3.3.3",
      "eslint-plugin-import": "2.32.0", "eslint-plugin-jsx-a11y": "6.10.2", "eslint-plugin-react": "7.37.5",
    };
    const declaresMinimatch = (entry: Record<string, { minimatch?: string } | undefined>) =>
      ["dependencies", "optionalDependencies", "peerDependencies"].some((kind) => Boolean(entry[kind]?.minimatch));
    for (const kind of ["dependencies", "optionalDependencies", "peerDependencies"]) {
      expect(declaresMinimatch({ [kind]: { minimatch: "*" } })).toBe(true);
    }
    expect(declaresMinimatch({ devDependencies: { minimatch: "*" } })).toBe(false);
    const consumers = Object.entries(lock.packages).filter(([, entry]) =>
      declaresMinimatch(entry as Record<string, { minimatch?: string } | undefined>),
    );
    expect(consumers.map(([key]) => key).sort()).toEqual([
      ...Object.keys(audited).map((name) => `node_modules/${name}`),
      "node_modules/@typescript-eslint/typescript-estree",
    ].sort());
    for (const [consumer, version] of Object.entries(audited)) {
      expect(lock.packages[`node_modules/${consumer}`].version).toBe(version);
      const consumerLoad = createRequire(load.resolve(consumer));
      expect(consumerLoad("minimatch")).toBe(legacy);
    }
  });

  it("keeps actual ESLint file enumeration, ignores and rule execution working", async () => {
    const checker = new ESLint({ overrideConfig: { rules: { "no-debugger": "error" } } });
    const files = await checker.lintFiles(["scripts/minimatch-compat.test.ts"]);
    expect(files).toHaveLength(1);
    expect(files[0].errorCount).toBe(0);
    for (const file of [".next/security-oracle.js", "tmp/security-oracle.js", ".claude/worktrees/security-oracle/src/page.tsx"]) {
      expect(await checker.isPathIgnored(file)).toBe(true);
    }
    const messages = await checker.lintText("debugger;", { filePath: "src/security-oracle.js" });
    expect(messages[0].messages.map((message) => message.ruleId)).toContain("no-debugger");
  });
});

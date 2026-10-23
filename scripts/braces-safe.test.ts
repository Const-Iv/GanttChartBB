import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

type BraceNode = { type: string; value?: string; nodes?: BraceNode[]; parent?: BraceNode };
type BraceOptions = { expand?: boolean; nodupes?: boolean; noempty?: boolean; keepEscaping?: boolean; rangeLimit?: number };
type Braces = {
  (input: string | string[], options?: BraceOptions): string[];
  parse: (input: string) => BraceNode;
  create: (input: string, options?: BraceOptions) => string | string[];
  compile: (input: string | BraceNode, options?: BraceOptions) => string;
  expand: (input: string | BraceNode, options?: BraceOptions) => string[];
  stringify: (input: string | BraceNode, options?: BraceOptions) => string;
};
const requireFromHere = createRequire(import.meta.url);
const braces = requireFromHere("braces") as Braces;
const deepPattern = "{".repeat(300) + "a,b" + "}".repeat(300);
const safetyError = /braces:.*(?:depth|node|cycle)/i;

describe("guarded braces compatibility and bounded AST processing", () => {
  it.each([
    ["src/{a,b}.ts", ["src/a.ts", "src/b.ts"], "src/(a|b).ts"],
    ["{1..3}", ["1", "2", "3"], "([1-3])"],
    ["{03..01}", ["03", "02", "01"], "(0[1-3])"],
    ["{a,{b,c}}", ["a", "b", "c"], "(a|(b|c))"],
    ["foo{bar", ["foo{bar"], "foo{bar"],
    ["foo}bar", ["foo}bar"], "foo}bar"],
    ["\\{a,b\\}", ["{a,b}"], "{a,b}"],
    ["[{}]/{a,b}", ["[{}]/a", "[{}]/b"], "[{}]/(a|b)"],
    ["(a|b)/{c,d}", ["(a|b)/c", "(a|b)/d"], "(a|b)/(c|d)"],
  ])("preserves upstream expansion and compilation for %s", (pattern, expanded, compiled) => {
    expect(braces.expand(pattern as string)).toEqual(expanded);
    expect(braces.compile(pattern as string)).toBe(compiled);
    expect(braces.stringify(braces.parse(pattern as string))).toBe(pattern === "\\{a,b\\}" ? "{a,b}" : pattern);
  });

  it("keeps arrays, public create, options and normal range guards", () => {
    expect(braces(["a{1,2}", "b{1,2}"])).toEqual(["a(1|2)", "b(1|2)"]);
    expect(braces.create("a{1,2}", { expand: true })).toEqual(["a1", "a2"]);
    expect(braces(["{a,a,,b}", "a"], { expand: true, nodupes: true, noempty: true })).toEqual(["a", "b"]);
    expect(() => braces.expand("{1..20}", { rangeLimit: 10 })).toThrow(/range limit/);
    expect(braces.stringify(braces.parse("prefix/{a,b}/suffix").nodes![2])).toBe("{a,b}");
    expect(braces.expand("\\{a,b\\}", { keepEscaping: true })).toEqual(["\\{a,b\\}"]);
    expect(braces.compile('"' + deepPattern + '"')).toBe(deepPattern);
  });

  it.each(["parse", "compile", "expand", "stringify", "create"] as const)(
    "rejects deep strings before recursive %s traversal", method => {
      expect(() => braces[method](deepPattern)).toThrow(safetyError);
      expect(() => braces[method](deepPattern)).toThrowError(expect.objectContaining({ code: "ERR_BRACES_AST_DEPTH" }));
    },
  );

  it("rejects deep patterns through the main function and unbalanced parser cleanup", () => {
    expect(() => braces(deepPattern)).toThrow(safetyError);
    expect(() => braces("{".repeat(300) + "a")).toThrow(safetyError);
    expect(() => braces("(".repeat(300) + "a")).toThrow(safetyError);
  });

  it.each(["compile", "expand", "stringify"] as const)("bounds %s for caller-provided ASTs", method => {
    const cyclic: BraceNode = { type: "root", nodes: [] };
    cyclic.nodes!.push(cyclic);
    expect(() => braces[method](cyclic)).toThrow(safetyError);
    expect(() => braces[method](cyclic)).toThrowError(expect.objectContaining({ code: "ERR_BRACES_AST_CYCLE" }));
    const broad: BraceNode = { type: "root", nodes: Array.from({ length: 65537 }, () => ({ type: "text", value: "a" })) };
    expect(() => braces[method](broad)).toThrow(safetyError);
    expect(() => braces[method](broad)).toThrowError(expect.objectContaining({ code: "ERR_BRACES_AST_NODES" }));
    let deep: BraceNode = { type: "text", value: "a" };
    for (let index = 0; index < 300; index++) deep = { type: "root", nodes: [deep] };
    expect(() => braces[method](deep)).toThrow(safetyError);
    let shared: BraceNode = { type: "text", value: "a" };
    for (let index = 0; index < 17; index++) shared = { type: "root", nodes: [shared, shared] };
    expect(() => braces[method](shared)).toThrowError(expect.objectContaining({ code: "ERR_BRACES_AST_NODES" }));
  });

  it("bounds expand parent-link cycles instead of hanging", () => {
    const script = `const braces = require(${JSON.stringify(requireFromHere.resolve("braces"))});
      const parent = { type: 'paren', queue: [] }; parent.parent = parent;
      const ast = { type: 'root', nodes: [{ type: 'paren', nodes: [], parent }] };
      try { braces.expand(ast); process.exit(2); }
      catch (error) { if (!/braces:.*cycle/i.test(error.message)) throw error; }`;
    const result = spawnSync(process.execPath, ["-e", script], { encoding: "utf8", timeout: 2000 });
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
  });

  it.each(["compile", "expand", "stringify"] as const)("rejects non-string node values before %s traversal", method => {
    let nested: unknown = "a";
    for (let index = 0; index < 5000; index++) nested = [nested];
    const malformed = { type: "root", nodes: [{ type: "text", value: nested }] };
    expect(() => braces[method](malformed as BraceNode)).toThrowError(
      new TypeError("braces: AST node value must be a string"),
    );
    for (const value of [0, false, null, {}]) {
      expect(() => braces[method]({ type: "text", value } as unknown as BraceNode)).toThrow(TypeError);
    }
  });

  it("preserves micromatch brace expansion and fast-glob pattern generation", () => {
    const micromatch = requireFromHere("micromatch") as { braceExpand: (input: string) => string[] };
    const fastGlob = requireFromHere("fast-glob") as { generateTasks: (input: string) => Array<{ positive: string[] }> };
    expect(micromatch.braceExpand("src/{a,b}.ts")).toEqual(["src/a.ts", "src/b.ts"]);
    expect(() => micromatch.braceExpand(deepPattern)).toThrow(safetyError);
    const tasks = fastGlob.generateTasks("src/{a,b}.ts");
    expect(tasks.flatMap(task => task.positive).sort()).toEqual(["src/a.ts", "src/b.ts"]);
    expect(() => fastGlob.generateTasks(deepPattern)).toThrow(safetyError);
  });
});

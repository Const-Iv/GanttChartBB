import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
const read = (file: string) => readFileSync(path.resolve(process.cwd(), "src/app/_components/ui", file), "utf8");
describe("shared UI primitives", () => {
  it("keeps header before one main landmark", () => { const source = read("AppShell.tsx"); expect(source.indexOf("{header}")).toBeLessThan(source.indexOf("<main")); expect(source.match(/<main/g)).toHaveLength(1); });
  it("separates selection from primary action", () => { const source = read("Button.tsx"); expect(source).toContain('primary: "bg-brand-black text-white'); expect(source).toContain('selected: "border border-brand-yellow bg-brand-yellow'); });
  it("provides status, reason and one action slot", () => { const source = read("StateBlock.tsx"); expect(source).toContain('tone === "danger" ? "assertive" : "polite"'); expect(source).toContain("{reason ?"); expect(source).toContain("{action ?"); });
});

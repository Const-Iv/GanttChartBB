import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("StaleProjectDataBanner", () => {
  it("explains both recovery actions without implying a server write", () => {
    const source = readFileSync(
      path.resolve(process.cwd(), "src/app/_components/StaleProjectDataBanner.tsx"),
      "utf8"
    );

    expect(source).toContain("Данные устарели");
    expect(source).toContain("Скачать локальную копию");
    expect(source).toContain("Загрузить актуальную версию");
    expect(source).toContain("Сервер и конфликт не изменяются");
    expect(source).toContain("Локальные несохранённые изменения будут отброшены");
    expect(source).toContain('role="alert"');
    expect(source).toContain('data-testid="stale-project-data-banner"');
    expect(source).toContain("focus-visible:ring-2");
    expect(source).not.toContain("UTC+3");
  });
});

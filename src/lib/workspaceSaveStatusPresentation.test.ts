import { describe, expect, it } from "vitest";

import {
  resolveWorkspaceSaveStatusPresentation,
  type WorkspaceSaveStatus,
} from "@/lib/workspaceSaveStatusPresentation";

describe("workspace save status presentation", () => {
  it.each<[WorkspaceSaveStatus, string, string]>([
    ["saved", "Сохранено", "neutral"],
    ["dirty", "Изменения", "warning"],
    ["saving", "Сохраняем…", "neutral"],
    ["error", "Не сохранено", "danger"],
    ["conflict", "Конфликт", "danger"],
  ])("maps %s to an independent visible save segment", (status, label, tone) => {
    expect(resolveWorkspaceSaveStatusPresentation(status)).toMatchObject({ label, tone });
  });

  it("keeps retry and busy behavior exclusive to their actual states", () => {
    expect(resolveWorkspaceSaveStatusPresentation("saving")).toMatchObject({
      busy: true,
      retryable: false,
    });
    expect(resolveWorkspaceSaveStatusPresentation("error")).toMatchObject({
      busy: false,
      retryable: true,
    });
    expect(resolveWorkspaceSaveStatusPresentation("conflict")).toMatchObject({
      busy: false,
      retryable: false,
    });
  });
});

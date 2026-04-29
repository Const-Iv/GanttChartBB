import { describe, expect, it } from "vitest";

import { canPersistProjectWorkspace } from "@/lib/projectWorkspacePersistence";

describe("canPersistProjectWorkspace", () => {
  it("allows persistence after the workspace was loaded or intentionally initialized", () => {
    expect(
      canPersistProjectWorkspace({
        isStateReady: true,
        isProjectArchived: false,
        canPersistWorkspace: true,
      })
    ).toBe(true);
  });

  it("blocks persistence when an existing project route became ready without proven data", () => {
    expect(
      canPersistProjectWorkspace({
        isStateReady: true,
        isProjectArchived: false,
        canPersistWorkspace: false,
      })
    ).toBe(false);
  });

  it("blocks persistence while loading and for archived projects", () => {
    expect(
      canPersistProjectWorkspace({
        isStateReady: false,
        isProjectArchived: false,
        canPersistWorkspace: true,
      })
    ).toBe(false);

    expect(
      canPersistProjectWorkspace({
        isStateReady: true,
        isProjectArchived: true,
        canPersistWorkspace: true,
      })
    ).toBe(false);
  });
});

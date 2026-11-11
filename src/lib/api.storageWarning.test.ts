import { afterEach, describe, expect, it, vi } from "vitest";
import { claimStorageWarning, getStorageWarningStatus, releaseStorageWarning } from "./api";
const measurement = { principal: "viewer", freeBytes: 8_750_000_000, thresholdBytes: 10_000_000_000, checkedAt: "2026-11-11T07:00:00.000Z" };
const claim = { ...measurement, show: true, code: "SERVER_DISK_LOW", claimToken: "11111111-1111-4111-8111-111111111111", validForMs: 30_000 };
const respond = (value: unknown, status = 200) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(value), { status })));
afterEach(() => vi.unstubAllGlobals());
describe("storage warning API", () => {
  it("uses authenticated uncached status and claims for the expected principal", async () => {
    respond({ ...measurement, available: true, low: true, eligible: true });
    expect(await getStorageWarningStatus()).toMatchObject({ low: true, eligible: true });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/api/system/storage-warning"), expect.objectContaining({ credentials: "include", cache: "no-store" }));
    respond(claim);
    expect(await claimStorageWarning("viewer")).toMatchObject({ show: true });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/claim"), expect.objectContaining({ method: "POST", body: '{"principal":"viewer"}', credentials: "include" }));
    respond({ released: true }); await releaseStorageWarning("viewer", claim.claimToken);
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("/release"), expect.objectContaining({ method: "POST", keepalive: true, body: JSON.stringify({ principal: "viewer", claimToken: claim.claimToken }) }));
  });
  it("fails closed on unavailable, invalid or different-account data", async () => {
    respond({ available: false }); expect(await getStorageWarningStatus()).toBeNull();
    respond({ show: false }); expect(await claimStorageWarning("viewer")).toBeNull();
    for (const body of [{ ...claim, principal: "other" }, { ...claim, freeBytes: 10_000_000_000 }, { ...claim, claimToken: "bad" }, { ...claim, validForMs: 31_000 }]) {
      respond(body); await expect(claimStorageWarning("viewer")).rejects.toThrow();
    }
    respond({ ...measurement, available: true, low: false, eligible: true }); await expect(getStorageWarningStatus()).rejects.toThrow();
    respond({ error: "unavailable" }, 503); await expect(getStorageWarningStatus()).rejects.toThrow();
  });
});

export const STORAGE_WARNING_THRESHOLD_BYTES = 10_000_000_000;
export const STORAGE_WARNING_POLL_MS = 5 * 60_000;
export const STORAGE_WARNING_FRESH_MS = 30_000;

export type StorageMeasurement = {
  principal: string;
  freeBytes: number;
  thresholdBytes: number;
  checkedAt: string;
};
export type StorageWarningStatus = StorageMeasurement & { available: true; low: boolean; eligible: boolean };
export type StorageWarningClaim = StorageMeasurement & { show: true; code: "SERVER_DISK_LOW"; claimToken: string; validForMs: number };

export function parseStorageMeasurement(value: unknown): StorageMeasurement | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  if (typeof p.principal !== "string" || !p.principal.trim() || p.principal !== p.principal.trim().toLowerCase()
    || typeof p.freeBytes !== "number" || !Number.isSafeInteger(p.freeBytes) || p.freeBytes < 0
    || p.thresholdBytes !== STORAGE_WARNING_THRESHOLD_BYTES
    || typeof p.checkedAt !== "string" || !Number.isFinite(Date.parse(p.checkedAt))) return null;
  return { principal: p.principal, freeBytes: p.freeBytes, thresholdBytes: p.thresholdBytes, checkedAt: p.checkedAt };
}

export function formatStorageFreeGb(bytes: number): string {
  // Floor rather than round: a value below the threshold must never read as 10 GB.
  return new Intl.NumberFormat("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Math.floor(bytes / 10_000_000) / 100);
}

export function buildStorageDeveloperMessage(measurement: StorageMeasurement, pageUrl: string, basePath: string, timeZone: string): string {
  const address = `${new URL(pageUrl).origin}${basePath}/`;
  const checkedAt = new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "long", timeZone }).format(new Date(measurement.checkedAt));
  return [
    "GanttBB: на сервере мало места.",
    `Свободно: ${formatStorageFreeGb(measurement.freeBytes)} ГБ. Безопасный запас: 10 ГБ.`,
    `Проверено: ${checkedAt} (${timeZone}).`,
    `Адрес приложения: ${address}`,
    "Код: SERVER_DISK_LOW.",
    "Проверьте свободное место, выполнение автоматической очистки и резервного копирования. Нужно освободить место до уровня не ниже 10 ГБ.",
  ].join("\n");
}

export type DiagnosticEvent = {
  schema: number; event: string; source: "client" | "server"; level: "info" | "warn" | "error"; outcome: string;
  time?: string; receivedAt?: string; lastTime?: string; requestId?: string; operationId?: string; sessionId?: string;
  projectKey?: string; changeKey?: string; actorKey?: string; sequence?: number; status?: number; durationMs?: number;
  attempt?: number; baseProjectRevision?: number; baseViewRevision?: number; projectRevision?: number; viewRevision?: number;
  appliedCount?: number; skippedCount?: number; dropped?: number; queued?: number; repeatCount?: number; readCount?: number;
  clientRelease?: string; serverRelease?: string; method?: string; transportMethod?: string; route?: string; code?: string;
  direction?: string; phase?: string; scope?: string; confirmation?: string; actionIds?: string[]; counts?: Record<string, number>; positions?: string[];
};
export function sanitizeEvent(input: unknown): DiagnosticEvent | null;
export function safeCode(value: unknown): string;
export function safeUuid(value: unknown): string | undefined;
export function decodeRouteId(value: unknown): string | undefined;
export function safeRoute(value: unknown): string;
export function safeRelease(value: unknown): string;
export function summarizeChanges(value: unknown): Record<string, number>;
export const ENTITY_KEYS: string[];

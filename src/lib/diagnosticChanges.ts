import type { DiagnosticEvent } from "../../backend/src/diagnostics/schema";
import { sanitizeEvent } from "../../backend/src/diagnostics/schema";

export type ChangeSample = { id: string; before?: string; after?: string };
const fieldActions: Record<string, string> = {
  dependencies: "depend", segments: "segment", startDate: "reschedule", duration: "reschedule",
  parentId: "reparent", groupId: "reparent", order: "reorder", status: "status", name: "rename",
  assignedResources: "assign", activeTab: "navigate", tableSorts: "sort", tableFilters: "filter",
};
// Only fixed field labels leave this function. Reordering a list is distinct from replacing its members.
const childCollections: Record<string, { id: string; prefix: string; fields: Record<string, string> }> = {
  dependencies: { id: "predecessorId", prefix: "dependency", fields: { type: "Type", lag: "Lag" } },
  segments: { id: "id", prefix: "segment", fields: { startDate: "Start", duration: "Duration", status: "Status",
    loadHours: "Hours", remainingHours: "Hours", unitCount: "Units" } },
  exceptions: { id: "id", prefix: "exception", fields: { startDate: "Start", endDate: "End", type: "Type" } },
  tasks: { id: "id", prefix: "templateTask", fields: { title: "Title", taskTypeId: "Type" } },
};

function describeChildren(field: string, oldRows: unknown, newRows: unknown, labels: Set<string>) {
  const { id, prefix, fields } = childCollections[field];
  const previous = Array.isArray(oldRows) ? oldRows : [];
  const current = Array.isArray(newRows) ? newRows : [];
  if (previous.length + current.length > 512) return false;
  const byId = new Map(previous.map(row => [row?.[id], row]));
  for (const row of current) {
    const before = byId.get(row?.[id]);
    if (!before) labels.add(prefix + "Added");
    else for (const [key, label] of Object.entries(fields)) {
      if (before[key] !== row[key]) labels.add(prefix + label);
    }
    byId.delete(row?.[id]);
  }
  if (byId.size) labels.add(prefix + "Removed");
  return true;
}

export function describeChanges(entity: string, samples: ChangeSample[], added: number, updated: number, removed: number) {
  const affected = added + updated + removed;
  const result: Partial<DiagnosticEvent> = { entity, counts: { [entity]: affected },
    action: added === affected ? "create" : removed === affected ? "remove" : updated === affected ? "edit" : "bulk" };
  if (added) result.added = added;
  if (updated) result.updated = updated;
  if (removed) result.removed = removed;
  if (affected > samples.length) result.omitted = affected - samples.length;
  const fields = new Set<string>();
  try {
    for (const sample of samples) {
      if (!sample.before || !sample.after) continue;
      if (sample.before.length + sample.after.length > 65536) { result.detailsLimited = true; continue; }
      const previous = JSON.parse(sample.before);
      const current = JSON.parse(sample.after);
      const before = entity === "viewState" ? previous.viewState ?? previous : previous;
      const after = entity === "viewState" ? current.viewState ?? current : current;
      for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
        fields.add(key);
        if (Object.hasOwn(childCollections, key) && (key !== "tasks" || entity === "epicTemplates")
          && !describeChildren(key, before[key], after[key], fields)) result.detailsLimited = true;
      }
      if (entity === "tasks" && affected === 1) {
        if (fields.has("status")) {
          result.beforeStatus = before.status;
          result.afterStatus = after.status;
        }
        if (fields.has("startDate") && typeof after.startDate === "string" && typeof before.startDate === "string") {
          const shift = (Date.parse(after.startDate) - Date.parse(before.startDate)) / 86400000;
          if (Number.isInteger(shift)) result.shiftDays = shift;
        }
      }
    }
    if (fields.size > 16) result.detailsLimited = true;
    const safe = sanitizeEvent({ event: "workspace.edit", fields: [...fields] })?.fields;
    if (safe?.length) {
      result.fields = safe;
      const primary = Object.keys(fieldActions).find(key => safe.includes(key));
      if (result.action === "edit" && primary) result.action = fieldActions[primary];
    }
  } catch { result.detailsLimited = true; }
  if (entity === "viewState") result.action = "view";
  return result;
}

// Hash only bounded identity samples. The raw key never enters the transport or the journal.
export async function objectKeys(ids: string[]) {
  const keys = ids.slice(0, 6).filter(id => id.length > 0 && id.length <= 200);
  return Promise.all(keys.map(async id => {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("object\0" + id));
    return Array.from(new Uint8Array(digest, 0, 16), byte => byte.toString(16).padStart(2, "0")).join("");
  }));
}

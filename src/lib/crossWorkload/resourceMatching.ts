/**
 * Build a deterministic match key for a resource across projects.
 * Priority: telegramTag (if non-empty) > normalized firstName + lastName.
 */
export function buildResourceMatchKey(
  firstName: string,
  lastName: string,
  telegramTag?: string | null,
): string {
  const tag = (telegramTag ?? "").trim().replace(/^@/, "").toLowerCase();
  if (tag) return `tg:${tag}`;
  const name = `${firstName.trim()} ${lastName.trim()}`.trim().toLowerCase();
  return name || "";
}

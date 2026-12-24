"use client";

import { recordCommand } from "@/lib/diagnostics";
import { createContext, isValidElement, useContext, useEffect, useId, useState, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { NO_PROJECT_ACCESS, PROJECT_ACCESS_EVENT, PROJECT_ACCESS_MESSAGE, SECTION_ACCESS_MESSAGE, canAccessProjectSection, getClientProjectGrant, resolveAccessLocation, type AccountAccess } from "@/lib/projectAccess";

export const ProjectAccessContext = createContext<{ username: string | null; access: AccountAccess }>({ username: null, access: NO_PROJECT_ACCESS });
export const useProjectAccess = () => useContext(ProjectAccessContext);

export function ProjectAccessRouteGate({ children }: { children: ReactNode }) {
  const { access } = useProjectAccess();
  const pathname = usePathname();
  const query = useSearchParams();
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
  const [readDenied, setReadDenied] = useState<string | null>(null);
  useEffect(() => {
    const onDenied = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (detail?.code === "PROJECT_ACCESS_DENIED" && detail.method === "GET" && typeof detail.projectId === "string") setReadDenied(detail.projectId);
    };
    window.addEventListener(PROJECT_ACCESS_EVENT, onDenied);
    return () => window.removeEventListener(PROJECT_ACCESS_EVENT, onDenied);
  }, []);
  if (access.kind === "full") return children;
  const location = resolveAccessLocation(pathname, new URLSearchParams(query.toString()), basePath);
  const grant = location.projectId ? getClientProjectGrant(access, location.projectId) : null;
  const sectionDenied = grant && location.section && !canAccessProjectSection(access, grant.projectId, location.section);
  const unavailable = location.projectId !== null && readDenied === location.projectId;
  if (!unavailable && !location.invalid && (!location.projectId || grant) && !sectionDenied) return children;
  const first = grant ?? access.projects[0];
  return <main className="mx-auto max-w-lg space-y-4 p-6" data-testid="project-access-denied">
    <h1 className="flex items-center gap-2 text-lg font-semibold"><LockKeyhole className="h-5 w-5" aria-hidden="true" />Доступ ограничен</h1>
    <p role="alert">{sectionDenied ? SECTION_ACCESS_MESSAGE : PROJECT_ACCESS_MESSAGE}</p>
    <a href={first && !unavailable ? `${basePath}/p/${encodeURIComponent(first.projectId)}/?tab=${first.sections[0]}` : `${basePath}/`} className="inline-flex min-h-10 items-center rounded-md border border-brand-gray bg-white px-3 text-sm underline focus-visible:outline-2 focus-visible:outline-black">Вернуться в доступный проект</a>
  </main>;
}

// Keep the existing control visible, but replace its interaction with an accessible lock.
type LockedControlProps = { locked: boolean; label: string; children: ReactNode; message?: string };

export function LockedControl(props: LockedControlProps) {
  return props.locked ? <LockedControlReason {...props} /> : props.children;
}

function LockedControlReason({ label, children, message = SECTION_ACCESS_MESSAGE }: LockedControlProps) {
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);
  const reasonId = useId();
  const field = isValidElement<{ value?: unknown; checked?: boolean }>(children) ? children.props : null;
  const readableValue = field?.value instanceof Date ? field.value.toLocaleDateString("ru-RU")
    : typeof field?.value === "string" || typeof field?.value === "number" ? String(field.value)
      : typeof field?.checked === "boolean" ? field.checked ? "Включено" : "Выключено" : null;
  const showReason = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect();
    setPosition({ left: Math.max(8, Math.min(window.innerWidth - 232, rect.left)), top: Math.max(8, Math.min(window.innerHeight - 110, rect.bottom + 6)) });
  };
  return <span className="relative inline-flex min-h-5 min-w-5 max-w-full align-middle" data-testid="locked-control">
    <span inert className="inline-flex min-w-0 opacity-50">{children}</span>
    {readableValue !== null && <span className="sr-only">{label}: {readableValue || "Не задано"}</span>}
    <button type="button" aria-label={`${label}: нет доступа`} title={message} onClick={event => { recordCommand("readOnly", "rejected", { code: "ACCESS_DENIED" }); showReason(event.currentTarget); }} onFocus={event => showReason(event.currentTarget)} onBlur={() => setPosition(null)} onKeyDown={event => { if (event.key === "Escape") setPosition(null); }} className="absolute inset-0 flex items-center justify-end rounded-md pr-1 focus-visible:outline-2 focus-visible:outline-black" aria-expanded={position !== null} aria-describedby={position ? reasonId : undefined}>
      <LockKeyhole className="h-3.5 w-3.5 rounded-sm bg-white text-brand-black" aria-hidden="true" />
    </button>
    {position && <span id={reasonId} role="status" style={position} className="pointer-events-none fixed z-[1600] w-56 max-w-[80vw] rounded-md border border-brand-gray bg-white p-2 text-xs leading-5 text-brand-black shadow-md">{message}</span>}
  </span>;
}

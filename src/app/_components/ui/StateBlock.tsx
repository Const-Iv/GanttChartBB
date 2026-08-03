import type { ReactNode } from "react";
const tones = { neutral: "border-brand-gray bg-white text-brand-black", danger: "border-red-200 bg-red-50 text-red-800", success: "border-emerald-200 bg-emerald-50 text-emerald-800", warning: "border-amber-200 bg-amber-50 text-amber-800" };
export function StateBlock({ action, className = "", reason, testId, title, tone = "neutral" }: { action?: ReactNode; className?: string; reason?: ReactNode; testId?: string; title: ReactNode; tone?: keyof typeof tones }) {
  return <div className={`rounded-lg border px-3 py-3 text-sm ${tones[tone]} ${className}`} role={tone === "danger" ? "alert" : "status"} aria-live={tone === "danger" ? "assertive" : "polite"} data-testid={testId}><div className="font-semibold">{title}</div>{reason ? <div className="mt-1 text-xs leading-5 opacity-75">{reason}</div> : null}{action ? <div className="mt-2">{action}</div> : null}</div>;
}

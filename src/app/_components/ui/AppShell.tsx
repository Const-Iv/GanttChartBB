import type { ReactNode } from "react";
export function AppShell({ children, className = "", header, mainClassName = "", testId }: { children: ReactNode; className?: string; header: ReactNode; mainClassName?: string; testId?: string }) {
  return <div className={`bb-app-shell bb-design-scope flex min-h-screen min-w-0 flex-col bg-white ${className}`} data-testid={testId}>{header}<main className={`min-h-0 min-w-0 flex-1 ${mainClassName}`}>{children}</main></div>;
}

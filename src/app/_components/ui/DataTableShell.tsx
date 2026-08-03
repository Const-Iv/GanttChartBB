import type { HTMLAttributes } from "react";
export function DataTableShell({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`bb-data-table-shell w-full overflow-x-auto [overscroll-behavior-inline:contain] ${className}`} {...props} />;
}

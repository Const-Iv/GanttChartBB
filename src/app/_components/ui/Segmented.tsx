import type { HTMLAttributes } from "react";
export function Segmented({ className = "", ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div className={`bb-segmented inline-flex min-w-0 items-center gap-0.5 rounded-md border border-brand-gray bg-white p-0.5 ${className}`} {...props} />;
}

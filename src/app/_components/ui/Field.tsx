import { forwardRef, type InputHTMLAttributes, type ReactNode } from "react";

export const Field = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: ReactNode }>(
  function Field({ className = "", id, label, ...props }, ref) {
    const fieldId = id ?? props.name;
    return <label className="grid gap-1 text-xs font-medium text-brand-black/70" htmlFor={fieldId}><span>{label}</span><input ref={ref} id={fieldId} className={`min-h-9 w-full rounded-md border border-brand-gray bg-white px-3 text-base text-brand-black sm:text-sm ${className}`} {...props} /></label>;
  },
);

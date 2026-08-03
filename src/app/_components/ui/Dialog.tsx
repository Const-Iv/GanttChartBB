import { forwardRef, type DialogHTMLAttributes } from "react";
export const Dialog = forwardRef<HTMLDialogElement, DialogHTMLAttributes<HTMLDialogElement>>(function Dialog({ className = "", ...props }, ref) {
  return <dialog ref={ref} className={`bb-modal-surface m-auto border border-brand-gray bg-white p-0 text-brand-black backdrop:bg-black/40 ${className}`} {...props} />;
});

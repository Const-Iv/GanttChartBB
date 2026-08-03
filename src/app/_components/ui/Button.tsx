import { forwardRef, type ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: "primary" | "secondary" | "selected" | "danger" | "quiet";
};

const tones = {
  primary: "bg-brand-black text-white hover:bg-brand-black/85",
  secondary: "border border-brand-gray bg-white text-brand-black hover:bg-surface-muted",
  selected: "border border-brand-yellow bg-brand-yellow text-brand-black hover:bg-brand-yellow/85",
  danger: "border border-red-200 bg-red-50 text-red-700 hover:bg-red-100",
  quiet: "text-brand-black/70 hover:bg-surface-muted hover:text-brand-black",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className = "", tone = "secondary", type = "button", ...props }, ref,
) {
  return <button ref={ref} type={type} className={`bb-button inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2.5 text-xs font-semibold ${tones[tone]} ${className}`} {...props} />;
});

// Estilos de botón: sin "use client", así también los usan los componentes de servidor.
import { cn } from "@/lib/utils";

export type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
export type Size = "md" | "lg";

const base =
  "inline-flex select-none items-center justify-center gap-2 rounded-field font-semibold tracking-[0.01em] whitespace-nowrap disabled:cursor-not-allowed disabled:opacity-50";

const variants: Record<Variant, string> = {
  primary: "bg-accent text-white shadow-[0_8px_24px_-10px_rgb(0_99_190/0.9)] hover:bg-accent-hover",
  secondary: "border border-line-strong bg-white/[0.03] text-ink hover:bg-white/[0.08]",
  ghost: "text-ink-muted hover:bg-subtle",
  danger: "border border-danger/50 bg-transparent text-danger hover:bg-danger-soft",
  success: "bg-success text-white shadow-[0_8px_24px_-10px_rgb(29_122_67/0.9)] hover:bg-success-hover",
};

const sizes: Record<Size, string> = {
  md: "h-11 px-5 text-sm",
  lg: "h-12 px-7 text-base",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}


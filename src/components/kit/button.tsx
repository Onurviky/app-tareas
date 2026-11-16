"use client";

import Link from "next/link";
import { forwardRef } from "react";
import { motion, useReducedMotion, type HTMLMotionProps } from "motion/react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
type Size = "md" | "lg";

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

const tap = { scale: 0.97 };
const hover = { y: -1 };
const tapTransition = { duration: 0.12 };

export function Spinner({ className }: { className?: string }) {
  return (
    <motion.span
      aria-hidden
      className={cn("inline-flex", className)}
      animate={{ rotate: 360 }}
      transition={{ repeat: Infinity, duration: 0.8, ease: "linear" }}
    >
      <Loader2 className="size-5" strokeWidth={2} />
    </motion.span>
  );
}

type ButtonProps = Omit<HTMLMotionProps<"button">, "children"> & {
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  loading?: boolean;
  loadingText?: string;
  children: React.ReactNode;
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "primary", size = "md", icon: Icon, loading, loadingText, className, children, disabled, type = "button", ...props },
  ref,
) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      ref={ref}
      type={type}
      whileTap={disabled || loading || reduce ? undefined : tap}
      whileHover={disabled || loading || reduce ? undefined : hover}
      transition={tapTransition}
      className={buttonClass(variant, size, className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? <Spinner /> : Icon ? <Icon className="size-5" strokeWidth={2} aria-hidden /> : null}
      <span>{loading && loadingText ? loadingText : children}</span>
    </motion.button>
  );
});

const MotionLink = motion.create(Link);

export function ButtonLink({
  href,
  variant = "primary",
  size = "md",
  icon: Icon,
  className,
  children,
  ...rest
}: {
  href: string;
  variant?: Variant;
  size?: Size;
  icon?: LucideIcon;
  className?: string;
  children: React.ReactNode;
  "aria-keyshortcuts"?: string;
}) {
  const reduce = useReducedMotion();
  return (
    <MotionLink
      href={href}
      whileTap={reduce ? undefined : tap}
      whileHover={reduce ? undefined : hover}
      transition={tapTransition}
      className={buttonClass(variant, size, className)}
      {...rest}
    >
      {Icon && <Icon className="size-5" strokeWidth={2} aria-hidden />}
      <span>{children}</span>
    </MotionLink>
  );
}

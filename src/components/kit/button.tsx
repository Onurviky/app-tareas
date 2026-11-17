"use client";

import Link from "next/link";
import { forwardRef } from "react";
import { motion, useReducedMotion, type HTMLMotionProps } from "motion/react";
import { Loader2, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

import { buttonClass, type Size, type Variant } from "./button-styles";

export { buttonClass };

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

"use client";

import { useId } from "react";
import { AnimatePresence, motion } from "motion/react";
import { AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";

export const inputClass =
  "w-full rounded-field border border-line-strong glass-field px-3 text-base text-ink placeholder:text-ink-faint aria-[invalid=true]:border-danger";

/** Etiqueta persistente + ayuda + error animado. El control recibe id y aria-* por render prop. */
export function Field({
  label,
  help,
  error,
  optional,
  children,
  className,
}: {
  label: string;
  help?: React.ReactNode;
  error?: string | null;
  optional?: boolean;
  className?: string;
  children: (a11y: { id: string; "aria-describedby"?: string; "aria-invalid"?: boolean }) => React.ReactNode;
}) {
  const id = useId();
  const helpId = `${id}-help`;
  const errId = `${id}-err`;
  const describedBy = [help ? helpId : null, error ? errId : null].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
        {optional && <span className="font-normal text-ink-soft"> (opcional)</span>}
      </label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined })}
      {help && (
        <p id={helpId} className="text-sm text-ink-soft">
          {help}
        </p>
      )}
      <AnimatePresence initial={false}>
        {error && (
          <motion.p
            id={errId}
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="flex items-start gap-1.5 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden />
            {error}
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Alert({
  tone = "error",
  title,
  children,
}: {
  tone?: "error" | "info" | "success" | "warning";
  title?: string;
  children?: React.ReactNode;
}) {
  const tones = {
    error: "border-danger/25 bg-danger-soft text-st-rechazada",
    info: "glass text-ink-muted",
    success: "border-st-aprobada/20 bg-st-aprobada-bg text-st-aprobada",
    warning: "border-st-revision/25 bg-st-revision-bg text-st-revision",
  };
  return (
    <motion.div
      role={tone === "error" ? "alert" : "status"}
      initial={{ opacity: 0, y: -4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className={cn("rounded-card border p-4 text-sm", tones[tone])}
    >
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title && "mt-1")}>{children}</div>}
    </motion.div>
  );
}

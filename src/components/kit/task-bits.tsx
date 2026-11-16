import type { TaskPriority, TaskStatus } from "@/lib/database.types";
import { PRIORITY, STATUS } from "@/lib/tasks";
import { cn } from "@/lib/utils";

export function StatusBadge({ estado }: { estado: TaskStatus }) {
  return (
    <span className={cn("inline-flex h-6 items-center rounded-full px-3 text-[11px] font-semibold uppercase tracking-[0.08em]", STATUS[estado].className)}>
      {STATUS[estado].label}
    </span>
  );
}

export function OverdueBadge() {
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-danger-solid px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-white">
      Atrasada
    </span>
  );
}

export function PriorityLabel({ prioridad }: { prioridad: TaskPriority }) {
  const p = PRIORITY[prioridad];
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm", p.text)}>
      <span aria-hidden className={cn("size-2 rounded-full", p.dot)} />
      Prioridad {p.label.toLowerCase()}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-card border border-dashed border-line-strong px-6 py-12 text-center">
      <Icon className="size-5 text-ink-faint" aria-hidden />
      <p className="font-medium text-ink">{title}</p>
      {children && <div className="max-w-sm text-sm text-ink-soft">{children}</div>}
    </div>
  );
}

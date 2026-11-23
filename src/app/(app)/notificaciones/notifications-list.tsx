"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { BellOff, CheckCheck, Mail } from "lucide-react";
import { Button } from "@/components/kit/button";
import { EmptyState } from "@/components/kit/task-bits";
import { useToast } from "@/components/kit/toast";
import { timeAgo, type BellItem } from "@/components/layout/notification-bell";
import { cn } from "@/lib/utils";
import { markAllNotificationsRead, markNotificationRead, setEmailNotifications } from "./actions";

export function NotificationsList({ items, email: emailInit, correoPara }: { items: BellItem[]; email: boolean; correoPara: string }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState(emailInit);
  const unread = items.filter((n) => !n.leida_at).length;

  const open = (n: BellItem) => {
    if (!n.leida_at) start(async () => void (await markNotificationRead(n.id)));
    router.push(n.task_id ? `/tareas/${n.task_id}` : "/notificaciones");
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="pref" className="glass flex flex-col gap-3 rounded-card p-4 sm:flex-row sm:items-center">
        <Mail className="hidden size-5 shrink-0 text-accent-text sm:block" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="pref" className="font-medium text-ink">
            Avisos por email
          </h2>
          <p className="text-sm text-ink-soft">
            {email ? `Te mandamos cada aviso a ${correoPara}, con el link directo a la tarea.` : "Desactivados: los avisos solo aparecen en la app."}
          </p>
        </div>
        <label className="inline-flex h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={email}
            disabled={pending}
            onChange={(e) => {
              const v = e.target.checked;
              start(async () => {
                const r = await setEmailNotifications(v);
                if (!r.ok) return toast(r.error, "error");
                setEmail(v);
                toast(r.message ?? "Listo.");
              });
            }}
            className="size-5 accent-[var(--color-accent)]"
          />
          Recibir emails
        </label>
      </section>

      {items.length === 0 ? (
        <EmptyState icon={BellOff} title="No tenés avisos todavía">
          Acá vas a ver las tareas que te asignen, las entregas para revisar y los vencimientos.
        </EmptyState>
      ) : (
        <>
          {unread > 0 && (
            <div className="flex justify-end">
              <Button
                variant="secondary"
                icon={CheckCheck}
                loading={pending}
                loadingText="Guardando…"
                onClick={() =>
                  start(async () => {
                    const r = await markAllNotificationsRead();
                    if (!r.ok) return toast(r.error, "error");
                    router.refresh();
                  })
                }
              >
                Marcar todo como leído ({unread})
              </Button>
            </div>
          )}
          <ul className="divide-y divide-line overflow-hidden rounded-card glass">
            {items.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => open(n)} className="flex w-full gap-3 p-4 text-left hover:bg-subtle">
                  <span aria-hidden className={cn("mt-2 size-2 shrink-0 rounded-full", n.leida_at ? "bg-transparent" : "bg-accent-text")} />
                  <span className="min-w-0 flex-1">
                    <span className={cn("block", n.leida_at ? "text-ink-muted" : "font-semibold text-ink")}>
                      {n.titulo}
                      {!n.leida_at && <span className="sr-only"> (sin leer)</span>}
                    </span>
                    {n.cuerpo && <span className="block text-sm text-ink-soft">{n.cuerpo}</span>}
                    <span className="block text-xs text-ink-faint">{timeAgo(n.created_at)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

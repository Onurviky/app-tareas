"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Bell, CheckCheck } from "lucide-react";
import { markAllNotificationsRead, markNotificationRead } from "@/app/(app)/notificaciones/actions";
import { useToast } from "@/components/kit/toast";
import type { AppNotification } from "@/lib/database.types";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export type BellItem = Pick<AppNotification, "id" | "titulo" | "cuerpo" | "task_id" | "leida_at" | "created_at">;

export function timeAgo(iso: string) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "recién";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "ayer" : `hace ${d} días`;
}

/** Campanita del header: avisos en vivo (Supabase Realtime) con contador de no leídos. */
export function NotificationBell({ userId, unread: unreadInit, items: itemsInit }: { userId: string; unread: number; items: BellItem[] }) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState(itemsInit);
  const [unread, setUnread] = useState(unreadInit);
  const [lastInit, setLastInit] = useState(itemsInit);
  const [, start] = useTransition();
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // Datos frescos del servidor (navegación o router.refresh()).
  if (itemsInit !== lastInit) {
    setLastInit(itemsInit);
    setItems(itemsInit);
    setUnread(unreadInit);
  }

  // Avisos nuevos en vivo.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`avisos-${userId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${userId}` },
        (payload) => {
          const n = payload.new as AppNotification;
          setItems((list) => [n, ...list.filter((x) => x.id !== n.id)].slice(0, 8));
          setUnread((u) => u + 1);
          toast(n.titulo);
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId, toast]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const openItem = (n: BellItem) => {
    setOpen(false);
    if (!n.leida_at) {
      setItems((list) => list.map((x) => (x.id === n.id ? { ...x, leida_at: new Date().toISOString() } : x)));
      setUnread((u) => Math.max(0, u - 1));
      start(async () => {
        await markNotificationRead(n.id);
      });
    }
    router.push(n.task_id ? `/tareas/${n.task_id}` : "/notificaciones");
  };

  const markAll = () =>
    start(async () => {
      const r = await markAllNotificationsRead();
      if (!r.ok) return toast(r.error, "error");
      setItems((list) => list.map((x) => ({ ...x, leida_at: x.leida_at ?? new Date().toISOString() })));
      setUnread(0);
    });

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread ? `Notificaciones: ${unread} sin leer` : "Notificaciones"}
        title="Notificaciones"
        className="relative inline-flex size-10 items-center justify-center rounded-field text-ink-muted hover:bg-subtle"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 && (
          <span
            aria-hidden
            className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-4 text-white"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={panelId}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="glass-strong fixed inset-x-4 top-16 z-40 rounded-card p-2 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96"
          >
            <div className="flex items-center justify-between px-2 py-1">
              <p className="text-sm font-semibold text-ink">Notificaciones</p>
              {unread > 0 && (
                <button type="button" onClick={markAll} className="inline-flex h-9 items-center gap-1 rounded-field px-2 text-xs font-medium text-accent-text hover:bg-subtle">
                  <CheckCheck className="size-4" aria-hidden />
                  Marcar todo como leído
                </button>
              )}
            </div>
            {items.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-ink-soft">No tenés avisos todavía.</p>
            ) : (
              <ul className="max-h-[60dvh] overflow-y-auto">
                {items.map((n) => (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => openItem(n)}
                      className={cn("flex w-full gap-3 rounded-field px-3 py-2.5 text-left hover:bg-subtle", !n.leida_at && "bg-accent-soft/40")}
                    >
                      <span aria-hidden className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.leida_at ? "bg-transparent" : "bg-accent-text")} />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm", n.leida_at ? "text-ink-muted" : "font-semibold text-ink")}>{n.titulo}</span>
                        {n.cuerpo && <span className="line-clamp-2 block text-xs text-ink-soft">{n.cuerpo}</span>}
                        <span className="block text-xs text-ink-faint">{timeAgo(n.created_at)}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mt-1 border-t border-line pt-1">
              <Link
                href="/notificaciones"
                onClick={() => setOpen(false)}
                className="flex h-10 items-center justify-center rounded-field text-sm font-medium text-accent-text hover:bg-subtle"
              >
                Ver todas y configurar emails
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

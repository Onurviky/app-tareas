"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Building2, Check, ChevronDown, Search } from "lucide-react";
import { elegirEstacion } from "@/app/(app)/empresas/actions";
import { Spinner } from "@/components/kit/button";
import { useToast } from "@/components/kit/toast";
import type { ActiveStation, CompanyWithStations } from "@/lib/estacion";
import { cn } from "@/lib/utils";

/** Secciones que tienen sentido en cualquier estación; el resto vuelve a Tareas. */
const SECCIONES = ["/tareas", "/asignar", "/personas"];

/** Selector Empresa › Estación del dueño, siempre visible en el header. */
export function StationSwitcher({ estacion, empresas }: { estacion: ActiveStation | null; empresas: CompanyWithStations[] }) {
  const pathname = usePathname();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pending, start] = useTransition();
  const [target, setTarget] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    const t = setTimeout(() => searchRef.current?.focus(), 30);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const total = empresas.reduce((n, c) => n + c.stations.length, 0);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return empresas;
    return empresas
      .map((c) =>
        c.nombre.toLowerCase().includes(q) ? c : { ...c, stations: c.stations.filter((s) => s.nombre.toLowerCase().includes(q)) },
      )
      .filter((c) => c.stations.length > 0);
  }, [empresas, query]);

  const elegir = (id: string) => {
    if (id === estacion?.id) return setOpen(false);
    const destino = SECCIONES.find((s) => pathname === s || pathname.startsWith(s + "/")) ?? "/tareas";
    setTarget(id);
    start(async () => {
      try {
        await elegirEstacion(id, destino);
        setOpen(false);
      } catch (e) {
        if (e instanceof Error && !/NEXT_REDIRECT/.test(e.message)) toast(e.message, "error");
      }
    });
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls={listId}
        className="flex h-10 max-w-[min(15rem,70vw)] items-center gap-2 rounded-field border border-line-strong px-2.5 text-left hover:bg-subtle"
      >
        <Building2 className="size-4 shrink-0 text-accent-text" aria-hidden />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-[11px] text-ink-soft">{estacion?.empresaNombre ?? "Elegí una estación"}</span>
          <span className="block truncate text-[13px] font-semibold text-ink">{estacion?.nombre ?? "Sin estación"}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-ink-soft transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={listId}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="glass-strong absolute left-0 top-full z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-card p-2 shadow-xl"
          >
            {total > 6 && (
              <div className="relative mb-2">
                <label htmlFor={`${listId}-q`} className="sr-only">
                  Buscar estación
                </label>
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
                <input
                  ref={searchRef}
                  id={`${listId}-q`}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar empresa o estación"
                  className="h-10 w-full rounded-field border border-line-strong glass-field pl-9 pr-3 text-sm"
                />
              </div>
            )}
            <div className="max-h-[60dvh] overflow-y-auto">
              {filtered.length === 0 && <p className="px-3 py-4 text-sm text-ink-soft">No hay estaciones que coincidan.</p>}
              {filtered.map((c) => (
                <div key={c.id} className="py-1">
                  <p className="px-3 py-1 text-xs font-semibold tracking-wide text-ink-faint uppercase">{c.nombre}</p>
                  <ul>
                    {c.stations.map((s) => {
                      const current = s.id === estacion?.id;
                      return (
                        <li key={s.id}>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => elegir(s.id)}
                            aria-current={current ? "true" : undefined}
                            className={cn(
                              "flex h-11 w-full items-center justify-between gap-2 rounded-field px-3 text-left text-sm",
                              current ? "bg-accent-soft font-semibold text-ink" : "text-ink-muted hover:bg-subtle",
                            )}
                          >
                            <span className="truncate">{s.nombre}</span>
                            {pending && target === s.id ? (
                              <Spinner />
                            ) : current ? (
                              <Check className="size-4 shrink-0 text-accent-text" aria-hidden />
                            ) : null}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
            <div className="mt-1 border-t border-line pt-1">
              <Link
                href="/empresas"
                onClick={() => setOpen(false)}
                className="flex h-11 items-center rounded-field px-3 text-sm font-medium text-accent-text hover:bg-subtle"
              >
                Administrar empresas y estaciones
              </Link>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

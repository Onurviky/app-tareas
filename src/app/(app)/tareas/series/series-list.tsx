"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Pause, Pencil, Play, Repeat, Trash2, UserRound } from "lucide-react";
import { Button, ButtonLink } from "@/components/kit/button";
import { Modal } from "@/components/kit/modal";
import { useToast } from "@/components/kit/toast";
import { cn } from "@/lib/utils";
import { deleteSeries, setSeriesPaused } from "../actions";

export type SeriesView = {
  id: string;
  titulo: string;
  asignado: string;
  regla: string;
  pausada: boolean;
  terminada: boolean;
  proxima: string | null;
  hasta: string | null;
};

export function SeriesList({ series }: { series: SeriesView[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<SeriesView | null>(null);

  const run = (key: string, fn: () => Promise<{ ok: boolean; error?: string; message?: string }>, after?: () => void) => {
    setBusy(key);
    start(async () => {
      const res = await fn();
      setBusy(null);
      if (!res.ok) return toast(res.error ?? "Algo salió mal.", "error");
      toast(res.message ?? "Listo.");
      after?.();
      router.refresh();
    });
  };

  return (
    <>
      <ul className="divide-y divide-line overflow-hidden rounded-card glass">
        {series.map((s) => {
          const estado = s.terminada ? "Terminada" : s.pausada ? "Pausada" : "Activa";
          return (
            <li key={s.id} className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate font-medium text-ink">{s.titulo}</p>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs font-semibold",
                      s.terminada
                        ? "bg-subtle text-ink-soft"
                        : s.pausada
                          ? "bg-st-revision-bg text-st-revision"
                          : "bg-st-aprobada-bg text-st-aprobada",
                    )}
                  >
                    {estado}
                  </span>
                </div>
                <p className="flex items-center gap-1.5 text-sm text-ink-soft">
                  <Repeat className="size-4 shrink-0" aria-hidden />
                  {s.regla}
                  {s.hasta && ` · hasta ${s.hasta}`}
                </p>
                <p className="flex items-center gap-1.5 text-sm text-ink-soft">
                  <UserRound className="size-4 shrink-0" aria-hidden />
                  {s.asignado}
                  {!s.pausada && !s.terminada && s.proxima && ` · próxima: ${s.proxima}`}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 lg:justify-end">
                <ButtonLink href={`/asignar?serie=${s.id}`} variant="secondary" icon={Pencil}>
                  Editar
                </ButtonLink>
                {!s.terminada && (
                  <Button
                    variant="ghost"
                    icon={s.pausada ? Play : Pause}
                    loading={busy === `p-${s.id}` && pending}
                    loadingText="Guardando…"
                    onClick={() => run(`p-${s.id}`, () => setSeriesPaused(s.id, !s.pausada))}
                  >
                    {s.pausada ? "Reanudar" : "Pausar"}
                  </Button>
                )}
                <Button variant="ghost" icon={Trash2} className="text-danger" onClick={() => setToDelete(s)}>
                  Eliminar
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      <Modal
        open={!!toDelete}
        onClose={() => setToDelete(null)}
        title={`¿Eliminar la serie «${toDelete?.titulo ?? ""}»?`}
        description="No se crean más repeticiones. Se borra la de hoy si todavía no se empezó; las anteriores y las que ya tienen trabajo se conservan como tareas sueltas."
      >
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setToDelete(null)} disabled={pending}>
            Cancelar
          </Button>
          <Button
            variant="danger"
            icon={Trash2}
            loading={busy === "delete" && pending}
            loadingText="Eliminando…"
            onClick={() => run("delete", () => deleteSeries(toDelete!.id), () => setToDelete(null))}
          >
            Sí, eliminar serie
          </Button>
        </div>
      </Modal>
    </>
  );
}

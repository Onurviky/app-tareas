"use client";

import { useCallback, useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, ChevronLeft, ChevronRight, ImageOff, XCircle, ZoomIn, ZoomOut } from "lucide-react";
import { Modal } from "@/components/kit/modal";
import { formatDateTime } from "@/lib/tasks";
import { cn } from "@/lib/utils";

export type SubmissionView = {
  id: string;
  numero: number;
  comentario: string;
  createdAt: string;
  empleado: string;
  photos: { id: string; url: string | null; thumbUrl: string | null; createdAt: string }[];
  review: { resultado: "aprobada" | "rechazada"; motivo: string | null; revisor: string; createdAt: string } | null;
};

export function SubmissionCard({ submission: s, highlight }: { submission: SubmissionView; highlight?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const close = useCallback(() => setOpen(null), []);

  return (
    <article className={cn("glass space-y-4 rounded-card p-4", highlight && "border-st-revision/50!")}>
      <header className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <p className="font-semibold text-ink">
          Entrega {s.numero} · {s.empleado}
        </p>
        <p className="text-ink-soft">{formatDateTime(s.createdAt)}</p>
      </header>

      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {s.photos.map((p, i) => (
          <li key={p.id}>
            {p.url ? (
              <button
                type="button"
                onClick={() => setOpen(i)}
                className="group relative block aspect-square w-full overflow-hidden rounded-field bg-subtle"
              >
                {/* eslint-disable-next-line @next/next/no-img-element -- signed URL de Supabase, sin optimizador */}
                <img
                  src={p.thumbUrl ?? p.url}
                  alt={`Foto ${i + 1} de la entrega ${s.numero}`}
                  loading="lazy"
                  decoding="async"
                  className="size-full object-cover"
                />
                <span className="absolute bottom-1 right-1 inline-flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-xs text-white">
                  <ZoomIn className="size-5" aria-hidden />
                  Ver
                </span>
              </button>
            ) : (
              <div className="flex aspect-square flex-col items-center justify-center gap-1 rounded-field bg-subtle text-xs text-ink-soft">
                <ImageOff className="size-5" aria-hidden />
                No disponible
              </div>
            )}
          </li>
        ))}
      </ul>

      <div>
        <p className="eyebrow">Qué hizo</p>
        <p className="mt-1 whitespace-pre-line text-ink">{s.comentario}</p>
      </div>

      {s.review && (
        <div
          className={cn(
            "flex gap-2 rounded-field p-3 text-sm",
            s.review.resultado === "aprobada" ? "bg-st-aprobada-bg text-st-aprobada" : "bg-danger-soft text-st-rechazada",
          )}
        >
          {s.review.resultado === "aprobada" ? (
            <CheckCircle2 className="mt-0.5 size-5 shrink-0" aria-hidden />
          ) : (
            <XCircle className="mt-0.5 size-5 shrink-0" aria-hidden />
          )}
          <p>
            <strong>{s.review.resultado === "aprobada" ? "Aprobada" : "Rechazada"}</strong> por {s.review.revisor} ·{" "}
            {formatDateTime(s.review.createdAt)}
            {s.review.motivo && <span className="block">«{s.review.motivo}»</span>}
          </p>
        </div>
      )}

      <Lightbox photos={s.photos} index={open} onIndex={setOpen} onClose={close} title={`Entrega ${s.numero}`} />
    </article>
  );
}

function Lightbox({
  photos,
  index,
  onIndex,
  onClose,
  title,
}: {
  photos: SubmissionView["photos"];
  index: number | null;
  onIndex: (i: number) => void;
  onClose: () => void;
  title: string;
}) {
  const [zoom, setZoom] = useState(false);
  const total = photos.length;
  const go = useCallback(
    (d: number) => {
      if (index === null) return;
      setZoom(false);
      onIndex((index + d + total) % total);
    },
    [index, total, onIndex],
  );

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
      if (e.key.toLowerCase() === "z") setZoom((z) => !z);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, go]);

  const photo = index !== null ? photos[index] : null;

  return (
    <Modal
      open={index !== null}
      onClose={() => {
        setZoom(false);
        onClose();
      }}
      title={`${title} · foto ${(index ?? 0) + 1} de ${total}`}
      description={photo ? `Subida el ${formatDateTime(photo.createdAt)} (hora del servidor)` : undefined}
      size="full"
    >
      <div className="space-y-4">
        <div className="relative flex max-h-[70dvh] items-center justify-center overflow-auto rounded-field bg-black">
          <AnimatePresence mode="wait">
            {photo?.url && (
              <motion.img
                key={photo.id}
                src={photo.url}
                alt={`Foto ${(index ?? 0) + 1}`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1, scale: zoom ? 2 : 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                onClick={() => setZoom((z) => !z)}
                className={cn("max-h-[70dvh] w-auto origin-center object-contain", zoom ? "cursor-zoom-out" : "cursor-zoom-in")}
              />
            )}
          </AnimatePresence>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={total < 2}
            className="inline-flex h-11 items-center gap-2 rounded-field border border-line-strong px-4 text-sm font-medium disabled:opacity-50"
          >
            <ChevronLeft className="size-5" aria-hidden />
            Anterior
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => !z)}
            aria-keyshortcuts="z"
            className="inline-flex h-11 items-center gap-2 rounded-field border border-line-strong px-4 text-sm font-medium"
          >
            {zoom ? <ZoomOut className="size-5" aria-hidden /> : <ZoomIn className="size-5" aria-hidden />}
            {zoom ? "Alejar" : "Acercar"}
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            disabled={total < 2}
            className="inline-flex h-11 items-center gap-2 rounded-field border border-line-strong px-4 text-sm font-medium disabled:opacity-50"
          >
            Siguiente
            <ChevronRight className="size-5" aria-hidden />
          </button>
        </div>
      </div>
    </Modal>
  );
}

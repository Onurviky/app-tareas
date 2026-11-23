"use client";

import { useTransition } from "react";
import { Download, File, FileImage, FileSpreadsheet, FileText, Presentation } from "lucide-react";
import { downloadUrl } from "@/app/(app)/biblioteca/actions";
import { Spinner } from "@/components/kit/button";
import { useToast } from "@/components/kit/toast";
import { fileKind } from "@/lib/files";
import { cn } from "@/lib/utils";

const ICONS = {
  pdf: FileText,
  imagen: FileImage,
  documento: FileText,
  planilla: FileSpreadsheet,
  presentacion: Presentation,
  texto: File,
};

export function FileIcon({ tipo, className }: { tipo: string; className?: string }) {
  const kind = fileKind(tipo);
  const Icon = ICONS[kind];
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-field",
        kind === "pdf" ? "bg-danger-soft text-danger" : kind === "imagen" ? "bg-st-progreso-bg text-st-progreso" : "bg-accent-soft text-accent-text",
        className,
      )}
    >
      <Icon className="size-5" />
    </span>
  );
}

/** Descarga con un link temporal que se pide recién al tocar (los archivos son privados). */
export function DownloadButton({ fileId, nombre, compact }: { fileId: string; nombre: string; compact?: boolean }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      aria-label={`Descargar ${nombre}`}
      onClick={() =>
        start(async () => {
          const r = await downloadUrl(fileId);
          if (!r.ok) return toast(r.error, "error");
          window.location.assign(r.data!.url);
        })
      }
      className={cn(
        "inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-field border border-line-strong text-sm font-medium text-ink hover:bg-subtle disabled:opacity-60",
        compact ? "w-10" : "px-3",
      )}
    >
      {pending ? <Spinner /> : <Download className="size-4" aria-hidden />}
      {!compact && <span>Descargar</span>}
    </button>
  );
}

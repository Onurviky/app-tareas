"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, Folder, Library, Paperclip, Search, Upload, X } from "lucide-react";
import { listLibrary, registerFiles, type LibraryData } from "@/app/(app)/biblioteca/actions";
import { Button, Spinner } from "@/components/kit/button";
import { Alert } from "@/components/kit/field";
import { FileIcon } from "@/components/kit/file-bits";
import { Modal } from "@/components/kit/modal";
import { ACCEPT, fileMeta, type FileRef } from "@/lib/files";
import { uploadToStation } from "@/lib/upload-client";
import { cn } from "@/lib/utils";

const MAX = 20;

/**
 * Adjuntos de una tarea o serie: se suben en el momento (quedan solo para esta
 * tarea) o se eligen de la biblioteca de la estación.
 */
export function AttachmentsField({
  stationId,
  value,
  onChange,
  onBusyChange,
}: {
  stationId: string;
  value: FileRef[];
  onChange: (files: FileRef[]) => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);

  const onFiles = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (inputRef.current) inputRef.current.value = "";
    if (!files.length) return;
    setErrors([]);
    const room = MAX - value.length;
    if (room <= 0) return setErrors([`Podés adjuntar hasta ${MAX} archivos.`]);
    const chosen = files.slice(0, room);
    const extra = files.length > room ? [`Solo se agregaron ${room}: el máximo es ${MAX} archivos.`] : [];

    onBusyChange?.(true);
    try {
      const { items, errors: upErr } = await uploadToStation(stationId, chosen, (d, t) =>
        setProgress(t ? `Subiendo ${d} de ${t}…` : null),
      );
      let added: FileRef[] = [];
      const regErr: string[] = [];
      if (items.length) {
        setProgress("Guardando…");
        const r = await registerFiles({ items, enBiblioteca: false });
        if (r.ok) added = r.data!;
        else regErr.push(r.error);
      }
      onChange([...value, ...added]);
      setErrors([...upErr, ...regErr, ...extra]);
    } finally {
      setProgress(null);
      onBusyChange?.(false);
    }
  };

  return (
    <section aria-labelledby="adjuntos" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="adjuntos" className="flex items-center gap-2 text-sm font-medium text-ink">
          <Paperclip className="size-4" aria-hidden />
          Adjuntos <span className="font-normal text-ink-soft">(opcional · PDF, imágenes o documentos, hasta 20 MB)</span>
        </h3>
        <div className="flex flex-wrap gap-2">
          <input ref={inputRef} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => onFiles(e.target.files)} />
          <Button variant="secondary" icon={Upload} disabled={!!progress} onClick={() => inputRef.current?.click()}>
            Subir archivo
          </Button>
          <Button variant="secondary" icon={Library} disabled={!!progress} onClick={() => setPicking(true)}>
            Elegir de la biblioteca
          </Button>
        </div>
      </div>

      {progress && (
        <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
          <Spinner /> {progress}
        </p>
      )}
      {errors.length > 0 && (
        <Alert tone="warning" title="Algunos archivos no se adjuntaron">
          <ul className="list-disc space-y-1 pl-5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      )}

      {value.length > 0 && (
        <ul className="divide-y divide-line rounded-card border border-line">
          {value.map((f) => (
            <li key={f.id} className="flex items-center gap-3 p-3">
              <FileIcon tipo={f.tipo} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-ink">{f.nombre}</p>
                <p className="text-xs text-ink-soft">{fileMeta(f)}</p>
              </div>
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x.id !== f.id))}
                aria-label={`Quitar ${f.nombre}`}
                className="inline-flex size-10 items-center justify-center rounded-field text-ink-muted hover:bg-subtle"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}

      <LibraryPicker
        open={picking}
        onClose={() => setPicking(false)}
        selectedIds={value.map((f) => f.id)}
        onPick={(files) => {
          const have = new Set(value.map((f) => f.id));
          onChange([...value, ...files.filter((f) => !have.has(f.id))].slice(0, MAX));
          setPicking(false);
        }}
      />
    </section>
  );
}

function LibraryPicker({
  open,
  onClose,
  selectedIds,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  selectedIds: string[];
  onPick: (files: FileRef[]) => void;
}) {
  const [data, setData] = useState<LibraryData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [folder, setFolder] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [lastOpen, setLastOpen] = useState(false);

  // Al abrir: reiniciar la selección…
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setFolder(null);
      setQuery("");
      setChosen(new Set());
      setError(null);
      setData(null);
    }
  }
  // …y traer la biblioteca actualizada.
  useEffect(() => {
    if (!open) return;
    let alive = true;
    listLibrary().then((r) => {
      if (!alive) return;
      if (r.ok) setData(r.data!);
      else setError(r.error);
    });
    return () => {
      alive = false;
    };
  }, [open]);

  const path = useMemo(() => {
    const byId = new Map((data?.folders ?? []).map((f) => [f.id, f]));
    const out: { id: string; nombre: string }[] = [];
    for (let id = folder; id; id = byId.get(id)?.parent_id ?? null) {
      const f = byId.get(id);
      if (!f) break;
      out.unshift(f);
    }
    return out;
  }, [data, folder]);

  const q = query.trim().toLowerCase();
  const folders = q ? [] : (data?.folders ?? []).filter((f) => f.parent_id === folder);
  const files = (data?.files ?? []).filter((f) => (q ? f.nombre.toLowerCase().includes(q) : f.folder_id === folder));
  const already = new Set(selectedIds);

  const toggle = (id: string) =>
    setChosen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <Modal open={open} onClose={onClose} title="Elegir de la biblioteca" description="Archivos de esta estación." size="lg">
      <div className="space-y-4">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
          <label htmlFor="buscar-archivo" className="sr-only">
            Buscar archivo
          </label>
          <input
            id="buscar-archivo"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar en toda la biblioteca"
            className="h-11 w-full rounded-field border border-line-strong glass-field pl-9 pr-3 text-base"
          />
        </div>

        {!q && (
          <nav aria-label="Carpeta actual" className="flex flex-wrap items-center gap-1 text-sm">
            <button type="button" onClick={() => setFolder(null)} className="rounded px-1 font-medium text-accent-text hover:underline">
              Biblioteca
            </button>
            {path.map((p) => (
              <span key={p.id} className="flex items-center gap-1">
                <ChevronRight className="size-4 text-ink-faint" aria-hidden />
                <button type="button" onClick={() => setFolder(p.id)} className="rounded px-1 font-medium text-accent-text hover:underline">
                  {p.nombre}
                </button>
              </span>
            ))}
          </nav>
        )}

        {error ? (
          <Alert title="No pudimos cargar la biblioteca">{error}</Alert>
        ) : !data ? (
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            <Spinner /> Cargando…
          </p>
        ) : folders.length + files.length === 0 ? (
          <p className="rounded-card border border-dashed border-line-strong p-6 text-center text-sm text-ink-soft">
            {q ? "No hay archivos que coincidan." : "Esta carpeta está vacía. Los archivos se suben en Biblioteca."}
          </p>
        ) : (
          <ul className="max-h-[50dvh] divide-y divide-line overflow-y-auto rounded-card border border-line">
            {folders.map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  onClick={() => setFolder(f.id)}
                  className="flex w-full items-center gap-3 p-3 text-left hover:bg-subtle"
                >
                  <span aria-hidden className="flex size-10 items-center justify-center rounded-field bg-subtle text-ink-muted">
                    <Folder className="size-5" />
                  </span>
                  <span className="flex-1 truncate text-sm font-medium text-ink">{f.nombre}</span>
                  <ChevronRight className="size-4 text-ink-faint" aria-hidden />
                </button>
              </li>
            ))}
            {files.map((f) => {
              const added = already.has(f.id);
              return (
                <li key={f.id}>
                  <label className={cn("flex items-center gap-3 p-3", added ? "opacity-60" : "cursor-pointer hover:bg-subtle")}>
                    <input
                      type="checkbox"
                      disabled={added}
                      checked={added || chosen.has(f.id)}
                      onChange={() => toggle(f.id)}
                      className="size-5 accent-[var(--color-accent)]"
                    />
                    <FileIcon tipo={f.tipo} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{f.nombre}</span>
                      <span className="block text-xs text-ink-soft">{added ? "Ya está adjunto" : fileMeta(f)}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            icon={Paperclip}
            disabled={chosen.size === 0}
            onClick={() => onPick((data?.files ?? []).filter((f) => chosen.has(f.id)))}
          >
            {chosen.size ? `Adjuntar ${chosen.size}` : "Adjuntar"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

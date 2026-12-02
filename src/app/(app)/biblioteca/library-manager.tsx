"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { ArrowUpLeft, Folder, FolderInput, FolderPlus, Library, Pencil, Trash2, Upload } from "lucide-react";
import { Button, Spinner } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { DownloadButton, FileIcon } from "@/components/kit/file-bits";
import { Modal } from "@/components/kit/modal";
import { EmptyState } from "@/components/kit/task-bits";
import { useToast } from "@/components/kit/toast";
import { ACCEPT, fileMeta, type FileRef } from "@/lib/files";
import { uploadToStation } from "@/lib/upload-client";
import { cn } from "@/lib/utils";
import { createFolder, deleteFile, deleteFolder, registerFiles, renameFolder, updateFile } from "./actions";

export type FolderView = { id: string; nombre: string; parent_id: string | null };
type FileView = FileRef & { folder_id: string | null };

type Dialog =
  | { kind: "new-folder" }
  | { kind: "rename-folder"; folder: FolderView }
  | { kind: "delete-folder"; folder: FolderView }
  | { kind: "rename-file"; file: FileView }
  | { kind: "move-file"; file: FileView }
  | { kind: "delete-file"; file: FileView }
  | null;

type Result = { ok: boolean; error?: string; message?: string };

export function LibraryManager({
  stationId,
  currentFolder,
  parentFolder,
  allFolders,
  folders,
  files,
}: {
  stationId: string;
  currentFolder: string | null;
  parentFolder: string | null;
  allFolders: FolderView[];
  folders: FolderView[];
  files: FileView[];
}) {
  const router = useRouter();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const close = () => setDialog(null);

  const upload = async (list: FileList | null) => {
    const chosen = Array.from(list ?? []).slice(0, 20);
    if (inputRef.current) inputRef.current.value = "";
    if (!chosen.length) return;
    setErrors([]);
    try {
      const { items, errors: upErr } = await uploadToStation(stationId, chosen, (d, t) => setProgress(t ? `Subiendo ${d} de ${t}…` : null));
      const all = [...upErr];
      if (items.length) {
        setProgress("Guardando…");
        const r = await registerFiles({ items, folderId: currentFolder, enBiblioteca: true });
        if (r.ok) toast(r.message ?? "Listo.");
        else all.push(r.error);
      }
      setErrors(all);
      router.refresh();
    } finally {
      setProgress(null);
    }
  };

  const empty = folders.length === 0 && files.length === 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input ref={inputRef} type="file" multiple accept={ACCEPT} className="sr-only" tabIndex={-1} onChange={(e) => upload(e.target.files)} />
        <Button icon={Upload} disabled={!!progress} onClick={() => inputRef.current?.click()}>
          Subir archivos
        </Button>
        <Button variant="secondary" icon={FolderPlus} onClick={() => setDialog({ kind: "new-folder" })}>
          Nueva carpeta
        </Button>
        {progress && (
          <p className="flex items-center gap-2 text-sm text-ink-soft" role="status">
            <Spinner /> {progress}
          </p>
        )}
      </div>
      <p className="text-sm text-ink-soft">PDF, imágenes, Word, Excel, PowerPoint o texto. Hasta 20 MB por archivo.</p>

      {errors.length > 0 && (
        <Alert tone="warning" title="Algunos archivos no se subieron">
          <ul className="list-disc space-y-1 pl-5">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </Alert>
      )}

      {empty && !currentFolder ? (
        <EmptyState icon={Library} title="La biblioteca está vacía">
          Subí manuales, checklists o procedimientos para adjuntarlos a las tareas sin volver a subirlos.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-card glass">
          {currentFolder && (
            <li>
              <Link
                href={parentFolder ? `/biblioteca?carpeta=${parentFolder}` : "/biblioteca"}
                className="flex items-center gap-3 p-3 text-sm font-medium text-ink-muted hover:bg-subtle"
              >
                <span aria-hidden className="flex size-10 items-center justify-center rounded-field bg-subtle">
                  <ArrowUpLeft className="size-5" />
                </span>
                Volver a la carpeta anterior
              </Link>
            </li>
          )}
          {folders.map((f) => (
            <li key={f.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
              <Link href={`/biblioteca?carpeta=${f.id}`} className="flex min-w-0 flex-1 items-center gap-3 rounded-field hover:underline">
                <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-field bg-subtle text-ink-muted">
                  <Folder className="size-5" />
                </span>
                <span className="truncate font-medium text-ink">{f.nombre}</span>
              </Link>
              <div className="flex gap-1 sm:justify-end">
                <IconButton label={`Renombrar ${f.nombre}`} icon={Pencil} onClick={() => setDialog({ kind: "rename-folder", folder: f })} />
                <IconButton label={`Borrar ${f.nombre}`} icon={Trash2} danger onClick={() => setDialog({ kind: "delete-folder", folder: f })} />
              </div>
            </li>
          ))}
          {files.map((f) => (
            <li key={f.id} className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <FileIcon tipo={f.tipo} />
                <div className="min-w-0">
                  <p className="truncate font-medium text-ink">{f.nombre}</p>
                  <p className="text-xs text-ink-soft">{fileMeta(f)}</p>
                </div>
              </div>
              <div className="flex gap-1 sm:justify-end">
                <DownloadButton fileId={f.id} nombre={f.nombre} compact />
                <IconButton label={`Renombrar ${f.nombre}`} icon={Pencil} onClick={() => setDialog({ kind: "rename-file", file: f })} />
                <IconButton label={`Mover ${f.nombre}`} icon={FolderInput} onClick={() => setDialog({ kind: "move-file", file: f })} />
                <IconButton label={`Borrar ${f.nombre}`} icon={Trash2} danger onClick={() => setDialog({ kind: "delete-file", file: f })} />
              </div>
            </li>
          ))}
          {empty && <li className="p-6 text-center text-sm text-ink-soft">Esta carpeta está vacía.</li>}
        </ul>
      )}

      <NameDialog
        open={dialog?.kind === "new-folder"}
        title="Nueva carpeta"
        label="Nombre de la carpeta"
        initial=""
        submit="Crear carpeta"
        onClose={close}
        onSubmit={(n) => createFolder(n, currentFolder)}
      />
      <NameDialog
        open={dialog?.kind === "rename-folder"}
        title="Renombrar carpeta"
        label="Nombre de la carpeta"
        initial={dialog?.kind === "rename-folder" ? dialog.folder.nombre : ""}
        submit="Guardar"
        onClose={close}
        onSubmit={(n) => renameFolder((dialog as { folder: FolderView }).folder.id, n)}
      />
      <NameDialog
        open={dialog?.kind === "rename-file"}
        title="Renombrar archivo"
        label="Nombre del archivo"
        initial={dialog?.kind === "rename-file" ? dialog.file.nombre : ""}
        submit="Guardar"
        onClose={close}
        onSubmit={(n) => updateFile((dialog as { file: FileView }).file.id, { nombre: n })}
      />
      <MoveDialog
        file={dialog?.kind === "move-file" ? dialog.file : null}
        folders={allFolders}
        onClose={close}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete-folder"}
        title={`¿Borrar la carpeta «${dialog?.kind === "delete-folder" ? dialog.folder.nombre : ""}»?`}
        description="Solo se pueden borrar carpetas vacías."
        onClose={close}
        onConfirm={() => deleteFolder((dialog as { folder: FolderView }).folder.id)}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete-file"}
        title={`¿Borrar «${dialog?.kind === "delete-file" ? dialog.file.nombre : ""}»?`}
        description="Si está adjunto a alguna tarea, sale de la biblioteca pero esas tareas lo siguen mostrando. Si no lo usa nadie, se borra del todo."
        onClose={close}
        onConfirm={() => deleteFile((dialog as { file: FileView }).file.id)}
      />
    </div>
  );
}

function IconButton({
  label,
  icon: Icon,
  danger,
  onClick,
}: {
  label: string;
  icon: typeof Pencil;
  danger?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-field hover:bg-subtle",
        danger ? "text-danger" : "text-ink-muted",
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

function NameDialog({
  open,
  title,
  label,
  initial,
  submit,
  onClose,
  onSubmit,
}: {
  open: boolean;
  title: string;
  label: string;
  initial: string;
  submit: string;
  onClose: () => void;
  onSubmit: (nombre: string) => Promise<Result>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [lastOpen, setLastOpen] = useState(false);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setValue(initial);
      setError(null);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <form
        noValidate
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!value.trim()) return setError("Escribí un nombre.");
          start(async () => {
            const r = await onSubmit(value);
            if (!r.ok) return setError(r.error ?? "No se pudo guardar.");
            toast(r.message ?? "Listo.");
            onClose();
            router.refresh();
          });
        }}
      >
        <Field label={label} error={error}>
          {(a11y) => (
            <input {...a11y} data-autofocus value={value} maxLength={200} onChange={(e) => setValue(e.target.value)} className={cn(inputClass, "h-11")} />
          )}
        </Field>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" loading={pending} loadingText="Guardando…">
            {submit}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function MoveDialog({ file, folders, onClose }: { file: FileView | null; folders: FolderView[]; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [target, setTarget] = useState("");
  const [lastId, setLastId] = useState<string | null>(null);
  if ((file?.id ?? null) !== lastId) {
    setLastId(file?.id ?? null);
    setTarget(file?.folder_id ?? "");
  }

  // "Manuales / Seguridad" para cada carpeta, ordenado.
  const options = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const label = (f: FolderView): string => {
      const parent = f.parent_id ? byId.get(f.parent_id) : null;
      return parent ? `${label(parent)} / ${f.nombre}` : f.nombre;
    };
    return folders.map((f) => ({ id: f.id, label: label(f) })).sort((a, b) => a.label.localeCompare(b.label, "es"));
  }, [folders]);

  return (
    <Modal open={!!file} onClose={onClose} title={`Mover «${file?.nombre ?? ""}»`}>
      <div className="space-y-5">
        <Field label="Carpeta">
          {(a11y) => (
            <select {...a11y} value={target} onChange={(e) => setTarget(e.target.value)} className={cn(inputClass, "h-11")}>
              <option value="">Biblioteca (sin carpeta)</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button
            icon={FolderInput}
            loading={pending}
            loadingText="Moviendo…"
            onClick={() =>
              start(async () => {
                const r = await updateFile(file!.id, { folderId: target || null });
                if (!r.ok) return toast(r.error, "error");
                toast(r.message ?? "Listo.");
                onClose();
                router.refresh();
              })
            }
          >
            Mover
          </Button>
        </div>
      </div>
    </Modal>
  );
}

function ConfirmDialog({
  open,
  title,
  description,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: string;
  onClose: () => void;
  onConfirm: () => Promise<Result>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Modal open={open} onClose={onClose} title={title} description={description}>
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button
          variant="danger"
          icon={Trash2}
          loading={pending}
          loadingText="Borrando…"
          onClick={() =>
            start(async () => {
              const r = await onConfirm();
              if (!r.ok) return toast(r.error ?? "No se pudo borrar.", "error");
              toast(r.message ?? "Listo.");
              onClose();
              router.refresh();
            })
          }
        >
          Sí, borrar
        </Button>
      </div>
    </Modal>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Camera, ImagePlus, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { useToast } from "@/components/kit/toast";
import { friendlyError } from "@/lib/errors";
import { compressImage, extensionFor, makeThumbnail, thumbPathFor, validateImage } from "@/lib/images";
import { createClient } from "@/lib/supabase/client";

const MAX_PHOTOS = 5;
const MIN_COMMENT = 10;

type Picked = { id: string; file: File; preview: string };

export function DeliverForm({
  taskId,
  userId,
  onCancel,
  onDone,
}: {
  taskId: string;
  userId: string;
  onCancel: () => void;
  onDone: () => void;
}) {
  const toast = useToast();
  const [photos, setPhotos] = useState<Picked[]>([]);
  const [comentario, setComentario] = useState("");
  const [touched, setTouched] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const galleryRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.preview)), [photos]);

  const remaining = MAX_PHOTOS - photos.length;
  const commentLen = comentario.trim().length;
  const commentError = touched && commentLen < MIN_COMMENT ? `Contá qué hiciste (te faltan ${MIN_COMMENT - commentLen} caracteres).` : null;
  const busy = progress !== null;

  const addFiles = (list: FileList | null) => {
    if (!list?.length) return;
    setFileError(null);
    const files = Array.from(list);
    const errors: string[] = [];
    const ok: Picked[] = [];
    for (const f of files) {
      const err = validateImage(f);
      if (err) errors.push(err);
      else ok.push({ id: crypto.randomUUID(), file: f, preview: URL.createObjectURL(f) });
    }
    if (ok.length > remaining) {
      errors.push(`Podés subir hasta ${MAX_PHOTOS} fotos. Agregamos las primeras ${remaining}.`);
      ok.splice(remaining).forEach((p) => URL.revokeObjectURL(p.preview));
    }
    setPhotos((p) => [...p, ...ok]);
    if (errors.length) setFileError(errors.join(" "));
  };

  const removePhoto = (id: string) =>
    setPhotos((list) => {
      const p = list.find((x) => x.id === id);
      if (p) URL.revokeObjectURL(p.preview);
      return list.filter((x) => x.id !== id);
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setSubmitError(null);
    if (photos.length === 0) {
      setFileError("Agregá al menos una foto del trabajo terminado.");
      return;
    }
    if (commentLen < MIN_COMMENT) return;

    const supabase = createClient();
    const bucket = supabase.storage.from("evidencias");
    const uploadError = "No pudimos subir una foto. Revisá tu conexión y probá de nuevo.";
    try {
      // Se comprime cada foto (CPU, una por vez) y se larga su subida sin esperar:
      // todas las fotos y sus miniaturas viajan en paralelo.
      let done = 0;
      const total = photos.length;
      const uploads: Promise<string>[] = [];
      for (let i = 0; i < total; i++) {
        setProgress(`Preparando foto ${i + 1} de ${total}…`);
        const blob = await compressImage(photos[i]!.file);
        const thumb = await makeThumbnail(blob);
        const path = `${taskId}/${userId}/${crypto.randomUUID()}.${extensionFor(blob)}`;
        uploads.push(
          (async () => {
            const [main, small] = await Promise.all([
              bucket.upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false }),
              thumb ? bucket.upload(thumbPathFor(path), thumb, { contentType: "image/jpeg", upsert: false }) : null,
            ]);
            if (main.error) throw new Error(friendlyError({ message: main.error.message }, uploadError));
            if (small?.error) console.warn("Miniatura no subida; se usará la foto grande", small.error.message);
            setProgress(`Subiendo fotos… ${++done} de ${total}`);
            return path;
          })(),
        );
      }
      setProgress(`Subiendo fotos… 0 de ${total}`);
      const paths = await Promise.all(uploads);
      setProgress("Enviando entrega…");
      const { error } = await supabase.rpc("submit_task", { p_task: taskId, p_comentario: comentario.trim(), p_paths: paths });
      if (error) throw new Error(friendlyError(error));
      toast("¡Listo! Tu trabajo quedó enviado para revisión.");
      onDone();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "No pudimos enviar la entrega. Probá de nuevo.");
    } finally {
      setProgress(null);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6 rounded-card glass p-4 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold">Entregar trabajo</h2>
          <p className="mt-1 text-sm text-ink-soft">Subí entre 1 y 5 fotos y contá qué hiciste.</p>
        </div>
      </div>

      <fieldset className="space-y-3" disabled={busy}>
        <legend className="text-sm font-medium text-ink">
          Fotos <span className="font-normal text-ink-soft">({photos.length} de {MAX_PHOTOS})</span>
        </legend>

        {photos.length > 0 && (
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            <AnimatePresence initial={false}>
              {photos.map((p, i) => (
                <motion.li
                  key={p.id}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.2 }}
                  className="relative aspect-square overflow-hidden rounded-field bg-subtle"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:) */}
                  <img src={p.preview} alt={`Foto ${i + 1} elegida`} className="size-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removePhoto(p.id)}
                    className="absolute right-1 top-1 inline-flex h-9 items-center gap-1 rounded-md bg-black/70 px-2 text-xs font-medium text-white"
                  >
                    <Trash2 className="size-5" aria-hidden />
                    Quitar
                  </button>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        )}

        {remaining > 0 && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Button variant="secondary" size="lg" icon={Camera} onClick={() => cameraRef.current?.click()}>
              Sacar foto
            </Button>
            <Button variant="secondary" size="lg" icon={ImagePlus} onClick={() => galleryRef.current?.click()}>
              Elegir de la galería
            </Button>
          </div>
        )}
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={galleryRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
          multiple
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            addFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <p className="text-sm text-ink-soft">JPG, PNG, WEBP o HEIC. Las achicamos antes de subirlas para ahorrar datos.</p>
        <AnimatePresence>{fileError && <Alert>{fileError}</Alert>}</AnimatePresence>
      </fieldset>

      <Field
        label="¿Qué hiciste?"
        help={`${commentLen} caracteres · mínimo ${MIN_COMMENT}`}
        error={commentError}
      >
        {(a11y) => (
          <textarea
            {...a11y}
            rows={4}
            value={comentario}
            disabled={busy}
            onChange={(e) => setComentario(e.target.value)}
            onBlur={() => setTouched(true)}
            className={`${inputClass} py-2`}
            placeholder="Ej.: cambié el disyuntor del tablero 3 y precinté la tapa."
          />
        )}
      </Field>

      <AnimatePresence>
        {submitError && (
          <Alert title="No se pudo enviar">
            {submitError} Tus fotos siguen acá, no hace falta elegirlas de nuevo.
          </Alert>
        )}
      </AnimatePresence>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" icon={X} onClick={onCancel} disabled={busy}>
          Cancelar
        </Button>
        <Button type="submit" size="lg" icon={Send} loading={busy} loadingText={progress ?? "Enviando…"}>
          Enviar a revisión
        </Button>
      </div>
    </form>
  );
}

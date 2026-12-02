"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import {
  Bold,
  FileUp,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  Save,
  Trash2,
  Undo2,
} from "lucide-react";
import { Button, Spinner } from "@/components/kit/button";
import { Alert } from "@/components/kit/field";
import { useToast } from "@/components/kit/toast";
import { MAX_FILE_BYTES } from "@/lib/files";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { saveRegulationText, setRegulationPdf } from "./actions";

function ToolButton({ editor, label, icon: Icon, active, run }: { editor: Editor; label: string; icon: typeof Bold; active?: boolean; run: (e: Editor) => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onClick={() => run(editor)}
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-field",
        active ? "bg-accent-soft text-accent-text" : "text-ink-muted hover:bg-subtle",
      )}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}

/** Editor del reglamento (solo el dueño): texto con formato y/o un PDF. */
export function RegulationEditor({
  companyId,
  initialHtml,
  pdf,
}: {
  companyId: string;
  initialHtml: string;
  pdf: { nombre: string; url: string | null } | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, force] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false } }),
      Placeholder.configure({ placeholder: "Escribí el reglamento interno: horarios, uniforme, seguridad, uso de equipos…" }),
    ],
    content: initialHtml,
    immediatelyRender: false, // evita diferencias entre servidor y navegador
    onTransaction: () => force((n) => n + 1), // refresca el estado de los botones
  });

  const save = () =>
    start(async () => {
      setError(null);
      const r = await saveRegulationText(editor?.getHTML() ?? "");
      if (!r.ok) return setError(r.error);
      toast(r.message ?? "Listo.");
      router.refresh();
    });

  const uploadPdf = async (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = "";
    if (!file) return;
    setError(null);
    if (!/\.pdf$/i.test(file.name)) return setError("Subí un archivo PDF.");
    if (file.size > MAX_FILE_BYTES) return setError("El PDF pesa más de 20 MB.");
    setUploading(true);
    try {
      const path = `${companyId}/${crypto.randomUUID()}.pdf`;
      const { error: upErr } = await createClient().storage.from("reglamentos").upload(path, file, { contentType: "application/pdf" });
      if (upErr) return setError("No pudimos subir el PDF. Revisá tu conexión y probá de nuevo.");
      const r = await setRegulationPdf({ path, nombre: file.name });
      if (!r.ok) return setError(r.error);
      toast(r.message ?? "Listo.");
      router.refresh();
    } finally {
      setUploading(false);
    }
  };

  const removePdf = () =>
    start(async () => {
      const r = await setRegulationPdf(null);
      if (!r.ok) return setError(r.error);
      toast(r.message ?? "Listo.");
      router.refresh();
    });

  return (
    <div className="space-y-6">
      <section aria-labelledby="texto" className="space-y-3">
        <h2 id="texto" className="eyebrow">
          Texto del reglamento
        </h2>
        <div className="glass rounded-card">
          {editor ? (
            <div className="flex flex-wrap gap-1 border-b border-line p-2" role="toolbar" aria-label="Formato">
              <ToolButton editor={editor} label="Título" icon={Heading2} active={editor.isActive("heading", { level: 2 })} run={(e) => e.chain().focus().toggleHeading({ level: 2 }).run()} />
              <ToolButton editor={editor} label="Subtítulo" icon={Heading3} active={editor.isActive("heading", { level: 3 })} run={(e) => e.chain().focus().toggleHeading({ level: 3 }).run()} />
              <ToolButton editor={editor} label="Negrita" icon={Bold} active={editor.isActive("bold")} run={(e) => e.chain().focus().toggleBold().run()} />
              <ToolButton editor={editor} label="Cursiva" icon={Italic} active={editor.isActive("italic")} run={(e) => e.chain().focus().toggleItalic().run()} />
              <ToolButton editor={editor} label="Lista" icon={List} active={editor.isActive("bulletList")} run={(e) => e.chain().focus().toggleBulletList().run()} />
              <ToolButton editor={editor} label="Lista numerada" icon={ListOrdered} active={editor.isActive("orderedList")} run={(e) => e.chain().focus().toggleOrderedList().run()} />
              <ToolButton editor={editor} label="Cita" icon={Quote} active={editor.isActive("blockquote")} run={(e) => e.chain().focus().toggleBlockquote().run()} />
              <ToolButton editor={editor} label="Línea divisoria" icon={Minus} run={(e) => e.chain().focus().setHorizontalRule().run()} />
              <span className="mx-1 w-px self-stretch bg-line" aria-hidden />
              <ToolButton editor={editor} label="Deshacer" icon={Undo2} run={(e) => e.chain().focus().undo().run()} />
              <ToolButton editor={editor} label="Rehacer" icon={Redo2} run={(e) => e.chain().focus().redo().run()} />
            </div>
          ) : (
            <p className="flex items-center gap-2 p-3 text-sm text-ink-soft">
              <Spinner /> Cargando editor…
            </p>
          )}
          <div className="rich-text p-4">
            <EditorContent editor={editor} />
          </div>
        </div>
        <div className="flex justify-end">
          <Button icon={Save} loading={pending} loadingText="Publicando…" onClick={save} disabled={!editor}>
            Publicar texto
          </Button>
        </div>
      </section>

      <section aria-labelledby="pdf" className="space-y-3">
        <h2 id="pdf" className="eyebrow">
          PDF (opcional)
        </h2>
        <div className="glass flex flex-col gap-3 rounded-card p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm text-ink-soft">
            {pdf ? (
              <>
                Publicado: <strong className="text-ink">{pdf.nombre}</strong>
              </>
            ) : (
              "Si ya tenés el reglamento en PDF, subilo acá (hasta 20 MB). Podés usarlo solo o junto con el texto."
            )}
          </p>
          <input ref={fileRef} type="file" accept=".pdf,application/pdf" className="sr-only" tabIndex={-1} onChange={(e) => uploadPdf(e.target.files?.[0])} />
          <div className="flex gap-2">
            <Button variant="secondary" icon={FileUp} loading={uploading} loadingText="Subiendo…" onClick={() => fileRef.current?.click()}>
              {pdf ? "Reemplazar PDF" : "Subir PDF"}
            </Button>
            {pdf && (
              <Button variant="ghost" icon={Trash2} className="text-danger" disabled={pending} onClick={removePdf}>
                Quitar
              </Button>
            )}
          </div>
        </div>
      </section>

      {error && <Alert title="No se pudo guardar">{error}</Alert>}
      <p className="text-sm text-ink-soft">
        Cada vez que publicás un cambio (texto o PDF) sube la versión y los empleados tienen que volver a confirmar que lo leyeron.
      </p>
    </div>
  );
}

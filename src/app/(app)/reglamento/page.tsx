import type { Metadata } from "next";
import { CheckCircle2, Clock, FileText, ScrollText } from "lucide-react";
import { requireStation } from "@/lib/estacion";
import { sanitizeRichText } from "@/lib/sanitize";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/tasks";
import { Alert } from "@/components/kit/field";
import { EmptyState } from "@/components/kit/task-bits";
import { ConfirmRegulation } from "./confirm-regulation";
import { RegulationEditorLoader as RegulationEditor } from "./editor-loader";

export const metadata: Metadata = { title: "Reglamento" };

export default async function ReglamentoPage({ searchParams }: { searchParams: Promise<{ editar?: string }> }) {
  const { me, station } = await requireStation(["jefe", "encargado", "empleado"]);
  const { editar } = await searchParams;
  const companyId = station.empresaId;
  const supabase = await createClient();

  const { data: reg, error } = await supabase.from("company_regulations").select("*").eq("company_id", companyId).maybeSingle();
  const esDueno = me.rol === "jefe";

  // PDF: link temporal (1 hora).
  const pdfUrl = reg?.pdf_path
    ? (await supabase.storage.from("reglamentos").createSignedUrl(reg.pdf_path, 3600, { download: reg.pdf_nombre ?? "Reglamento.pdf" })).data
        ?.signedUrl ?? null
    : null;

  // ¿Ya confirmé esta versión?
  const { data: myAck } = reg
    ? await supabase
        .from("regulation_acknowledgements")
        .select("confirmado_at")
        .eq("company_id", companyId)
        .eq("user_id", me.id)
        .eq("version", reg.version)
        .maybeSingle()
    : { data: null };

  // Dueño: estado de confirmación de los empleados de la empresa.
  let confirmaciones: { id: string; nombre: string; estacion: string; at: string | null }[] = [];
  if (esDueno && reg) {
    const { data: stations } = await supabase.from("stations").select("id, nombre").eq("company_id", companyId);
    const stName = new Map((stations ?? []).map((s) => [s.id, s.nombre]));
    const [{ data: empleados }, { data: acks }] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, nombre, station_id")
        .eq("rol", "empleado")
        .eq("activo", true)
        .in("station_id", [...stName.keys()])
        .order("nombre"),
      supabase.from("regulation_acknowledgements").select("user_id, confirmado_at").eq("company_id", companyId).eq("version", reg.version),
    ]);
    const ackBy = new Map((acks ?? []).map((a) => [a.user_id, a.confirmado_at]));
    confirmaciones = (empleados ?? []).map((e) => ({
      id: e.id,
      nombre: e.nombre,
      estacion: stName.get(e.station_id ?? "") ?? "—",
      at: ackBy.get(e.id) ?? null,
    }));
  }
  const confirmados = confirmaciones.filter((c) => c.at).length;
  const editing = esDueno && (editar === "1" || !reg);

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="display">Reglamento interno</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {station.empresaNombre}
            {reg && ` · versión ${reg.version} · actualizado el ${formatDateTime(reg.updated_at)}`}
          </p>
        </div>
        {esDueno && reg && (
          <a href={editing ? "/reglamento" : "/reglamento?editar=1"} className="text-sm font-medium text-accent-text underline underline-offset-4">
            {editing ? "Ver como lo ven los empleados" : "Editar reglamento"}
          </a>
        )}
      </div>

      {error ? (
        <Alert title="No pudimos cargar el reglamento">Revisá tu conexión y recargá la página.</Alert>
      ) : editing ? (
        <RegulationEditor
          companyId={companyId}
          initialHtml={reg?.contenido_html ?? ""}
          pdf={reg?.pdf_path ? { nombre: reg.pdf_nombre ?? "Reglamento.pdf", url: pdfUrl } : null}
        />
      ) : !reg ? (
        <EmptyState icon={ScrollText} title="Tu empresa todavía no publicó un reglamento">
          Cuando lo publique, lo vas a ver acá.
        </EmptyState>
      ) : (
        <>
          {me.rol === "empleado" && !myAck && <ConfirmRegulation companyId={companyId} version={reg.version} />}
          {myAck && (
            <Alert tone="success" title="Ya confirmaste que leíste esta versión">
              El {formatDateTime(myAck.confirmado_at)}.
            </Alert>
          )}

          {reg.pdf_path && (
            <div className="glass flex flex-col gap-3 rounded-card p-4 sm:flex-row sm:items-center">
              <FileText className="hidden size-6 text-accent-text sm:block" aria-hidden />
              <p className="flex-1 text-sm text-ink">
                <strong>{reg.pdf_nombre ?? "Reglamento.pdf"}</strong>
                <span className="block text-ink-soft">El reglamento completo en PDF.</span>
              </p>
              {pdfUrl && (
                <a
                  href={pdfUrl}
                  className="inline-flex h-11 items-center justify-center rounded-field border border-line-strong px-4 text-sm font-medium text-ink hover:bg-subtle"
                >
                  Descargar PDF
                </a>
              )}
            </div>
          )}

          {reg.contenido_html && (
            <article
              className="glass rich-text rounded-card p-5 sm:p-8"
              // Limpio al guardar y otra vez acá: solo el formato del editor.
              dangerouslySetInnerHTML={{ __html: sanitizeRichText(reg.contenido_html) }}
            />
          )}

          {me.rol === "empleado" && !myAck && <ConfirmRegulation companyId={companyId} version={reg.version} bottom />}
        </>
      )}

      {esDueno && reg && !editing && (
        <section aria-labelledby="confirmaciones" className="space-y-3">
          <h2 id="confirmaciones" className="eyebrow">
            Confirmaciones de la versión {reg.version}{" "}
            <span className="font-normal text-ink-faint">
              · {confirmados} de {confirmaciones.length} empleados
            </span>
          </h2>
          {confirmaciones.length === 0 ? (
            <p className="text-sm text-ink-soft">Esta empresa todavía no tiene empleados.</p>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-card glass">
              {confirmaciones.map((c) => (
                <li key={c.id} className="flex items-center gap-3 p-3">
                  {c.at ? (
                    <CheckCircle2 className="size-5 shrink-0 text-st-aprobada" aria-hidden />
                  ) : (
                    <Clock className="size-5 shrink-0 text-st-revision" aria-hidden />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-ink">{c.nombre}</p>
                    <p className="text-xs text-ink-soft">{c.estacion}</p>
                  </div>
                  <p className={c.at ? "text-sm text-ink-soft" : "text-sm font-medium text-st-revision"}>
                    {c.at ? `Leído el ${formatDateTime(c.at)}` : "Sin confirmar"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}

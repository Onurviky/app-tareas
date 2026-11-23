"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { getActiveStation } from "@/lib/estacion";
import { hasText, sanitizeRichText } from "@/lib/sanitize";
import { createClient } from "@/lib/supabase/server";

const BUCKET = "reglamentos";

// El reglamento es de la empresa de la estación activa. Solo el dueño lo edita
// (RLS: owns_company); todos los de la empresa lo leen.
async function requireOwner() {
  const me = await getCurrentProfile();
  if (!me?.activo || me.rol !== "jefe") throw new Error("Solo el dueño puede editar el reglamento.");
  const station = await getActiveStation();
  if (!station) throw new Error("Elegí una estación de la empresa primero.");
  return { me, companyId: station.empresaId };
}

export async function saveRegulationText(html: string): Promise<ActionResult> {
  let ctx;
  try {
    ctx = await requireOwner();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (html.length > 400_000) return { ok: false, error: "El texto es demasiado largo." };
  const clean = sanitizeRichText(html);
  const supabase = await createClient();
  const { data: current } = await supabase.from("company_regulations").select("pdf_path").eq("company_id", ctx.companyId).maybeSingle();
  if (!hasText(clean) && !current?.pdf_path) return { ok: false, error: "Escribí el reglamento o subí un PDF." };

  const { error } = await supabase
    .from("company_regulations")
    .upsert({ company_id: ctx.companyId, contenido_html: hasText(clean) ? clean : "" }, { onConflict: "company_id" });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/reglamento");
  return { ok: true, message: "Publicaste el reglamento. Los empleados van a tener que confirmar que lo leyeron." };
}

const pdfSchema = z.object({ path: z.string().min(10).max(300), nombre: z.string().trim().min(1).max(200) });

/** Asocia el PDF ya subido (o lo quita con null) y borra el anterior del bucket. */
export async function setRegulationPdf(pdf: z.input<typeof pdfSchema> | null): Promise<ActionResult> {
  let ctx;
  try {
    ctx = await requireOwner();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const parsed = pdf ? pdfSchema.safeParse(pdf) : null;
  if (parsed && !parsed.success) return { ok: false, error: "Archivo inválido." };
  const next = parsed?.data ?? null;
  if (next && !next.path.startsWith(`${ctx.companyId}/`)) return { ok: false, error: "Archivo inválido." };

  const supabase = await createClient();
  const { data: current } = await supabase
    .from("company_regulations")
    .select("pdf_path, contenido_html")
    .eq("company_id", ctx.companyId)
    .maybeSingle();
  if (!next && !hasText(current?.contenido_html ?? "")) {
    return { ok: false, error: "No podés quitar el PDF si el reglamento no tiene texto. Escribilo primero." };
  }

  const { error } = await supabase
    .from("company_regulations")
    .upsert(
      { company_id: ctx.companyId, pdf_path: next?.path ?? null, pdf_nombre: next?.nombre ?? null },
      { onConflict: "company_id" },
    );
  if (error) {
    if (next) await supabase.storage.from(BUCKET).remove([next.path]);
    return { ok: false, error: friendlyError(error) };
  }
  if (current?.pdf_path && current.pdf_path !== next?.path) await supabase.storage.from(BUCKET).remove([current.pdf_path]);
  revalidatePath("/reglamento");
  return {
    ok: true,
    message: next ? "Subiste el PDF del reglamento. Los empleados van a tener que confirmar que lo leyeron." : "Quitaste el PDF.",
  };
}

export async function confirmRegulation(companyId: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(companyId).success) return { ok: false, error: "Empresa inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("confirm_regulation", { p_company: companyId });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: "Confirmaste que leíste el reglamento. ¡Gracias!" };
}

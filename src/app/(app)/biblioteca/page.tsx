import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { z } from "zod";
import { requireStation } from "@/lib/estacion";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/kit/field";
import { LibraryManager, type FolderView } from "./library-manager";

export const metadata: Metadata = { title: "Biblioteca" };

export default async function BibliotecaPage({ searchParams }: { searchParams: Promise<{ carpeta?: string }> }) {
  const { station } = await requireStation(["jefe", "encargado"]);
  const { carpeta } = await searchParams;
  const current = carpeta && z.uuid().safeParse(carpeta).success ? carpeta : null;
  const supabase = await createClient();

  let filesQuery = supabase
    .from("files")
    .select("id, nombre, tipo, tamano, folder_id, created_at")
    .eq("station_id", station.id)
    .eq("en_biblioteca", true)
    .order("nombre");
  filesQuery = current ? filesQuery.eq("folder_id", current) : filesQuery.is("folder_id", null);

  const [{ data: folders, error: e1 }, { data: files, error: e2 }] = await Promise.all([
    supabase.from("file_folders").select("id, nombre, parent_id").eq("station_id", station.id).order("nombre"),
    filesQuery,
  ]);

  const all = (folders ?? []) as FolderView[];
  const byId = new Map(all.map((f) => [f.id, f]));
  if (current && !byId.has(current)) notFound();

  // Migas: Biblioteca › Carpeta › Subcarpeta
  const path: FolderView[] = [];
  for (let id = current; id; id = byId.get(id)?.parent_id ?? null) {
    const f = byId.get(id);
    if (!f) break;
    path.unshift(f);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="display">Biblioteca</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Manuales, checklists y procedimientos de {station.nombre} para adjuntar a las tareas. Solo los ven el dueño y los
          encargados; el empleado ve los que tenga adjuntos en sus tareas.
        </p>
      </div>

      <nav aria-label="Carpeta actual" className="flex flex-wrap items-center gap-1 text-sm">
        <Link href="/biblioteca" className="rounded px-1 font-medium text-accent-text hover:underline">
          Biblioteca
        </Link>
        {path.map((p) => (
          <span key={p.id} className="flex items-center gap-1">
            <ChevronRight className="size-4 text-ink-faint" aria-hidden />
            <Link href={`/biblioteca?carpeta=${p.id}`} className="rounded px-1 font-medium text-accent-text hover:underline">
              {p.nombre}
            </Link>
          </span>
        ))}
      </nav>

      {e1 || e2 ? (
        <Alert title="No pudimos cargar la biblioteca">Revisá tu conexión y recargá la página.</Alert>
      ) : (
        <LibraryManager
          key={current ?? "raiz"}
          stationId={station.id}
          currentFolder={current}
          parentFolder={current ? (byId.get(current)?.parent_id ?? null) : null}
          allFolders={all}
          folders={all.filter((f) => f.parent_id === current)}
          files={(files ?? []).map((f) => ({ id: f.id, nombre: f.nombre, tipo: f.tipo, tamano: f.tamano, folder_id: f.folder_id }))}
        />
      )}
    </div>
  );
}

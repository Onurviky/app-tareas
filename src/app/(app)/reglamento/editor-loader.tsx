"use client";

import dynamic from "next/dynamic";

// El editor (TipTap) pesa: se descarga solo cuando el dueño edita, no para
// cada persona que abre el reglamento.
export const RegulationEditorLoader = dynamic(() => import("./regulation-editor").then((m) => m.RegulationEditor), {
  ssr: false,
  loading: () => <p className="text-sm text-ink-soft">Abriendo el editor…</p>,
});
